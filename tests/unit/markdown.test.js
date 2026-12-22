import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMarkdown } from '../../src/scraper/markdown.js';

test('tables keep their cells apart, whatever is in them', () => {
  const html = `<table><tbody><tr><th><p>A|B</p></th><th>C</th></tr>
    <tr><td><p>one</p><p>two</p></td><td><code>x</code></td></tr></tbody></table>`;
  assert.equal(toMarkdown(html), '| A\\|B | C |\n| --- | --- |\n| one two | `x` |');
});

test('list items that hold paragraphs stay together', () => {
  assert.equal(toMarkdown('<ul><li><p>a</p></li><li><p>b</p></li></ul>'), '- a\n- b');
  assert.equal(toMarkdown('<ol start="3"><li>a</li><li>b<ul><li>c</li></ul></li></ol>'), '3. a\n4. b\n   - c');
});

test('code blocks keep their language and blank lines', () => {
  const html = '<pre><code class="language-js">a();\n\n  b();\n</code></pre>';
  assert.equal(toMarkdown(html), '```js\na();\n\n  b();\n```');
});
