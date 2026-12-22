import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toApiResponse } from '../../src/scraper/responseTransformer.js';

test('maps a full modelResponse', () => {
  assert.deepEqual(
    toApiResponse({
      message: '**Paris**',
      model: 'grok-x',
      query: 'capital of France',
      webSearchResults: [
        { url: 'https://a.example', siteName: 'A', title: 'Title', description: 'About A' },
        { url: 'https://b.example', title: 'B', preview: 'Preview of B' },
        {}
      ]
    }),
    {
      text: '**Paris**',
      markdown: '**Paris**',
      sources: [
        { position: 1, url: 'https://a.example', label: 'A', description: 'About A' },
        { position: 2, url: 'https://b.example', label: 'B', description: 'Preview of B' },
        { position: 3, url: '', label: 'Unknown', description: '' }
      ],
      searchQueries: ['capital of France'],
      model: 'grok-x'
    }
  );
});

test('does not invent a model or sources that Grok did not send', () => {
  const answer = toApiResponse({ message: 'hi' });
  assert.equal(answer.model, null);
  assert.deepEqual(answer.sources, []);
  assert.deepEqual(answer.searchQueries, []);
});

test('accepts a list of search queries', () => {
  assert.deepEqual(toApiResponse({ message: 'hi', query: ['a', 'b'] }).searchQueries, ['a', 'b']);
});
