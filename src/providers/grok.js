import { NonRetryableError } from 'crawlee';
import { parseModelResponse } from '../scraper/responseParser.js';
import { toApiResponse } from '../scraper/responseTransformer.js';
import { enterPrompt } from './chatInput.js';

const CONVERSATION_ENDPOINT = '**/conversations/new';

// Shown instead of an answer when Grok wants the visitor to have an account
const SIGN_UP_CARD = '[data-testid="anon-paywall-sign-up-card"]';

const ANSWER_TIMEOUT_MS = 60000;

/** Reads the answer from the network response, which carries it as JSON. */
export const grok = {
  url: 'https://grok.com',

  async ask({ page, prompt }) {
    // Grok's UI has shipped both kinds of input
    await enterPrompt(page, prompt, { inputs: ['div[contenteditable="true"]', 'textarea'] });

    // Awaited together, so neither promise is left to reject unhandled
    const [response] = await Promise.all([
      waitForAnswer(page),
      page.keyboard.press('Enter')
    ]);

    if (!response.ok()) {
      throw new Error(`Grok answered with HTTP ${response.status()}`);
    }

    const modelResponse = parseModelResponse(await response.text());
    if (!modelResponse?.message) {
      throw new Error('Grok sent a response without an answer');
    }

    return toApiResponse(modelResponse);
  }
};

/**
 * Wait for whichever comes first: the conversation response or the sign-up card.
 */
async function waitForAnswer(page) {
  const options = { timeout: ANSWER_TIMEOUT_MS };
  try {
    return await Promise.race([
      page.waitForResponse(CONVERSATION_ENDPOINT, options),
      page.locator(SIGN_UP_CARD).waitFor(options).then(() => {
        throw new NonRetryableError('Grok asks for an account before answering (sign-up wall)');
      })
    ]);
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    throw new Error(`Grok did not answer within ${ANSWER_TIMEOUT_MS / 1000}s`);
  }
}
