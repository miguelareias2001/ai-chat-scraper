import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NonRetryableError } from 'crawlee';
import { grok } from '../../src/providers/grok.js';

const timeout = () => Promise.reject(Object.assign(new Error('Timeout exceeded'), { name: 'TimeoutError' }));
const never = () => new Promise(() => {});

const answered = (body, status = 200) => async () => ({
  ok: () => status < 400,
  status: () => status,
  text: async () => body
});

function fakePage({ input = async () => {}, signUpCard = never, response = never } = {}) {
  return {
    locator(selector) {
      const locator = {
        first: () => locator,
        click: async () => {},
        waitFor: selector.includes('sign-up-card') ? signUpCard : input
      };
      return locator;
    },
    keyboard: { type: async () => {}, press: async () => {}, insertText: async () => {} },
    waitForResponse: response
  };
}

const run = options => grok.ask({ page: fakePage(options), prompt: 'hi' });

test('returns the normalised answer', async () => {
  const answer = await run({ response: answered('{"modelResponse":{"message":"hello"}}') });
  assert.equal(answer.text, 'hello');
});

test('without an input it fails before waiting for a response', async () => {
  // That wait used to be left behind and its rejection took the whole server down
  const response = () => assert.fail('must not wait for a response');
  await assert.rejects(run({ input: timeout, response }), /Could not find the chat input/);
});

test('the sign-up wall is not retryable', async () => {
  await assert.rejects(run({ signUpCard: async () => {} }), NonRetryableError);
});

test('failures another attempt may fix stay retryable', async () => {
  const cases = [
    [{ response: answered('', 429) }, /HTTP 429/],
    [{ response: answered('{"error":"busy"}') }, /without an answer/],
    [{ response: timeout, signUpCard: timeout }, /did not answer within 60s/]
  ];
  for (const [options, message] of cases) {
    await assert.rejects(run(options), error => {
      assert.match(error.message, message);
      assert.ok(!(error instanceof NonRetryableError));
      return true;
    });
  }
});
