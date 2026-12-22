import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { scrapePrompts } from '../../src/crawler/scrapePrompts.js';
import { startFakeChatPage } from '../fixtures/fake-chat-page.js';

const ANSWER = 'Use **v26**.\n\n```bash\nnode -v\n```\n\nSee [Downloads](https://nodejs.org/en/download)';

// ChatGPT's label carries the cited site's icon, Gemini's only its name
const CITED = { chatgpt: 'https://nodejs.org', gemini: '' };

describe('answers read from the page', { concurrency: 2 }, () => {
  for (const provider of ['chatgpt', 'gemini']) {
    test(`${provider}: cookies declined, prompt sent whole, finished answer read as markdown`, async t => {
      const chat = await startFakeChatPage(provider);
      t.after(() => chat.close());

      const [result] = await scrapePrompts(provider, ['first line\nsecond line'], { url: chat.url, headless: true });

      assert.deepEqual(chat.cookieChoices, ['Rejeitar']);
      assert.deepEqual(chat.prompts, ['first line\nsecond line']);
      assert.equal(result.markdown, ANSWER);
      assert.deepEqual(result.sources, [
        { position: 1, url: CITED[provider], label: 'Node.js', description: '' },
        { position: 2, url: 'https://nodejs.org/en/download', label: 'Downloads', description: '' }
      ]);
    });
  }
});
