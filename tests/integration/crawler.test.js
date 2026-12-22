import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { scrapePrompts } from '../../src/crawler/scrapePrompts.js';
import { once } from 'node:events';
import { createApp } from '../../src/server.js';
import { answerStream, startFakeGrok } from '../fixtures/fake-grok.js';

// The real crawler and Chrome against a local page: nothing is sent to grok.com
// Run with --test-force-exit: Crawlee's local proxy can keep a socket of Chrome's
// background traffic open for minutes after the browser has closed
async function fakeGrok(t, options) {
  const grok = await startFakeGrok(options);
  t.after(() => grok.close());
  return { ...grok, scrape: prompts => scrapePrompts('grok', prompts, { url: grok.url, headless: true }) };
}

const scrapeThrough = (proxies, prompts) => scrapePrompts('grok', prompts, {
  url: 'http://fake-grok.test/',
  headless: true,
  proxyUrls: proxies.map(proxy => new URL(proxy.url).origin)
});

describe('crawler against a local fake Grok', { concurrency: 4 }, () => {
  test('answers come back in the order of the prompts, not of completion', async t => {
    const grok = await fakeGrok(t, {
      answer: prompt => ({ body: answerStream(`Re: ${prompt}`), delayMs: prompt === 'slow' ? 1500 : 0 })
    });
    const results = await grok.scrape(['slow', 'b', 'c', 'd']);
    assert.deepEqual(results.map(r => r.text), ['Re: slow', 'Re: b', 'Re: c', 'Re: d']);
  });

  test('an HTTP request gets its answers back through the whole stack', async t => {
    const grok = await fakeGrok(t);
    const server = createApp({ scrape: (provider, prompts) => grok.scrape(prompts) }).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/scrape/grok`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompts: ['hello'] })
    });
    const { success, results } = await response.json();
    assert.equal(response.status, 200);
    assert.equal(success, true);
    assert.equal(results[0].text, 'Answer to: hello');
  });

  test('a multi-line prompt is submitted once, whole', async t => {
    const grok = await fakeGrok(t);
    const [result] = await grok.scrape(['first line\nsecond line']);
    assert.equal(result.success, true);
    assert.deepEqual(grok.prompts, ['first line\nsecond line']);
  });

  test('the longest prompt the API accepts arrives whole', async t => {
    const grok = await fakeGrok(t);
    const prompt = `${'a'.repeat(4999)}\n${'b'.repeat(5000)}`;
    const [result] = await grok.scrape([prompt]);
    assert.equal(result.success, true);
    assert.deepEqual(grok.prompts, [prompt]);
  });

  test('retries after an HTTP error', async t => {
    const grok = await fakeGrok(t, {
      answer: (prompt, attempt) => attempt === 1 ? { status: 429 } : { body: answerStream('at last') }
    });
    const [result] = await grok.scrape(['x']);
    assert.equal(result.text, 'at last');
    assert.equal(grok.prompts.length, 2);
  });

  test('retries when the page load itself is blocked', async t => {
    const grok = await fakeGrok(t, { blockedVisits: 1 });
    const [result] = await grok.scrape(['x']);
    assert.equal(result.text, 'Answer to: x');
    assert.equal(grok.visits(), 2);
  });

  test('the sign-up wall fails at once, with the reason and no retry', async t => {
    const grok = await fakeGrok(t, { page: 'signup' });
    const [result] = await grok.scrape(['x']);
    assert.equal(result.success, false);
    assert.match(result.error, /sign-up wall/);
    assert.equal(grok.visits(), 1);
  });

  // Each fake Grok plays a proxy here: a proxy is asked for the full URL and answers itself
  test('parallel prompts leave through different proxies', async t => {
    const proxies = [await fakeGrok(t), await fakeGrok(t)];
    const results = await scrapeThrough(proxies, ['a', 'b']);
    assert.ok(results.every(r => r.success));
    assert.deepEqual(proxies.map(p => p.prompts.length), [1, 1]);
  });

  test('the retry of a refused prompt leaves through the next proxy', async t => {
    const proxies = [await fakeGrok(t, { answer: () => ({ status: 429 }) }), await fakeGrok(t)];
    const [result] = await scrapeThrough(proxies, ['x']);
    assert.equal(result.success, true);
    assert.deepEqual(proxies.map(p => p.prompts), [['x'], ['x']]);
  });

  test('crawls that overlap keep their own prompts and answers', async t => {
    const grok = await fakeGrok(t);
    const first = grok.scrape(['a1', 'a2', 'a3', 'a4']);
    await new Promise(resolve => setTimeout(resolve, 1500));
    const second = grok.scrape(['b1', 'b2']);
    assert.deepEqual((await first).map(r => r.text), ['a1', 'a2', 'a3', 'a4'].map(p => `Answer to: ${p}`));
    assert.deepEqual((await second).map(r => r.text), ['b1', 'b2'].map(p => `Answer to: ${p}`));
  });
});
