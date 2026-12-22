import http from 'node:http';
import { once } from 'node:events';

// Markup copied from the real pages on 2026-12-22, cut down to what the scraper reads.
// Both pages open behind a cookie notice that covers the input.
const PAGES = {
  chatgpt: {
    notice: '<dialog open id="cookie-consent"><button value="accept">Aceitar</button><button value="reject">Rejeitar</button></dialog>',
    input: '<div contenteditable="true" hidden></div><textarea id="input"></textarea>',
    // The finished mark comes first and the text later, as on the real page
    empty: '<li data-message-role="assistant" data-message-complete><div data-assistant-markdown><div aria-busy="false"></div></div></li>',
    into: '[data-assistant-markdown] > div',
    answer: `
      <p><span>Use </span><span data-d-component="text" data-d-inline style="font-weight:600">v26</span><span>.</span>
        <span data-d-component="popover-trigger" role="button"><img src="https://www.google.com/s2/favicons?domain=https://nodejs.org&amp;sz=32">
          <span data-d-component="text">Node.js</span><span data-d-component="text">+1</span></span></p>
      <div><span data-message-content-controls><button>Copiar</button></span><div><span>bash</span></div>
        <pre><code data-code-language="bash">node -v</code></pre></div>
      <p>See <span data-d-component="popover-trigger" role="presentation"><a href="https://nodejs.org/en/download">Downloads</a></span></p>
      <div role="status">Pronto</div>`
  },
  gemini: {
    notice: '<cookie-banner><button data-test-id="accept-button">Aceitar</button><button data-test-id="reject-button">Rejeitar</button></cookie-banner>',
    input: '<div id="input" contenteditable="true"></div>',
    empty: '<model-response><message-content><div aria-busy="true"></div></message-content></model-response>',
    into: 'message-content > div',
    answer: `
      <p>Use <b>v26</b>.<source-footnote><sup>1</sup></source-footnote><sources-carousel-inline><source-inline-chip>
        <button><span class="source-title">Node.js</span><span class="source-count">+ 1</span></button></source-inline-chip></sources-carousel-inline></p>
      <response-element><code-block><div><span>Bash</span><button>Copiar</button></div>
        <pre><code data-code-language="bash">node -v</code></pre></code-block></response-element>
      <p>See <link-block><a href="https://nodejs.org/en/download">Downloads</a></link-block></p>`,
    finish: `document.querySelector('message-content > div').setAttribute('aria-busy', 'false');
      document.querySelector('model-response').append(document.createElement('message-actions'));`
  }
};

const pageHtml = ({ notice, input, empty, into, answer, finish = '' }) => `<!doctype html><title>Fake chat</title>
<style>#notice > * { position: fixed; inset: 0; display: block; width: 100%; height: 100%; background: #fff }
  #input { min-height: 2em; border: 1px solid }</style>
<div id="notice">${notice}</div>${input}<main></main>
<script>
  const input = document.getElementById('input');
  document.querySelector('#notice').addEventListener('click', async event => {
    if (!event.target.closest('button')) return;
    await fetch('/cookies', { method: 'POST', body: event.target.textContent });
    document.querySelector('#notice').remove();
  });
  input.addEventListener('keydown', async event => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    await fetch('/prompt', { method: 'POST', body: input.value ?? input.innerText });
    const main = document.querySelector('main');
    main.innerHTML = ${JSON.stringify(empty)};
    setTimeout(() => { main.querySelector(${JSON.stringify(into)}).innerHTML = '<p>Use</p>'; }, 800);
    setTimeout(() => {
      main.querySelector(${JSON.stringify(into)}).innerHTML = ${JSON.stringify(answer)};
      ${finish}
      // The link is there before its text is
      const link = main.querySelector('a');
      const label = link.textContent;
      link.textContent = '';
      setTimeout(() => { link.textContent = label; }, 4000);
    }, 1600);
  });
</script>`;

/**
 * Local stand-in for a chat site whose answers are read from the page.
 *
 * @param {'chatgpt'|'gemini'} name
 * @returns {Promise<Object>} { url, prompts, cookieChoices, close() }
 */
export async function startFakeChatPage(name) {
  const prompts = [];
  const cookieChoices = [];

  const server = http.createServer(async (req, res) => {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      if (req.url === '/prompt') prompts.push(body.trim());
      if (req.url === '/cookies') cookieChoices.push(body);
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(pageHtml(PAGES[name]));
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    prompts,
    cookieChoices,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
}
