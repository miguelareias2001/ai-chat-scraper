# AI Chat Scraper

[![test](https://github.com/miguelareias2001/ai-chat-scraper/actions/workflows/test.yml/badge.svg)](https://github.com/miguelareias2001/ai-chat-scraper/actions/workflows/test.yml)

A REST API that submits prompts to the web chats of ChatGPT, Gemini and Grok with a real browser, without an account, and returns the answers as structured JSON. Built with [Crawlee](https://crawlee.dev)'s `PlaywrightCrawler`, [Patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright) and Express.

## Status

Checked from a single IP address in Portugal, with at most 10 prompts per site: ChatGPT and Gemini on 2026-12-22, Grok on 2026-12-22 and again on 2026-12-29.

| Provider | Live result |
|----------|-------------|
| `chatgpt` | Answers, including web search with sources |
| `gemini` | Answers, including web search with sources |
| `grok` | **Does not answer anonymous visitors.** The page accepts the prompt, then shows a sign-up card. The API reports `Grok asks for an account before answering (sign-up wall)` |

What the Grok check on 2026-12-29 found:

- The wall comes before the first answer. The page shows the card without sending the prompt to its conversation endpoint.
- It is not a usage limit. In the page's own code, the check that runs before a prompt is sent returns `sign-up` for any visitor without a signed-in user, before it looks at anything else.
- It is the same through the home page and through a `grok.com/?q=` link, and in a second browser that does not use this scraper. `x.com/i/grok` redirects to a login page.
- Not checked: other countries. That code has no country condition, but Grok could serve different code elsewhere.

The scraper has no login support and does not try to get around sign-up walls or CAPTCHAs. How many prompts in a row each site accepts from one IP address was not measured.

**Terms of use:** all three companies restrict automated access to these pages. Read the terms before pointing this at them, and use the official APIs in production.

| Company | Terms | Official API |
|---------|-------|--------------|
| OpenAI | [Terms of use](https://openai.com/policies/eu-terms-of-use/): no automatic or programmatic extraction of data or output | [OpenAI API](https://platform.openai.com) |
| Google | [Terms of Service](https://policies.google.com/terms): no automated access that goes against robots.txt, and [Gemini's](https://gemini.google.com/robots.txt) excludes its chat pages | [Gemini API](https://ai.google.dev) |
| xAI | [Acceptable Use Policy](https://x.ai/legal/acceptable-use-policy): no unauthorized automated access (read in [this archive](https://ai.info/policies/xai/acceptable-use-policy)) | [xAI API](https://x.ai/api) |

## How it works

1. `POST /api/v1/scrape/:provider` validates the prompts and starts one crawl for the request.
2. Crawlee opens the site in Chrome, one page per prompt, up to 3 at a time.
3. The provider declines optional cookies if asked, finds the chat input, enters the prompt and submits it. Line breaks go in as Shift+Enter, because a plain Enter would submit half a prompt. Prompts over 500 characters are inserted at once instead of typed.
4. It waits for the finished answer and maps it to one shape, the same for every provider.

How the answer is read depends on the site:

- **Grok** sends it as JSON, so it is read from the response of the `/conversations/new` endpoint, with its sources and search queries.
- **ChatGPT and Gemini** are read from the page. The scraper waits for the site's own mark that the answer is finished and then for the text to stop changing, because the mark can come first. It drops the site's buttons and labels, and converts the HTML to markdown, with code blocks and tables. Selectors rely on markup, never on visible text, so they do not depend on the page's language.

**Adding a site** takes one file in `src/providers/` with a `url` and an `ask({ page, prompt })`, and a line in `src/providers/index.js`. The queue, retries, proxies, validation and endpoint come with it.

**Why a visible browser?** Chrome runs non-headless with Patchright and `--disable-blink-features=AutomationControlled`, to look like an ordinary browser. The cost is that the machine needs a display.

### Failures and retries

| Failure | What happens |
|---------|--------------|
| Blocked page load, HTTP error, timeout, no chat input, response without an answer | Retried up to 5 times |
| Sign-up wall | Fails at once: another attempt cannot answer it |

- Before each retry, and before the page loads again, the crawler waits an exponential backoff with full jitter: a random delay between 0 and `2s × 2^(retry-1)`, capped at 30s. Jitter keeps parallel pages from retrying in lockstep.
- A retryable failure retires its Crawlee session. With `PROXY_URLS` set, each session is pinned to one proxy, and pages on different proxies use separate browsers. The retry takes the next proxy in the list.
- One failed prompt does not discard the others: every prompt gets its own result, in the order it was sent.
- Each API request crawls with its own in-memory queue, so requests that overlap cannot disturb each other. The limit of 3 pages applies to each request, not to the whole server.

## Usage

Requires Node.js 22+ and Google Chrome.

```bash
npm install
npm start
```

```bash
curl -X POST http://localhost:3000/api/v1/scrape/chatgpt \
  -H "Content-Type: application/json" \
  -d '{"prompts": ["Explain quantum computing in simple terms", "What is the capital of France?"]}'
```

## API

### POST /api/v1/scrape/:provider

`:provider` is `chatgpt`, `gemini` or `grok`.

| Field | Type | Description |
|-------|------|-------------|
| `prompts` | string[] | At least one prompt, each up to 10,000 characters and not blank. The whole body can be up to 100 KB. |

The request stays open until every prompt has an answer or has run out of retries.

| Status | Meaning |
|--------|---------|
| 200 | At least one prompt was answered. Check `failed` and each result's `success`. |
| 400 | Invalid body or unsupported provider |
| 502 | No prompt was answered; `results` has the reason for each |
| 413 | The body is over 100 KB |
| 500 | Unexpected internal error |

Example of a 200 response (illustrative values):

```json
{
  "success": true,
  "count": 2,
  "succeeded": 1,
  "failed": 1,
  "results": [
    {
      "success": true,
      "prompt": "Explain quantum computing in simple terms",
      "text": "Quantum computing uses...",
      "markdown": "Quantum computing uses...",
      "sources": [
        {
          "position": 1,
          "url": "https://example.com/article",
          "label": "Example",
          "description": ""
        }
      ],
      "searchQueries": [],
      "model": null
    },
    {
      "success": false,
      "prompt": "What is the capital of France?",
      "error": "ChatGPT did not answer within 90s"
    }
  ]
}
```

`text` and `markdown` carry the same string, in markdown.

What `sources` holds depends on the site:

| | ChatGPT | Gemini | Grok |
|---|---|---|---|
| Links in the answer | Full URL | Full URL | – |
| Citation labels | Name and site, such as `https://nodejs.org`, not the exact page | Name only, `url` is empty | Full URL and description |
| `searchQueries`, `model` | Empty, `null` | Empty, `null` | When Grok sends them |

A label such as "Node.js +1" stands for several sources and only the first is listed.

### GET /health

Returns `{ "status": "healthy", "timestamp": "..." }`.

## Configuration

Environment variables, also read from `.env` (see `.env.example`):

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |
| `NODE_ENV` | Environment name, only logged | `development` |
| `LOG_LEVEL` | Logging level | `info` |
| `LOG_FILE` | Log file path | `logs/app.log` |
| `PROXY_URLS` | Comma-separated proxy URLs (http, https, socks) | none |

Concurrency (3), retries (5) and the time limit per attempt (180s) are set in `src/crawler/scrapePrompts.js`.

## Tests

| Command | What it does | Sends live prompts |
|---------|--------------|--------------------|
| `npm test` | Unit tests: parsing, markdown, providers, API, backoff, proxy configuration. Runs in CI. | No |
| `npm run test:integration` | The real crawler and headless Chrome against local stand-ins for the three sites: answers read from the page, cookie notices, result order, multi-line and 10,000-character prompts, retries, blocked page loads, sign-up wall, proxy rotation, overlapping requests | No |
| `npm run smoke-test` | 10 prompts, one by one, through a running server | Yes |
| `npm run concurrency-test` | 3 simultaneous API requests to a running server | Yes |
| `npm run load-test` | 1000 prompts in batches of 10; saves the results in `storage/` | Yes |

The last three expect a running server (`PORT`, default 3000) and take the provider as an argument, `chatgpt` by default: `npm run smoke-test -- gemini`.

## Project structure

```
src/
├── index.js                      # Entry point
├── server.js                     # Express app and startup
├── config/
│   ├── index.js                  # Environment variables
│   └── proxy.js                  # PROXY_URLS parsing
├── routes/scrape.js              # Scrape endpoint
├── crawler/
│   ├── scrapePrompts.js          # Crawlee setup, one result per prompt
│   └── backoff.js                # Retry backoff with jitter
├── providers/
│   ├── index.js                  # The list of supported sites
│   ├── chatgpt.js, gemini.js     # Selectors of each site
│   ├── grok.js                   # Reads the network response
│   ├── chatInput.js              # Cookie notice, input, typing
│   └── pageAnswer.js             # Waits for an answer on the page and reads it
├── scraper/
│   ├── markdown.js               # HTML to markdown
│   ├── responseParser.js         # Finds Grok's answer in the JSON stream
│   └── responseTransformer.js    # Maps it to the API's shape
├── middleware/errorHandler.js
└── utils/logger.js
tests/
├── unit/                         # Offline, run in CI
├── integration/                  # Real browser, local stand-ins
├── fixtures/                     # The stand-in sites
└── *-test.js                     # Against a live server
```

## Known limits

- The page selectors match the markup of 2026-12-22 and break when a site changes it. The error then says which step failed.
- In one live ChatGPT answer a link came out without its text. The scraper now waits longer for empty links, but the cause was not confirmed.
- The Grok answer format could not be checked against the live site, because of the sign-up card.
- Synchronous API: there is no job queue, so long batches hold the HTTP connection open.
- No cap on simultaneous API requests, and each one starts its own browser.
- Proxy rotation is tested with local stand-in proxies, not with commercial ones.
