// All log content below is made up; never paste real equipment logs into this public repository.
const test = require('node:test'), assert = require('node:assert/strict');
const { isLogName, isLogFile, decodeText, parseLog, buildDigest, buildPrompt, trimHistory, estimateTokens } = require('./log-reader');

const at = seconds => new Date(Date.UTC(2030, 0, 2, 0, 0, seconds)).toISOString().slice(0, 19).replace('T', ' ') + ',123';
// One heartbeat a minute for a whole day, with a few things worth finding.
function dayLog() {
  const lines = [];
  for (let m = 0; m < 1440; m++) {
    lines.push(`${at(m * 60)} [INFO] [PROCESS] {"CMD":"HEART_BEAT"}`);
    if (m % 60 === 5) lines.push(`${at(m * 60 + 1)} [INFO] [PROCESS] {"CMD":"DEMO_ALARM","TEXT":"Door Alarm"}`);
    if (m % 120 === 6) lines.push(`${at(m * 60 + 2)} [INFO] [PROCESS] {"CMD":"DEMO_ALARM_COPY","TEXT":"Door Alarm"}`);
    if (m === 875) lines.push(`${at(m * 60 + 3)} [WARN] [CHECK] 第一行說明`, '{', '  結果: 找不到批號 LOT778899', '}');
    if (m === 1100) lines.push(`${at(m * 60 + 4)} [INFO] [PROCESS] {"CMD":"SEND","ACTION_RESULT":"False","MESSAGE":"模式不符, 無法派送"}`);
  }
  return Buffer.from(lines.join('\r\n') + '\r\n');
}
const file = { name: 'demo.log (2).0', buffer: dayLog() };
const ask = (...questions) => buildDigest(file, questions);

test('log names are recognised, including rolled and copied ones', () => {
  for (const name of ['a.log', 'A.LOG', 'a.log.1', 'a_20300102.log (2).0', 'a.log(1) (2).0', 'a.log.2030-01-02']) assert.ok(isLogName(name), name);
  for (const name of ['a.pdf', 'catalog', 'a.log.zip', 'a.docx', 'blog.txt', '']) assert.ok(!isLogName(name), name);
});

test('a long .txt with timestamps is read as a log, ordinary text is not', () => {
  assert.ok(isLogFile('demo.txt', file.buffer));
  assert.ok(!isLogFile('demo.txt', file.buffer.subarray(0, 3000)));
  assert.ok(!isLogFile('novel.txt', Buffer.from('一段普通的文字。\n'.repeat(4000))));
});

test('Big5, UTF-8 and UTF-16 are detected', () => {
  const big5 = decodeText(Buffer.from([0x4f, 0x4b, 0x20, 0xa5, 0xa2, 0xb1, 0xd1]));
  assert.deepEqual(big5, { text: 'OK 失敗', encoding: 'Big5' });
  assert.deepEqual(decodeText(Buffer.from('失敗')), { text: '失敗', encoding: 'UTF-8' });
  assert.equal(decodeText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('失敗', 'utf16le')])).text, '失敗');
});

test('multi-line entries stay together and keep their line number', () => {
  const { entries } = parseLog('2030-01-02 01:00:00 [INFO] a\n2030-01-02 01:00:01 [WARN] b\n{\n 1\n}\n2030-01-02 01:00:02 [INFO] c\n');
  assert.deepEqual(entries.map(e => [e.line, e.level, e.text]), [[1, 'INFO', 'a'], [2, 'WARN', 'b { 1 }'], [6, 'INFO', 'c']]);
});

test('counts are exact and similar names are not mixed up', () => {
  const r = ask('DEMO_ALARM 出現幾次？');
  assert.equal(r.matched, 24);
  assert.match(r.digest, /含「DEMO_ALARM」：整份檔案 24 筆/);
  assert.match(r.digest, /HEART_BEAT 1440、DEMO_ALARM 24、DEMO_ALARM_COPY 12/);
});

test('questions about the end of the file see the end of the file', () => {
  const r = ask('18點之後有沒有異常？');
  assert.deepEqual(r.conditions, ['時間 18:00:00～23:59:59', '疑似異常']);
  assert.match(r.digest, /18:20:04 .*無法派送/);
  assert.doesNotMatch(r.digest, /L\d+ 0\d:/);
});

test('ways of writing a time', () => {
  const range = q => ask(q).conditions[0];
  assert.equal(range('下午2點到3點發生什麼事'), '時間 14:00:00～15:00:59');
  assert.equal(range('下午兩點半左右'), '時間 14:20:00～14:40:00');
  assert.equal(range('16：10～16：20 的紀錄'), '時間 16:10:00～16:20:59');
  assert.equal(range('14:35:03 那筆是什麼'), '時間 14:34:33～14:35:33');
  assert.equal(range('9點'), '時間 09:00:00～09:59:59');
  for (const q of ['請整理 3 點重點', '第3點是什麼意思', '說快一點', '列出5點建議']) assert.ok(!ask(q).conditions.some(c => c.startsWith('時間')), q);
});

