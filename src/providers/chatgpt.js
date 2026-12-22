import { enterPrompt } from './chatInput.js';
import { readAnswerFromPage } from './pageAnswer.js';

export const chatgpt = {
  url: 'https://chatgpt.com',

  async ask({ page, prompt }) {
    await enterPrompt(page, prompt, {
      inputs: ['textarea', 'div[contenteditable="true"]'],
      rejectCookies: '#cookie-consent button[value="reject"]'
    });

    return readAnswerFromPage(page, {
      name: 'ChatGPT',
      answer: '[data-message-role="assistant"][data-message-complete] [data-assistant-markdown]:has([aria-busy="false"])',
      noise: '[role="status"]',
      codeBlock: 'div:has(> [data-message-content-controls]):has(> pre)',
      bold: '[data-d-component="text"][data-d-inline]',
      reference: '[data-d-component="popover-trigger"]',
      // Ordinary links in the text open a popover too, and those stay
      citation: '[data-d-component="popover-trigger"]:not(:has(a[href]))',
      citationName: '[data-d-component="text"]'
    });
  }
};
