// Reads the Markdown that chat models write. parse() returns plain data and toText() turns it
// into clean text, so both can be tested in Node; only render() touches the page. render() builds
// elements itself and never uses innerHTML, so nothing inside a reply can run as HTML.
//
// Deliberately smaller than full Markdown: underscores never mean emphasis (log names such as
// WTR_1_Init and __init__ stay intact) and pictures become links, so a reply cannot make the
// page load something from the internet.
(root => {
  'use strict';
  const FENCE = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
  const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
  const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
  const QUOTE = /^\s{0,3}>\s?/;
  const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(.*)$/;
  const DIVIDER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

  const INLINE = new RegExp([
    /\\([*_`~|#])/, // 1: escaped symbol
    /(`+)(?!`)(.*?[^`])\2(?!`)/, // 2, 3: code
    /\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/, // 4: bold
    /(?<![\w*])\*(?=[^\s*.])(.*?[^\s*])\*(?![\w*])/, // 5: italic
    /~~(?=\S)(.+?)(?<=\S)~~/, // 6: struck out
    /!?\[([^\]\n]*)\]\(((?:https?:\/\/|mailto:)[^\s)]+)(?:\s+"[^"\n]*")?\)/, // 7, 8: link
    /(https?:\/\/[^\s<>()"'`*|\u3000-\u303f\uff00-\uffef]+)/, // 9: bare address
    /<br\s*\/?>/
  ].map(r => r.source).join('|'), 'i');

  function inline(text) {
    const out = [];
    const add = value => { if (typeof value === 'string' && typeof out.at(-1) === 'string') out[out.length - 1] += value; else if (value !== '') out.push(value); };
    let rest = text;
    for (let match; rest && (match = INLINE.exec(rest));) {
      add(rest.slice(0, match.index));
      let taken = match[0].length;
      if (match[1]) add(match[1]);
      else if (match[3] != null) add({ type: 'code', text: match[3].replace(/^ (.+) $/, '$1') });
      else if (match[4] != null) add({ type: 'strong', children: inline(match[4]) });
      else if (match[5] != null) add({ type: 'em', children: inline(match[5]) });
      else if (match[6] != null) add({ type: 'del', children: inline(match[6]) });
      else if (match[8]) add({ type: 'link', href: match[8], children: [match[7] || match[8]] });
      else if (match[9]) { const href = match[9].replace(/[.,;:!?]+$/, ''); taken = href.length; add({ type: 'link', href, children: [href] }); }
      else add('\n');
      rest = rest.slice(match.index + taken);
    }
    add(rest);
    return out;
  }

  const indentOf = line => line.length - line.trimStart().length;
  const cells = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(cell => inline(cell.trim()));
  const isTable = (lines, i) => lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('|') && DIVIDER.test(lines[i + 1]);
  const startsBlock = (lines, i) => FENCE.test(lines[i]) || HEADING.test(lines[i]) || RULE.test(lines[i]) || QUOTE.test(lines[i]) || ITEM.test(lines[i]) || isTable(lines, i);

  function list(lines, start) {
    const [, lead, mark] = ITEM.exec(lines[start]), base = lead.length, ordered = /\d/.test(mark);
    const items = []; let i = start, body = null, column = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        // A blank line only stays inside the list if the list goes on after it.
        let next = i + 1; while (next < lines.length && !lines[next].trim()) next++;
        const item = next < lines.length && ITEM.exec(lines[next]);
        const goesOn = next < lines.length && (indentOf(lines[next]) >= base + 2 || (item && item[1].length >= base && /\d/.test(item[2]) === ordered && !RULE.test(lines[next])));
        if (!goesOn) break;
        body.push(''); i = next; continue;
      }
      const item = !RULE.test(line) && ITEM.exec(line);
      if (item && item[1].length <= base + 1) {
        if (item[1].length < base || /\d/.test(item[2]) !== ordered) break;
        column = item[1].length + item[2].length + Math.min(item[3].length, 4);
        body = [item[4].replace(/^\[( |x)\] /i, (all, mark) => mark === ' ' ? '☐ ' : '☑ ')]; items.push({ number: ordered ? parseInt(item[2], 10) : 0, body });
      } else if (indentOf(line) >= base + 2) body.push(line.slice(Math.min(indentOf(line), column)));
      else break;
      i++;
    }
    return { block: { type: 'list', ordered, items: items.map(({ number, body }) => ({ number, children: blocks(body) })) }, next: i };
  }

  function blocks(lines) {
    const out = [];
    for (let i = 0; i < lines.length;) {
      const line = lines[i]; let match;
      if (!line.trim()) { i++; continue; }
      if ((match = FENCE.exec(line))) {
        const [, lead, fence, language] = match, code = []; i++;
        // A missing closing line is normal while the reply is still being written.
        while (i < lines.length && !(lines[i].trim().startsWith(fence) && /^[`~]+$/.test(lines[i].trim()))) { code.push(lines[i].slice(Math.min(indentOf(lines[i]), lead.length))); i++; }
        i++; out.push({ type: 'code', language, text: code.join('\n') });
      } else if ((match = HEADING.exec(line))) { out.push({ type: 'heading', level: match[1].length, children: inline(match[2]) }); i++; }
      else if (RULE.test(line)) { out.push({ type: 'rule' }); i++; }
      else if (QUOTE.test(line)) {
        const inner = []; while (i < lines.length && QUOTE.test(lines[i])) inner.push(lines[i++].replace(QUOTE, ''));
        out.push({ type: 'quote', children: blocks(inner) });
      } else if (ITEM.test(line)) { const result = list(lines, i); out.push(result.block); i = result.next; }
      else if (isTable(lines, i)) {
        const head = cells(line), rows = []; i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]));
        out.push({ type: 'table', head, rows });
      } else {
        const text = [line]; i++;
        while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) text.push(lines[i++]);
        out.push({ type: 'paragraph', children: inline(text.join('\n')) });
      }
    }
    return out;
  }
  const parse = text => blocks(String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'));

  // Numbers follow the reply (a list that goes on with "3." stays 3), except the common
  // "1. 1. 1." way of writing, which counts up.
  function numbered(items) {
    let last = null;
    return items.map(item => (last = last === null ? item.number : Math.max(item.number, last + 1)));
  }

  // ---------- Clean text, for copying into programs that do not know Markdown ----------
  const plain = nodes => nodes.map(node => typeof node === 'string' ? node : node.type === 'code' ? node.text
    : node.type === 'link' ? (plain(node.children) === node.href ? node.href : plain(node.children) + '（' + node.href + '）') : plain(node.children)).join('');
  function blockText(block) {
    switch (block.type) {
      case 'code': return block.text;
      case 'rule': return '---';
      case 'quote': return treeText(block.children);
      case 'table': return [block.head, ...block.rows].map(row => row.map(plain).join('\t')).join('\n');
      case 'list': {
        const numbers = numbered(block.items);
        return block.items.map((item, i) => { const mark = block.ordered ? numbers[i] + '. ' : '- '; return mark + treeText(item.children, '\n').replace(/\n(?=.)/g, '\n' + ' '.repeat(mark.length)); }).join('\n');
      }
      default: return plain(block.children);
    }
  }
  const treeText = (tree, gap = '\n\n') => tree.map(blockText).join(gap);
  const toText = text => treeText(parse(text));

  // ---------- Page ----------
  function element(tag, children = [], props = {}) { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; }
  const inlineDom = nodes => nodes.map(node => typeof node === 'string' ? node : node.type === 'code' ? element('code', [node.text])
    : node.type === 'link' ? element('a', inlineDom(node.children), { href: node.href, target: '_blank', rel: 'noopener noreferrer' }) : element(node.type, inlineDom(node.children)));
  function blockDom(block, options) {
    switch (block.type) {
      case 'code': {
        const head = element('div', [element('span', [block.language || '程式碼'])], { className: 'md-code-head' });
        const button = options.codeButton?.(block.text); if (button) head.append(button);
        return element('div', [head, element('pre', [element('code', [block.text])])], { className: 'md-code' });
      }
      case 'rule': return element('hr');
      case 'quote': return element('blockquote', block.children.map(child => blockDom(child, options)));
      case 'heading': return element('h' + Math.min(6, block.level + 2), inlineDom(block.children), { className: 'md-heading' });
      case 'table': return element('div', [element('table', [
        element('thead', [element('tr', block.head.map(cell => element('th', inlineDom(cell))))]),
        element('tbody', block.rows.map(row => element('tr', row.map(cell => element('td', inlineDom(cell))))))])], { className: 'md-table' });
      case 'list': {
        const numbers = numbered(block.items);
        return element(block.ordered ? 'ol' : 'ul', block.items.map((item, i) => element('li', item.children.map(child => blockDom(child, options)), block.ordered ? { value: numbers[i] } : {})));
      }
      default: return element('p', inlineDom(block.children));
    }
  }
  // Only parts that changed are rebuilt, so a growing reply does not flicker or lose a selection.
  const drawn = new WeakMap();
  function render(container, text, options = {}) {
    const tree = parse(text), before = drawn.get(container) || [], keys = tree.map(block => JSON.stringify(block));
    keys.forEach((key, i) => {
      if (before[i] === key) return;
      const node = blockDom(tree[i], options);
      if (container.children[i]) container.children[i].replaceWith(node); else container.append(node);
    });
    while (container.children.length > keys.length) container.lastElementChild.remove();
    drawn.set(container, keys);
  }

  const api = { parse, toText, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Markdown = api;
})(typeof window === 'undefined' ? globalThis : window);
