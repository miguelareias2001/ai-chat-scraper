import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'patchright';
import { scrapePrompts } from '../../src/crawler/scrapePrompts.js';
import { answerStream, startFakeGrok } from '../fixtures/fake-grok.js';

// In a file of their own: they replace the browser launcher for the whole process
test('answers survive when Chrome cannot start again for a retry', async t => {
  const grok = await startFakeGrok({
    answer: prompt => prompt === 'bad'
      ? { status: 429, delayMs: 5000 }
      : { body: answerStream('kept') }
  });
  t.after(() => grok.close());

  const launch = chromium.launchPersistentContext.bind(chromium);
  let launches = 0;
  t.mock.method(chromium, 'launchPersistentContext', (...args) => {
    if (++launches > 1) return Promise.reject(new Error('no memory left'));
    return launch(...args);
  });

  const [good, bad] = await scrapePrompts('grok', ['good', 'bad'], { url: grok.url, headless: true });
  assert.equal(good.text, 'kept');
  assert.equal(bad.success, false);
  assert.match(bad.error, /stopped before this prompt was answered/);
});

test('answers come back even if closing Chrome never finishes', { timeout: 60000 }, async t => {
  const grok = await startFakeGrok();
  t.after(() => grok.close());

  // What Chrome's updater causes on macOS: Chrome is gone, but close() stays pending
  const launch = chromium.launchPersistentContext.bind(chromium);
  t.mock.method(chromium, 'launchPersistentContext', async (...args) => {
    const context = await launch(...args);
    const close = context.close.bind(context);
    context.close = async () => {
      await close();
      await new Promise(() => {});
    };
    return context;
  });

  const [result] = await scrapePrompts('grok', ['x'], { url: grok.url, headless: true });
  assert.equal(result.text, 'Answer to: x');
});
