const INPUT_TIMEOUT_MS = 10000;

// Longer prompts are inserted at once: typing 10,000 characters takes minutes
const MAX_TYPED_LENGTH = 500;

/**
 * Find the chat input and leave the prompt in it, ready to be sent with Enter.
 *
 * @param {Object} page - Playwright page, already on the chat site
 * @param {string} prompt
 * @param {Object} options
 * @param {string[]} options.inputs - Selectors of the input, in order of preference
 * @param {string} [options.rejectCookies] - Button that declines optional cookies
 */
export async function enterPrompt(page, prompt, { inputs, rejectCookies }) {
  const input = await findInput(page, inputs);
  if (rejectCookies) await dismissCookieNotice(page, rejectCookies);
  await input.click({ force: true });

  const typed = prompt.length <= MAX_TYPED_LENGTH;
  for (const [index, line] of prompt.split(/\r\n|\r|\n/).entries()) {
    // A plain Enter would submit the prompt half-written
    if (index > 0) await page.keyboard.press('Shift+Enter');

    if (typed) {
      for (const char of line) {
        await page.keyboard.type(char, { delay: Math.random() * 30 + 10 });
      }
    } else if (line) {
      await page.keyboard.insertText(line);
    }
  }
}

async function findInput(page, selectors) {
  for (const selector of selectors) {
    const input = page.locator(`${selector}:visible`).first();
    if (await appears(input, INPUT_TIMEOUT_MS)) return input;
  }
  throw new Error('Could not find the chat input');
}

// The notice can cover the input. It is not shown everywhere, so its absence is fine
async function dismissCookieNotice(page, selector) {
  const button = page.locator(selector).first();
  if (!await appears(button, 5000)) return;
  await button.click();
  await button.waitFor({ state: 'hidden', timeout: 5000 });
}

async function appears(locator, timeout) {
  try {
    await locator.waitFor({ timeout });
    return true;
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    return false;
  }
}
