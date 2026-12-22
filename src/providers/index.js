import { chatgpt } from './chatgpt.js';
import { gemini } from './gemini.js';
import { grok } from './grok.js';

/**
 * A provider is a chat site: the page to open, and how to get an answer out of it.
 *
 * `ask({ page, prompt })` returns the answer in the API's shape and throws on any
 * failure, so Crawlee decides on the retry. What another attempt cannot fix, such
 * as a sign-up wall, is thrown as a NonRetryableError.
 */
export const providers = { chatgpt, gemini, grok };
