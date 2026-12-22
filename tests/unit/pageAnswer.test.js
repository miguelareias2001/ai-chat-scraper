import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAnswerFromPage } from '../../src/providers/pageAnswer.js';

const site = { name: 'Site', answer: '.answer' };

function fakePage({ waitFor = async () => {}, html = '', filled = true }) {
  const answer = { waitFor, evaluate: async () => ({ text: 'text', filled, html, sources: [] }) };
  return {
    keyboard: { press: async () => {} },
    locator: () => ({ first: () => answer }),
    waitForTimeout: async () => {}
  };
}

test('a site that never answers is named in the error', async () => {
  const waitFor = () => Promise.reject(Object.assign(new Error('Timeout'), { name: 'TimeoutError' }));
  await assert.rejects(readAnswerFromPage(fakePage({ waitFor }), site), /Site did not answer within 90s/);
});

test('an empty answer is a failure, not a success without text', async () => {
  await assert.rejects(readAnswerFromPage(fakePage({ html: '<p> </p>' }), site), /Site sent a response without an answer/);
});

test('a link that never fills in does not cost the answer', async () => {
  const answer = await readAnswerFromPage(fakePage({ html: '<p>See .</p>', filled: false }), site);
  assert.equal(answer.text, 'See .');
});
