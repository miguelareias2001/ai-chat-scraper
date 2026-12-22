import { enterPrompt } from './chatInput.js';
import { readAnswerFromPage } from './pageAnswer.js';

export const gemini = {
  url: 'https://gemini.google.com/app',

  async ask({ page, prompt }) {
    await enterPrompt(page, prompt, {
      inputs: ['div[contenteditable="true"]'],
      rejectCookies: 'cookie-banner [data-test-id="reject-button"]'
    });

    return readAnswerFromPage(page, {
      name: 'Gemini',
      // The actions below an answer only appear once it is finished
      answer: 'model-response:has(message-actions) message-content [aria-busy="false"]',
      noise: 'source-footnote, sources-carousel-inline',
      codeBlock: 'code-block',
      reference: 'link-block, source-inline-chip',
      citation: 'source-inline-chip',
      citationName: '.source-title'
    });
  }
};
