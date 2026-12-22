import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../../src/server.js';

async function post(t, { path = '/api/v1/scrape/grok', body, scrape }) {
  const server = createApp({ scrape }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');

  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', connection: 'close' },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  return { status: response.status, json: await response.json() };
}

const ok = prompt => ({ success: true, prompt, text: `Answer to ${prompt}` });
const ko = prompt => ({ success: false, prompt, error: 'Grok answered with HTTP 429' });
const notCalled = () => assert.fail('must not scrape');

test('200 with every answer, in the order of the prompts', async t => {
  const { status, json } = await post(t, {
    body: { prompts: ['a', 'b'] },
    scrape: async (provider, prompts) => prompts.map(ok)
  });
  assert.equal(status, 200);
  assert.deepEqual(json, { success: true, count: 2, succeeded: 2, failed: 0, results: [ok('a'), ok('b')] });
});

test('a failed prompt does not discard the answers to the others', async t => {
  const { status, json } = await post(t, {
    body: { prompts: ['a', 'b'] },
    scrape: async () => [ko('a'), ok('b')]
  });
  assert.equal(status, 200);
  assert.deepEqual(json, { success: true, count: 2, succeeded: 1, failed: 1, results: [ko('a'), ok('b')] });
});

test('502 with the reasons when no prompt got an answer', async t => {
  const { status, json } = await post(t, {
    body: { prompts: ['a'] },
    scrape: async () => [ko('a')]
  });
  assert.equal(status, 502);
  assert.equal(json.success, false);
  assert.deepEqual(json.results, [ko('a')]);
});

test('every provider has its endpoint, and unknown ones are refused', async t => {
  for (const provider of ['chatgpt', 'gemini', 'grok']) {
    const { status, json } = await post(t, {
      path: `/api/v1/scrape/${provider}`,
      body: { prompts: ['a'] },
      scrape: async (asked, prompts) => prompts.map(() => ok(asked))
    });
    assert.equal(status, 200);
    assert.deepEqual(json.results, [ok(provider)]);
  }
  const { status } = await post(t, { path: '/api/v1/scrape/other', body: { prompts: ['a'] }, scrape: notCalled });
  assert.equal(status, 400);
});

test('500 when the crawler itself breaks', async t => {
  const { status, json } = await post(t, {
    body: { prompts: ['a'] },
    scrape: async () => { throw new Error('Chrome is not installed'); }
  });
  assert.equal(status, 500);
  assert.equal(json.error, 'Chrome is not installed');
});

test('400 for bad input, without scraping', async t => {
  for (const body of [{}, { prompts: [] }, { prompts: [''] }, { prompts: [' \n'] }, { prompts: ['x'.repeat(10001)] }, '{not json']) {
    const { status, json } = await post(t, { body, scrape: notCalled });
    assert.equal(status, 400);
    assert.equal(json.success, false);
  }
});
