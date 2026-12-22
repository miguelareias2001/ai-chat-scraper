import { toMarkdown } from '../scraper/markdown.js';

const ANSWER_TIMEOUT_MS = 90000;
const POLL_MS = 500;
const SETTLED_POLLS = 4;
// An answer with a link that stays empty is still worth having, only later
const SETTLED_POLLS_WITH_EMPTY_LINK = 20;

/**
 * Send the prompt that is in the input and read the answer from the page.
 *
 * Every selector describes markup, never visible text, so they hold in any language.
 *
 * @param {Object} page - Playwright page with the prompt already in the input
 * @param {Object} site
 * @param {string} site.name - Used in error messages
 * @param {string} site.answer - The answer, once the site marks it as finished
 * @param {string} site.noise - Elements inside the answer that are not part of it
 * @param {string} site.codeBlock - Wrapper of a code block, with its header and buttons
 * @param {string} [site.bold] - Elements that may be bold through CSS alone
 * @param {string} site.reference - Links and citations, which may fill in after the text
 * @param {string} site.citation - Label that stands for a cited site
 * @param {string} site.citationName - The name inside that label
 * @returns {Promise<Object>} The answer in the API's shape
 */
export async function readAnswerFromPage(page, site) {
  const deadline = Date.now() + ANSWER_TIMEOUT_MS;
  await page.keyboard.press('Enter');

  // Not .last(): in Patchright 1.57 it never matches. A new chat has a single answer
  const answer = page.locator(site.answer).first();
  try {
    await answer.waitFor({ state: 'attached', timeout: ANSWER_TIMEOUT_MS });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    throw new Error(`${site.name} did not answer within ${ANSWER_TIMEOUT_MS / 1000}s`);
  }
  await waitUntilSettled(page, answer, site, deadline);

  const { html, sources } = await answer.evaluate(extractAnswer, site);
  const markdown = toMarkdown(html);
  if (!markdown) throw new Error(`${site.name} sent a response without an answer`);

  return {
    text: markdown,
    markdown,
    sources: sources.map((source, index) => ({ position: index + 1, ...source, description: '' })),
    searchQueries: [],
    model: null
  };
}

// The finished mark can show up before the text does, so wait until nothing changes
async function waitUntilSettled(page, answer, { name, reference }, deadline) {
  let previous = '';
  let unchanged = 0;
  while (Date.now() < deadline) {
    const { text, filled } = await answer.evaluate((element, selector) => ({
      text: element.innerText,
      filled: [...element.querySelectorAll(selector)].every(link => link.textContent.trim())
    }), reference);
    unchanged = text.trim() && text === previous ? unchanged + 1 : 0;
    if (unchanged >= (filled ? SETTLED_POLLS : SETTLED_POLLS_WITH_EMPTY_LINK)) return;
    previous = text;
    await page.waitForTimeout(POLL_MS);
  }
  throw new Error(`${name} did not finish its answer within ${ANSWER_TIMEOUT_MS / 1000}s`);
}

/** Runs in the browser: the answer's HTML without the site's controls, and what it cites. */
function extractAnswer(answer, { noise, codeBlock, bold, citation, citationName }) {
  const sources = [];
  const addSource = (url, label) => {
    if (!url && !label) return;
    if (!sources.some(source => source.url === url && source.label === label)) sources.push({ url, label });
  };

  // Computed styles need the element on the page, so mark the bold text before copying
  const boldMark = 'data-scraper-bold';
  if (bold) {
    for (const element of answer.querySelectorAll(bold)) {
      if (getComputedStyle(element).fontWeight >= 600 && !element.closest('h1, h2, h3, h4, h5, h6, th')) {
        element.setAttribute(boldMark, '');
      }
    }
  }
  const copy = answer.cloneNode(true);

  for (const label of copy.querySelectorAll(citation)) {
    // The label only links on click. Its icon, when it has one, names the site
    const icon = label.querySelector('img[src*="domain="]');
    const url = icon ? new URL(icon.src).searchParams.get('domain') : '';
    addSource(url, (label.querySelector(citationName) ?? label).textContent.trim());
    label.remove();
  }

  for (const block of copy.querySelectorAll(codeBlock)) {
    const pre = block.querySelector('pre');
    if (!pre) continue;
    const code = pre.querySelector('code');
    if (code?.dataset.codeLanguage) code.className = `language-${code.dataset.codeLanguage}`;
    block.replaceWith(pre);
  }

  for (const element of copy.querySelectorAll(`${noise}, button, svg, [hidden], [aria-hidden="true"]`)) {
    element.remove();
  }

  for (const element of copy.querySelectorAll(`[${boldMark}]`)) {
    const strong = document.createElement('strong');
    strong.append(...element.childNodes);
    element.replaceWith(strong);
  }

  for (const link of copy.querySelectorAll('a[href^="http"]')) {
    addSource(link.href, link.textContent.trim());
  }

  return { html: copy.innerHTML, sources };
}
