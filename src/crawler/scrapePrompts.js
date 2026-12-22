import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PlaywrightCrawler, Configuration, NonRetryableError, ProxyConfiguration } from 'crawlee';
import { providers } from '../providers/index.js';
import { backoffDelayMs } from './backoff.js';
import { chromium } from 'patchright';
import { config as appConfig } from '../config/index.js';

/**
 * Send prompts to a chat site and collect the answers.
 *
 * Processes the prompts on up to 3 pages at a time. One result comes back per
 * prompt, in the same order, whether it was answered or not.
 *
 * @param {string} provider - A key of `providers`
 * @param {string[]} prompts - Array of prompt strings to process
 * @param {Object} [options]
 * @param {string} [options.url] - Page to open; the tests point it at a local server
 * @param {boolean} [options.headless]
 * @param {string[]} [options.proxyUrls]
 * @returns {Promise<Array>} { success: true, prompt, ...answer } or { success: false, prompt, error }
 */
export async function scrapePrompts(provider, prompts, {
    url = providers[provider].url,
    headless = false,
    proxyUrls = appConfig.proxy.urls
} = {}) {
    const results = new Array(prompts.length);

    // Each session is pinned to one proxy. Retiring it moves on to the next in the list
    const proxyConfiguration = proxyUrls.length > 0
        ? new ProxyConfiguration({ proxyUrls })
        : undefined;

    const crawler = new PlaywrightCrawler({
        launchContext: {
            launcher: chromium,
            // Without this, parallel pages share the proxy of whichever browser is open
            browserPerProxy: true,
            launchOptions: {
                headless,
                channel: 'chrome',
                args: ['--disable-blink-features=AutomationControlled'],
            }
        },

        browserPoolOptions: {
            postLaunchHooks: [(_pageId, { browser }) => finishClosingWithChrome(browser)]
        },

        proxyConfiguration,
        maxConcurrency: 3,
        maxRequestRetries: 5,
        // Covers finding the input, typing and a slow answer
        requestHandlerTimeoutSecs: 180,

        // Before the page load, which may be the very thing that was blocked
        preNavigationHooks: [async ({ page, request, log }) => {
            if (request.retryCount === 0) return;
            const delay = backoffDelayMs(request.retryCount);
            log.info(`Retry ${request.retryCount}: waiting ${delay}ms before trying again`);
            await page.waitForTimeout(delay);
        }],

        requestHandler: async ({ page, request, session, log }) => {
            const { prompt, index } = request.userData;

            log.info(`Processing prompt: ${prompt.substring(0, 50)}...`);

            try {
                const answer = await providers[provider].ask({ page, prompt });
                results[index] = { success: true, prompt, ...answer };
            } catch (error) {
                // A retryable failure is usually a rate limit or a block on this IP
                if (!(error instanceof NonRetryableError)) session?.retire();
                throw error;
            }
        },

        failedRequestHandler: ({ request, log }, error) => {
            const { prompt, index } = request.userData;
            log.error(`Prompt failed: ${prompt.substring(0, 50)}... (${error.message})`);
            results[index] = { success: false, prompt, error: error.message };
        }
    }, new Configuration({
        // Overlapping crawls must not share a request queue. Even with persistStorage
        // off, Crawlee reads and purges its storage directory, so each crawl points
        // at one of its own, which is never created.
        persistStorage: false,
        storageClientOptions: { localDataDirectory: join(tmpdir(), `ai-chat-scraper-${randomUUID()}`) },
    }));

    let crawlError;
    try {
        await crawler.run(prompts.map((prompt, index) => ({
            url,
            uniqueKey: `prompt-${index}`,
            userData: { prompt, index }
        })));
    } catch (error) {
        // Crawlee gives up on the whole crawl when a browser cannot start.
        // Keep the answers that had already arrived.
        if (!results.some(result => result?.success)) throw error;
        crawlError = error;
    }

    return prompts.map((prompt, index) => results[index] ?? {
        success: false,
        prompt,
        error: `The crawl stopped before this prompt was answered${crawlError ? `: ${crawlError.message.split('\n')[0]}` : ''}`
    });
}

/**
 * Make close() return once Chrome is gone.
 *
 * On macOS, Chrome starts its updater after some 20 seconds, and the updater inherits
 * Chrome's output. Patchright waits for that output to end, so close() can hang for
 * minutes, and with it the crawl and the answers it already has.
 */
function finishClosingWithChrome(browser) {
    const close = browser.close.bind(browser);
    browser.close = async () => {
        if (!browser.isConnected()) return;
        await Promise.race([once(browser, 'disconnected'), close()]);
    };
}
