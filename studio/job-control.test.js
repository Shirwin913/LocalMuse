const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { randomUUID, createHash } = require('node:crypto');

// A stand-in for the generation engine and the model bridge, so nothing real is started.
const calls = []; let releaseBridge = null, cancelResult = 'cancelled';
const fake = http.createServer((req, res) => {
  let body = ''; req.on('data', d => body += d).on('end', async () => {
    calls.push({ url: req.url, body });
    if (req.url === '/api/ps' && releaseBridge) await releaseBridge.promise;
    const answers = { '/api/ps': { models: [] }, '/api/generate': {}, '/api/chat': { message: { content: 'a paper boat' } }, '/prompt': { prompt_id: randomUUID() }, '/cancel': { result: cancelResult }, '/queue': { queue_running: [], queue_pending: [] }, '/progress': {} };
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(answers[req.url] || {}));
  });
});
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

let base, db, site, dir, output, history;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localmuse-jobs-')); output = path.join(dir, 'generated/output');
  for (const name of ['output', 'jobs', 'input']) fs.mkdirSync(path.join(dir, 'generated', name), { recursive: true });
  const engine = 'http://127.0.0.1:' + await listen(fake);
  Object.assign(process.env, { COMFY_URL: engine, OLLAMA_URL: engine, GENERATION_BACKEND: 'native', CHAT_DATA_DIR: path.join(dir, 'data'), COMFY_RETENTION_OUTPUT_ROOT: output });
  const express = require('express'), app = express(); app.use(express.json());
  history = require('./storage')(app); db = history.db;
  require('./comfy-integration')(app, require('multer')({ storage: require('multer').memoryStorage() }), history);
  site = http.createServer(app); base = 'http://127.0.0.1:' + await listen(site);
});
test.after(() => { site.close(); fake.close(); site.closeAllConnections(); fake.closeAllConnections(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function call(method, url, body) {
  const form = body instanceof FormData;
  const response = await fetch(base + url, { method, headers: { Origin: base, ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body && JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
const conversation = async () => (await call('POST', '/api/conversations')).data.id;
// A work exactly as a finished generation leaves it: two messages, a recipe and files on disk.
function addWork(conv, prompt, { status = 'done', error = '', settings } = {}) {
  const id = randomUUID(), promptId = randomUUID(), done = status === 'done';
  const message = (role, content, blob) => Number(db.prepare('INSERT INTO messages(conversation,role,content,context,filename,mime,attachment) VALUES(?,?,?,?,?,?,?)').run(conv, role, content, '{}', blob ? 'x.png' : null, blob ? 'image/png' : null, blob || null).lastInsertRowid);
  const source = message('user', '文字生成圖片：' + prompt), result = done ? message('assistant', '圖片已生成完成。', Buffer.from('png')) : null;
  db.prepare('INSERT INTO video_jobs(id,conversation,prompt_id,status,error,created,mode,message_id,source_message_id) VALUES(?,?,?,?,?,?,?,?,?)').run(id, conv, promptId, status, error, Date.now(), 'text-image', result, source);
  db.prepare('INSERT INTO generation_recipes VALUES(?,?,?,?)').run(id, settings ?? JSON.stringify({ mode: 'text-image', prompt }), '{}', '[]');
  return { id, promptId, source, result };
}
const status = id => db.prepare('SELECT status,error FROM video_jobs WHERE id=?').get(id);

test('the assistant names buttons that exist, and only when they are relevant', async () => {
  const conv = await conversation(), advice = history.systemPrompt(conv), plain = history.systemPrompt(conv, { creation: false });
  assert.match(advice, /「創作」/); assert.doesNotMatch(advice, /輸入框上方/);
  assert.doesNotMatch(plain, /創作|生成/); assert.match(plain, /繁體中文/);
  const { describeGenerationError } = require('./public/error-text');
  for (const raw of ['CUDA out of memory', 'os error 1455', 'FileNotFoundError: x']) { const { hint } = describeGenerationError(raw); assert.match(hint, /設定 › 模型與系統/); assert.doesNotMatch(hint, /更多/); }
});

test('search covers every work, not only the first page', async () => {
  const conv = await conversation();
  addWork(conv, 'Orange CAT by the window');
  for (let i = 0; i < 25; i++) addWork(conv, '山景 ' + i);
  addWork(conv, '', { settings: '{broken' }); // An unreadable recipe must not break the search.
  const all = (await call('GET', '/api/studio?view=tasks&conversation=' + conv)).data;
  assert.equal(all.total, 27); assert.equal(all.items.length, 20);
  assert.ok(!all.items.some(i => /CAT/.test(i.prompt)), 'the cat is not on the first page');
  const found = (await call('GET', '/api/studio?view=tasks&q=cat&conversation=' + conv)).data;
  assert.equal(found.total, 1); assert.equal(found.items[0].prompt, 'Orange CAT by the window');
  assert.equal((await call('GET', '/api/studio?view=tasks&q=' + encodeURIComponent('100%_') + '&conversation=' + conv)).data.total, 0);
  assert.equal((await call('GET', '/api/studio?view=library&conversation=' + await conversation())).data.total, 0);
});

test('deleting a work removes its messages and files but nothing else', async () => {
  const conv = await conversation(), gone = addWork(conv, '要刪的'), kept = addWork(conv, '要留的');
  const file = name => path.join(output, name), jobs = name => path.join(dir, 'generated/jobs', name), reference = path.join(dir, 'generated/input', 'ref.png');
  const digest = createHash('sha256').update('png').digest('hex');
  for (const work of [gone, kept]) {
    fs.writeFileSync(file(work.promptId + '.png'), 'png');
    db.prepare('INSERT INTO generation_output_files VALUES(?,?,?)').run(work.id, fs.realpathSync(file(work.promptId + '.png')), digest);
    fs.writeFileSync(jobs(work.promptId + '.log'), 'log');
  }
  fs.writeFileSync(file(gone.promptId + '.source.mp4'), 'original'); fs.writeFileSync(reference, 'ref');
  fs.writeFileSync(jobs(gone.promptId + '.json'), JSON.stringify({ image: 'ref.png' }));

  assert.equal((await call('DELETE', '/api/video-jobs/' + gone.id)).status, 200);
  assert.equal(status(gone.id), undefined);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM messages WHERE id IN (?,?)').get(gone.source, gone.result).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM generation_recipes WHERE job_id=?').get(gone.id).n, 0);
  assert.deepEqual(fs.readdirSync(output), [kept.promptId + '.png']); assert.ok(!fs.existsSync(reference));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'generated/jobs')), [kept.promptId + '.log']);
  assert.equal(status(kept.id).status, 'done'); assert.equal(db.prepare('SELECT COUNT(*) n FROM messages WHERE id IN (?,?)').get(kept.source, kept.result).n, 2);
  assert.equal((await call('DELETE', '/api/video-jobs/' + gone.id)).status, 404);
});

test('a running work can be stopped and only then deleted', async () => {
  const work = addWork(await conversation(), '生成中', { status: 'running' }), url = '/api/video-jobs/' + work.id;
  assert.equal((await call('DELETE', url)).status, 409);
  assert.equal((await call('POST', url + '/cancel')).status, 200);
  assert.deepEqual({ ...status(work.id) }, { status: 'error', error: '已停止生成' });
  assert.equal(JSON.parse(calls.findLast(c => c.url === '/cancel').body).id, work.promptId);
  assert.equal((await call('POST', url + '/cancel')).status, 409);
  assert.equal((await call('DELETE', url)).status, 200);
  assert.equal((await call('POST', '/api/video-jobs/unknown/cancel')).status, 404);
});

test('a work that finished just before the stop request is kept', async () => {
  const work = addWork(await conversation(), '剛好完成', { status: 'running' }); cancelResult = 'done';
  try { assert.equal((await call('POST', '/api/video-jobs/' + work.id + '/cancel')).status, 409); } finally { cancelResult = 'cancelled'; }
  assert.equal(status(work.id).status, 'running');
  db.prepare('DELETE FROM video_jobs WHERE id=?').run(work.id);
});

test('stopping while the job is still being prepared never reaches the engine', async () => {
  let open; releaseBridge = { promise: new Promise(resolve => open = resolve) };
  const conv = await conversation(), form = new FormData();
  for (const [key, value] of Object.entries({ conversationId: conv, text: 'a paper boat', mode: 'text-image', imageModel: 'sdxl-turbo', megapixels: '1', seconds: '1' })) form.append(key, value);
  const before = calls.filter(c => c.url === '/prompt').length, submitted = call('POST', '/api/video-jobs', form);
  let job; for (let i = 0; i < 100 && !(job && calls.at(-1)?.url === '/api/ps'); i++) { await new Promise(r => setTimeout(r, 20)); job = db.prepare('SELECT id,status FROM video_jobs WHERE conversation=?').get(conv); }
  assert.equal(job.status, 'submitting');
  assert.equal((await call('POST', '/api/video-jobs/' + job.id + '/cancel')).status, 200);
  open(); releaseBridge = null;
  const answer = await submitted;
  assert.equal(answer.status, 500); assert.equal(answer.data.error, '已停止生成');
  assert.equal(status(job.id).error, '已停止生成');
  assert.equal(calls.filter(c => c.url === '/prompt').length, before);
});
