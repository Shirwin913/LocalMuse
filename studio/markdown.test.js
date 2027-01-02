const test = require('node:test'), assert = require('node:assert/strict');
const { parse, toText } = require('./public/markdown');
const p = (...children) => ({ type: 'paragraph', children });

test('the symbols people were seeing are gone', () => {
  assert.deepEqual(parse('## 重點\n這是**很重要：**的*事*，用 `npm start` 啟動'), [
    { type: 'heading', level: 2, children: ['重點'] },
    p('這是', { type: 'strong', children: ['很重要：'] }, '的', { type: 'em', children: ['事'] }, '，用 ', { type: 'code', text: 'npm start' }, ' 啟動')]);
  assert.deepEqual(parse('***全部***')[0].children, [{ type: 'strong', children: [{ type: 'em', children: ['全部'] }] }]);
});

test('ordinary text is left alone', () => {
  for (const text of ['WTR_1_Initialize_Demand 與 __init__.py', '2*3*4 = 24，5 * 6 * 7', '*.log 和 *.txt', 'C:\\Users\\me\\file', '#標籤 不是標題', '第一行\n第二行', '<img src=x onerror=alert(1)> <script>x</script>', '半個 **粗體', '`沒關'])
    assert.deepEqual(parse(text), [p(text)], text);
});

test('code keeps every character, even while it is still being written', () => {
  const code = 'for i in range(3):\n    print("**不是粗體**")\n\n# 註解';
  assert.deepEqual(parse('```python\n' + code + '\n```\n結束'), [{ type: 'code', language: 'python', text: code }, p('結束')]);
  assert.deepEqual(parse('```js\nlet a = 1;'), [{ type: 'code', language: 'js', text: 'let a = 1;' }]);
  assert.deepEqual(parse('用 ``a`b`` 表示')[0].children[1], { type: 'code', text: 'a`b' });
});

test('lists nest, hold code and keep their numbers', () => {
  const [list] = parse('1. 安裝\n   ```bash\n   npm i\n   ```\n2. 設定\n   - 甲\n   - 乙\n\n3. 完成');
  assert.equal(list.ordered, true); assert.deepEqual(list.items.map(i => i.number), [1, 2, 3]);
  assert.deepEqual(list.items[0].children[1], { type: 'code', language: 'bash', text: 'npm i' });
  assert.equal(list.items[1].children[1].items.length, 2);
  const split = parse('1. 甲\n\n說明文字\n\n2. 乙'); assert.equal(split.length, 3); assert.equal(split[2].items[0].number, 2);
  assert.equal(parse('- a\n1. b').length, 2);
  assert.equal(parse('1. 項目\n這行不屬於清單')[1].type, 'paragraph');
  assert.equal(toText('1. 甲\n1. 乙\n1. 丙'), '1. 甲\n2. 乙\n3. 丙');
  assert.equal(toText('1. 甲\n3. 丙'), '1. 甲\n3. 丙');
  assert.equal(toText('- [ ] 未做\n- [x] 做了'), '- ☐ 未做\n- ☑ 做了');
});

test('tables, quotes and rules', () => {
  const [table, quote, rule] = parse('| 名稱 | 值 |\n|:--|--:|\n| a\\|b | **1** |\n| c | 2 |\n\n> 引用\n> 兩行\n\n---');
  assert.deepEqual(table.head, [['名稱'], ['值']]); assert.deepEqual(table.rows[0], [['a|b'], [{ type: 'strong', children: ['1'] }]]); assert.equal(table.rows.length, 2);
  assert.deepEqual(quote.children, [p('引用\n兩行')]); assert.equal(rule.type, 'rule');
  assert.equal(parse('A | B 二選一')[0].type, 'paragraph');
});

test('only safe links become links, and pictures are never loaded', () => {
  const link = (text, href) => ({ type: 'link', href, children: [text] });
  assert.deepEqual(parse('見[文件](https://example.com/a)')[0].children, ['見', link('文件', 'https://example.com/a')]);
  assert.deepEqual(parse('![圖](https://example.com/a.png)')[0].children, [link('圖', 'https://example.com/a.png')]);
  assert.deepEqual(parse('到 http://127.0.0.1:8787/。')[0].children, ['到 ', link('http://127.0.0.1:8787/', 'http://127.0.0.1:8787/'), '。']);
  for (const text of ['[按我](javascript:alert(1))', '[x](data:text/html,1)', '[x](/etc/passwd)']) assert.deepEqual(parse(text), [p(text)]);
});

test('copied text has no Markdown symbols but keeps its structure', () => {
  assert.equal(toText('### 步驟\n1. **打開** `cmd`\n   - 用系統管理員\n2. 見[說明](https://example.com)\n\n```\na = 1\n```\n| 甲 | 乙 |\n|--|--|\n| 1 | 2 |'),
    '步驟\n\n1. 打開 cmd\n   - 用系統管理員\n2. 見說明（https://example.com）\n\na = 1\n\n甲\t乙\n1\t2');
});

test('a long reply is read quickly', () => {
  const started = performance.now();
  parse(('**重點**：' + '*'.repeat(40) + ' `a` [b](c) ' + '文字'.repeat(200) + '\n').repeat(60)); parse('*'.repeat(5000)); parse('`'.repeat(5000)); parse('['.repeat(5000)); parse('**a '.repeat(2000));
  assert.ok(performance.now() - started < 1500, 'took ' + (performance.now() - started) + ' ms');
});
