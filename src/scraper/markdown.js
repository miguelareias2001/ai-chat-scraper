import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-'
});

// Turndown has no table support of its own and would run the cells together
turndown.addRule('table', {
  filter: 'table',
  replacement: (_content, table) => {
    const [header, ...body] = Array.from(table.querySelectorAll('tr'), row =>
      Array.from(row.querySelectorAll('th, td'), cell =>
        toMarkdown(cell.innerHTML).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')));
    if (!header) return '';

    const line = cells => `| ${cells.join(' | ')} |`;
    return `\n\n${[line(header), line(header.map(() => '---')), ...body.map(line)].join('\n')}\n\n`;
  }
});

// Turndown leaves a line of spaces after every item that holds a paragraph
turndown.addRule('listItem', {
  filter: 'li',
  replacement: (content, item, { bulletListMarker }) => {
    const list = item.parentNode;
    const position = Array.prototype.indexOf.call(list.children, item);
    const marker = list.nodeName === 'OL'
      ? `${Number(list.getAttribute('start') ?? 1) + position}. `
      : `${bulletListMarker} `;
    const indented = content.trim().replace(/\n(?!\n)/g, `\n${' '.repeat(marker.length)}`);
    return `${marker}${indented}${item.nextSibling ? '\n' : ''}`;
  }
});

/**
 * @param {string} html
 * @returns {string} The same content as markdown
 */
export function toMarkdown(html) {
  return turndown.turndown(html);
}
