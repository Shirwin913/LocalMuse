const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { spawn } = require('node:child_process');

// A stand-in for the model bridge: it writes `pieces`, waiting `pause` ms between them.
let plan, asked = [], cut = 0;
const bridge = http.createServer((req, res) => {
  let body = ''; req.on('data', d => body += d).on('end', async () => {
    if (req.url !== '/api/chat') return res.end('{"models":[]}');
    asked.push(JSON.parse(body));
    if (plan.refuse) { res.statusCode = 502; return res.end(JSON.stringify({ error: plan.refuse })); }
    res.on('close', () => { if (!res.writableEnded) cut++; });
    for (const content of plan.pieces) {
      await new Promise(resolve => setTimeout(resolve, plan.pause || 0));
      if (res.destroyed) return;
      res.write(JSON.stringify({ message: { content }, done: false }) + '\n');
    }
    res.end(JSON.stringify(plan.crash ? { error: '模型壞了', done: true } : { done: true, done_reason: plan.reason || 'stop' }) + '\n');
  });
});
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

let base, child, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localmuse-chat-'));
  const url = 'http://127.0.0.1:' + await listen(bridge);
  const spare = http.createServer(), port = await listen(spare); await new Promise(resolve => spare.close(resolve));
  base = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, [path.join(__dirname, 'server.js')], { cwd: __dirname, stdio: 'ignore', env: { ...process.env, PORT: String(port), OLLAMA_URL: url, COMFY_URL: url, CHAT_DATA_DIR: dir, OLLAMA_MODEL: 'test', COMFY_OUTPUT_DIR: path.join(dir, 'out'), COMFY_RETENTION_OUTPUT_ROOT: path.join(dir, 'out') } });
  for (let i = 0; ; i++) { try { await fetch(base + '/api/conversations'); break; } catch (error) { if (i > 100) throw error; await new Promise(resolve => setTimeout(resolve, 100)); } }
});
test.after(async () => { const closed = new Promise(resolve => child.once('exit', resolve)); child.kill(); await closed; bridge.close(); bridge.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (url, body) => fetch(base + url, { method: 'POST', headers: { Origin: base }, body });
const conversation = async () => (await (await post('/api/conversations')).json()).id;
const saved = async id => (await (await fetch(base + '/api/conversations/' + id)).json()).messages.map(m => m.content);
function ask(id, text, { stream = true, signal } = {}) {
  const form = new FormData(); form.append('conversationId', id); form.append('model', 'test'); form.append('text', text); if (stream) form.append('stream', '1');
  return fetch(base + '/api/chat', { method: 'POST', headers: { Origin: base }, body: form, signal });
}
async function events(response, onEvent = () => {}) {
  const list = []; let rest = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split('\n'); rest = lines.pop();
    for (const line of lines) { list.push(JSON.parse(line)); await onEvent(list.at(-1)); }
  }
  return list;
}

test('the reply arrives while it is written, and is saved once', async () => {
  plan = { pieces: ['**早', '安**', '！'], pause: 5 }; const id = await conversation();
  const response = await ask(id, '早'); assert.match(response.headers.get('content-type'), /ndjson/);
  const list = await events(response);
  assert.equal(list.filter(e => e.text).map(e => e.text).join(''), '**早安**！');
  assert.deepEqual(list.at(-1), { done: true, reply: '**早安**！' });
  assert.deepEqual(await saved(id), ['早', '**早安**！']);
  assert.deepEqual(await (await ask(id, '再一次', { stream: false })).json(), { reply: '**早安**！' });
});

test('stopping keeps what was written and frees the model', async () => {
  plan = { pieces: Array(300).fill('字'), pause: 10 }; const id = await conversation(), before = cut;
  let written = 0;
  const list = await events(await ask(id, '寫長一點'), async event => { if (event.text && ++written === 3) assert.deepEqual(await (await post('/api/conversations/' + id + '/stop')).json(), { stopping: true }); });
  assert.equal(list.at(-1).stopped, true); assert.match(list.at(-1).reply, /^字{3,60}\n\n【已停止回覆】$/);
  assert.equal(cut, before + 1);
  assert.deepEqual(await saved(id), ['寫長一點', list.at(-1).reply]);
  // The model is reminded of its own words, not of the note.
  plan = { pieces: ['好'] }; await events(await ask(id, '繼續'));
  assert.doesNotMatch(JSON.stringify(asked.at(-1).messages), /已停止回覆/); assert.match(asked.at(-1).messages.at(-2).content, /^字+$/);
});

test('stopping before the first word saves nothing', async () => {
  plan = { pieces: ['太慢'], pause: 3000 }; const id = await conversation(), pending = ask(id, '問題');
  while (!(await (await post('/api/conversations/' + id + '/stop')).json()).stopping) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(await events(await pending), [{ done: true, reply: '', stopped: true }]);
  assert.deepEqual(await saved(id), []);
  assert.deepEqual(await (await post('/api/conversations/' + id + '/stop')).json(), { stopping: false });
  plan = { pieces: ['好了'] }; assert.equal((await events(await ask(id, '問題'))).at(-1).reply, '好了');
});

test('closing the page does not lose the reply', async () => {
  plan = { pieces: Array(20).fill('字'), pause: 10 }; const id = await conversation(), page = new AbortController();
  const response = await ask(id, '問題', { signal: page.signal }); await response.body.getReader().read(); page.abort();
  for (let i = 0; i < 100 && !(await saved(id)).length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(await saved(id), ['問題', '字'.repeat(20)]);
});

test('failures are readable and save nothing', async () => {
  const id = await conversation();
  plan = { refuse: '正在生成作品' }; let response = await ask(id, '嗨'); assert.equal(response.status, 500); assert.equal((await response.json()).detail, '正在生成作品');
  plan = { pieces: ['一半'], crash: true }; assert.equal((await events(await ask(id, '嗨'))).at(-1).detail, '模型壞了');
  assert.deepEqual(await saved(id), []);
  // Too long for the model: shortened and asked again before anything is shown.
  asked = []; plan = { refuse: 'exceed_context_size n_prompt_tokens: 9030' }; response = await ask(id, '長'.repeat(9000));
  assert.match((await response.json()).detail, /內容太長/); assert.equal(asked.length, 3); assert.ok(asked[2].messages[1].content.length < asked[0].messages[1].content.length);
});