test('"4 點" means 16:00 when the log only covers the afternoon', () => {
  const buffer = Buffer.from(Array.from({ length: 30 }, (_, i) => `${at(16 * 3600 + i * 60)} [INFO] tick ${i}`).join('\n'));
  assert.equal(buildDigest({ name: 'pm.log', buffer }, ['4點10分左右']).conditions[0], '時間 16:00:00～16:20:00');
});

test('naming a level filters by exactly that level', () => {
  const r = ask('有哪些 WARN？');
  assert.deepEqual(r.conditions, ['等級 WARN']);
  assert.equal(r.matched, 1);
  assert.match(r.digest, /L\d+ 14:35:03 WARN .*LOT778899/);
});

test('identical entries are merged into one line that still lists every time', () => {
  const r = ask('DEMO_ALARM 在 0點到6點 的紀錄');
  const rows = r.digest.split('\n').filter(line => /^L\d/.test(line));
  assert.equal(rows.length, 6); // few enough to list one by one
  const merged = ask('DEMO_ALARM 出現幾次？').digest.split('\n').filter(line => /^L\d/.test(line));
  assert.equal(merged.length, 1);
  assert.match(merged[0], /（共 24 筆：00:05:01、01:05:01、.*…最後 23:05:01）/);
});

test('the matching entries are broken down by type for the model and the reader', () => {
  const r = ask('有沒有異常？');
  assert.match(r.digest, /符合條件的 38 筆依類型細分：DEMO_ALARM 24 筆（00:05:01～23:05:01）、DEMO_ALARM_COPY 12 筆（.*）、CHECK 1 筆（14:35:03）、SEND 1 筆/);
  assert.match(r.footer, /程式統計：DEMO_ALARM 24、DEMO_ALARM_COPY 12、CHECK 1、SEND 1$/);
});

test('an absent term is reported as zero, not left out', () => {
  const r = ask('NOPE_123 有出現嗎？');
  assert.match(r.digest, /含「NOPE_123」：整份檔案 0 筆/);
});

test('Chinese terms are found inside a sentence', () => {
  assert.deepEqual(ask('為什麼會無法派送呢').conditions, ['關鍵字 無法派送']);
});

test('a follow-up keeps the topic and changes the time', () => {
  const r = ask('那 14 點呢？', '18點之後有沒有異常？');
  assert.deepEqual(r.conditions, ['時間 14:00:00～14:59:59', '疑似異常']);
  assert.match(r.footer, /沿用前一題/);
  assert.deepEqual(ask('DEMO_ALARM 出現幾次？', '18點之後有沒有異常？').conditions, ['關鍵字 DEMO_ALARM']);
});

test('the sample covers the whole range and stays within the budget', () => {
  const buffer = Buffer.from(Array.from({ length: 3000 }, (_, i) => `${at(i * 20)} [INFO] [T${String.fromCharCode(65 + i % 26)}] step ${'abcdefghij'[i % 10]}${'klmnopqrst'[Math.floor(i / 10) % 10]}${'uvwxyzabcd'[Math.floor(i / 100) % 10]}${'efg'[Math.floor(i / 1000)]} done`).join('\n'));
  const r = buildDigest({ name: 'busy.log', buffer }, ['看一下']);
  assert.ok(estimateTokens(r.digest) <= 4400, String(estimateTokens(r.digest)));
  const lines = [...r.digest.matchAll(/^L(\d+) /gm)].map(m => Number(m[1]));
  assert.ok(lines.length > 30 && lines.some(n => n < 600) && lines.some(n => n > 2400), lines.join());
  assert.match(r.digest, /因篇幅未列出/);
});

test('a small log is given in full, an empty or unstamped one does not crash', () => {
  const small = buildDigest({ name: 's.log', buffer: Buffer.from('2030-01-02 01:00:00 [INFO] a\n2030-01-02 01:00:01 [INFO] b\n') }, ['看一下']);
  assert.match(small.digest, /【全部紀錄】共 2 筆，全部列出/);
  assert.equal(buildDigest({ name: 'e.log', buffer: Buffer.alloc(0) }, ['有異常嗎']).total, 0);
  const plain = buildDigest({ name: 'p.log', buffer: Buffer.from('started\n\nfailed to open port\n') }, ['3點有錯誤嗎']);
  assert.equal(plain.matched, 1);
});

test('the prompt carries the question first and the footer says what was read', () => {
  const r = buildPrompt(file, ['有哪些 WARN？']);
  assert.ok(r.prompt.startsWith('有哪些 WARN？'));
  assert.match(r.footer, /已掃描整份 demo\.log \(2\)\.0：1,478 筆[\s\S]*符合 1 筆。模型實際讀到 1 筆/);
});

test('history is trimmed to recent turns and starts with the user', () => {
  const long = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: '內容'.repeat(60) + i }));
  const kept = trimHistory(long);
  assert.equal(kept[0].role, 'user');
  assert.ok(kept.length < 20 && kept.at(-1).content.endsWith('19'));
  assert.ok(estimateTokens(kept.map(m => m.content).join('')) <= 600);
});
