import http from 'node:http';
import { once } from 'node:events';

const SIGN_UP_CARD = '<div data-testid="anon-paywall-sign-up-card">Sign up to continue</div>';

// Same submit rule as grok.com: Enter sends, Shift+Enter breaks the line
const CHAT_PAGE = `<!doctype html><title>Fake Grok</title>
<div id="input" contenteditable="true" style="min-height:2em;border:1px solid"></div>
<main></main>
<script>
  const input = document.getElementById('input');
  input.addEventListener('keydown', async event => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    const message = input.innerText;
    input.textContent = '';
    if (location.search.includes('signup')) {
      document.querySelector('main').innerHTML = '${SIGN_UP_CARD}';
      return;
    }
    await fetch('/rest/app-chat/conversations/new', { method: 'POST', body: message });
  });
</script>`;

/** The newline-delimited JSON stream the conversation endpoint answers with */
export function answerStream(message, extra = {}) {
  return [
    { result: { response: { token: message.slice(0, 3) } } },
    { result: { response: { modelResponse: { message, ...extra } } } },
    { result: { title: { newTitle: 'Title' } } }
  ].map(event => JSON.stringify(event)).join('\n');
}

/**
 * Local stand-in for grok.com, so the crawler can be tested without sending prompts to xAI.
 *
 * @param {Object} [options]
 * @param {'chat'|'signup'} [options.page='chat'] - What the page does
 * @param {Function} [options.answer] - (prompt, attempt) => { status, body, delayMs }
 * @param {number} [options.blockedVisits=0] - How many page loads to refuse first, with a 403
 * @returns {Promise<Object>} { url, prompts, visits(), close() }
 */
export async function startFakeGrok({
  page = 'chat',
  answer = prompt => ({ body: answerStream(`Answer to: ${prompt}`) }),
  blockedVisits = 0
} = {}) {
  const prompts = [];
  let visits = 0;

  const server = http.createServer(async (req, res) => {
    if (req.url.endsWith('/conversations/new')) {
      let prompt = '';
      for await (const chunk of req) prompt += chunk;
      prompt = prompt.trim();
      prompts.push(prompt);

      const attempt = prompts.filter(p => p === prompt).length;
      const { status = 200, body = '', delayMs = 0 } = answer(prompt, attempt);
      await new Promise(resolve => setTimeout(resolve, delayMs));
      res.writeHead(status, { 'content-type': 'application/json' }).end(body);
      return;
    }
    // Also Chrome's own background requests, when this server plays a proxy
    if (req.method !== 'GET' || req.url.endsWith('/favicon.ico')) {
      res.writeHead(404).end();
      return;
    }
    visits++;
    res.writeHead(visits <= blockedVisits ? 403 : 200, { 'content-type': 'text/html' }).end(CHAT_PAGE);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://127.0.0.1:${server.address().port}/grok.com${page === 'signup' ? '?signup' : ''}`,
    prompts,
    visits: () => visits,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
}
