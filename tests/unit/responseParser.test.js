import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseModelResponse } from '../../src/scraper/responseParser.js';

const event = message => JSON.stringify({ result: { response: { modelResponse: { message } } } });

test('reads a single JSON document in each known shape', () => {
  const modelResponse = { message: 'hi' };
  for (const body of [
    { result: { response: { modelResponse } } },
    { response: { modelResponse } },
    { modelResponse }
  ]) {
    assert.deepEqual(parseModelResponse(JSON.stringify(body)), modelResponse);
  }
});

test('reads a stream, with or without newlines between objects', () => {
  const token = JSON.stringify({ result: { response: { token: 'h' } } });
  assert.equal(parseModelResponse(`${token}\n${event('hi')}\n${token}`).message, 'hi');
  assert.equal(parseModelResponse(`${token}${event('hi')}${token}`).message, 'hi');
});

test('the last modelResponse in a stream wins', () => {
  assert.equal(parseModelResponse(event('draft') + event('final')).message, 'final');
});

test('braces, quotes and backslashes inside strings do not split objects', () => {
  const message = 'if (a) { b("\\") } // } { "';
  assert.equal(parseModelResponse(`${event(message)}\n${event(message)}`).message, message);
});

test('skips a malformed object and keeps reading', () => {
  assert.equal(parseModelResponse(`{bad}\n${event('hi')}`).message, 'hi');
});

test('null when there is no answer to read', () => {
  for (const body of ['', '<html></html>', '{"error":{"message":"rate limited"}}', event('cut off').slice(0, -3)]) {
    assert.equal(parseModelResponse(body), null);
  }
});
