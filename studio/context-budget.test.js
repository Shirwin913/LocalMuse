const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { estimateTokens } = require('./log-reader');
const { CONTEXT_TOKENS, PROMPT_TOKENS, clipToTokens, fitHistory, fitMessages, overflowTokens, smallerBudget } = require('./context-budget');

const SYSTEM = '你是本機助手。'.repeat(60);
const talk = (count, length) => Array.from({ length: count }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `第${i + 1}則` + '內容'.repeat(length / 2) }));
const size = messages => messages.reduce((sum, m) => sum + estimateTokens(m.content) + 8, 0);

test('a short conversation is sent unchanged', () => {
  const history = talk(4, 50), fit = fitMessages({ system: SYSTEM, history, last: { text: '你好' } });
  assert.deepEqual(fit.messages, [{ role: 'system', content: SYSTEM }, ...history, { role: 'user', content: '你好' }]);
  assert.equal(fit.clipped, false);
});

test('a long conversation keeps the newest turns and the whole question', () => {
  const history = talk(40, 1000), fit = fitMessages({ system: SYSTEM, history, last: { text: '那下一步呢？' } });
  assert.ok(size(fit.messages) <= PROMPT_TOKENS, String(size(fit.messages)));
  assert.equal(fit.messages.at(-1).content, '那下一步呢？');
  assert.equal(fit.messages.at(-2).content, history.at(-1).content);
  assert.equal(fit.messages[1].role, 'user');
  assert.ok(!fit.messages.some(m => m.content.startsWith('第1則')));
});

test('a long document is shortened but its question and instructions survive', () => {
  const last = { before: '重點是什麼？\n', text: '這是很長的中文文件。'.repeat(5000), after: '\n請直接回答。' };
  const fit = fitMessages({ system: SYSTEM, history: [], last }), sent = fit.messages.at(-1).content;
  assert.ok(size(fit.messages) <= PROMPT_TOKENS);
  assert.ok(sent.startsWith(last.before) && sent.endsWith(last.after));
  assert.equal(fit.clipped, true); assert.equal(fit.totalChars, last.text.length);
  assert.ok(fit.readChars > 3000, 'most of the window should be used: ' + fit.readChars);
});

test('a document and a long conversation share the window', () => {
  const fit = fitMessages({ system: SYSTEM, history: talk(20, 800), last: { text: '文件'.repeat(20000) } });
  assert.ok(size(fit.messages) <= PROMPT_TOKENS); assert.ok(fit.messages.length > 2, 'some history is kept');
});

test('an old oversized message is shortened instead of losing everything', () => {
  const kept = fitHistory([{ role: 'user', content: '文'.repeat(20000) }, { role: 'assistant', content: '好的' }], 2000);
  assert.equal(kept.length, 2); assert.match(kept[0].content, /因長度限制省略）$/); assert.equal(kept[1].content, '好的');
});

test('clipping is fast on huge text and never splits an emoji', () => {
  const started = Date.now(), clipped = clipToTokens('😀'.repeat(3000000), 500);
  assert.ok(Date.now() - started < 1000); assert.ok(clipped.length > 0 && clipped.length % 2 === 0);
  assert.equal(clipToTokens('短文字', 100), '短文字'); assert.equal(clipToTokens('文字', 0), '');
});

test('a rejected prompt is recognised and the next try is smaller', () => {
  const real = { error: 'llama.cpp: {"error":{"code":400,"message":"request (10754 tokens) exceeds the available context size (8192 tokens), try increasing it","type":"exceed_context_size_error","n_prompt_tokens":10754,"n_ctx":8192}}' };
  assert.equal(overflowTokens(real), 10754);
  assert.equal(overflowTokens({ error: '專案生成引擎 正在生成作品，請完成後再使用語言模型。' }), 0); assert.equal(overflowTokens(null), 0);
  const next = smallerBudget(PROMPT_TOKENS, 10754);
  assert.ok(next < PROMPT_TOKENS * .65 && next > 1000); assert.ok(smallerBudget(PROMPT_TOKENS, CONTEXT_TOKENS + 1) <= PROMPT_TOKENS * .8);
});

// The smallest valid PDF: Node keeps an upload this small in its shared buffer pool.
function smallPdf(text) {
  const stream = `BT /F1 14 Tf 50 700 Td (${text}) Tj ET`;
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let body = '%PDF-1.4\n'; const offsets = objects.map((o, i) => { const at = body.length; body += `${i + 1} 0 obj${o}endobj\n`; return at; });
  const xref = body.length; body += `xref\n0 6\n0000000000 65535 f \n${offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.concat([Buffer.from(body.slice(0, 200)), Buffer.from(body.slice(200))]);
}
test('small PDFs are readable every time once copied out of the buffer pool', async () => {
  const module = require('pdf-parse'), pdfParse = module.default || module;
  for (let i = 0; i < 5; i++) { const upload = smallPdf('Invoice A-' + i); assert.match((await pdfParse(new Uint8Array(upload))).text, new RegExp('Invoice A-' + i)); }
  assert.match(fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8'), /pdfParse\(new Uint8Array\(req\.file\.buffer\)\)/);
});
