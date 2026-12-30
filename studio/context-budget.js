// Keeps a chat request inside the model's context window. llama.cpp rejects an oversized
// prompt outright, so without this a long conversation or document fails on every message.
const { estimateTokens } = require('./log-reader');

const CONTEXT_TOKENS = 8192;
const REPLY_TOKENS = 1500; // Always left free for the answer.
const PROMPT_TOKENS = CONTEXT_TOKENS - REPLY_TOKENS;
const PER_MESSAGE = 8; // Chat template markers around each message.
const OMITTED = '\n…（後面的內容因長度限制省略）';

function clipToTokens(text, budget) {
  if (budget <= 0) return '';
  // Even the cheapest character costs about 0.3 token, so nothing past this point can fit.
  const head = text.slice(0, Math.ceil(budget * 4));
  if (head.length === text.length && estimateTokens(text) <= budget) return text;
  let low = 0, high = head.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (estimateTokens(head.slice(0, middle)) <= budget) low = middle; else high = middle - 1;
  }
  // Never cut a surrogate pair (emoji, rare characters) in half.
  if (low > 0 && low < text.length && /[\ud800-\udbff]/.test(text[low - 1])) low--;
  return text.slice(0, low);
}

const cost = text => estimateTokens(text) + PER_MESSAGE;

// Newest messages first; the first one that does not fit is shortened, older ones are dropped.
function fitHistory(history, budget) {
  const kept = []; let left = budget;
  for (const message of [...history].reverse()) {
    const content = String(message.content || ''), need = cost(content);
    if (need <= left) { kept.unshift({ ...message, content }); left -= need; continue; }
    const room = left - PER_MESSAGE - estimateTokens(OMITTED);
    if (room >= 200) kept.unshift({ ...message, content: clipToTokens(content, room) + OMITTED });
    break;
  }
  while (kept.length && kept[0].role !== 'user') kept.shift();
  return kept;
}

// last = { before, text, after }: only `text` may be shortened, so the question and the
// instructions around a document always survive.
function fitMessages({ system, history, last }, budget = PROMPT_TOKENS) {
  const { before = '', text = '', after = '' } = last;
  const room = budget - cost(system) - estimateTokens(before) - estimateTokens(after) - PER_MESSAGE;
  const historyNeed = history.reduce((sum, m) => sum + cost(String(m.content || '')), 0);
  // The new message comes first, but a long document still leaves a quarter for earlier turns.
  const read = clipToTokens(text, Math.max(Math.floor(room * .75), room - historyNeed));
  const kept = fitHistory(history, room - estimateTokens(read));
  return {
    messages: [{ role: 'system', content: system }, ...kept, { role: 'user', content: before + read + after }],
    readChars: read.length, totalChars: text.length, clipped: read.length < text.length
  };
}

// Estimates differ per model. llama.cpp reports the real size when it rejects a prompt.
function overflowTokens(data) {
  const text = typeof data === 'string' ? data : JSON.stringify(data || '');
  if (!/exceed_context_size|exceeds the available context size/.test(text)) return 0;
  return Number((text.match(/n_prompt_tokens\D{1,8}(\d+)/) || text.match(/request \((\d+) tokens\)/) || [])[1]) || CONTEXT_TOKENS * 2;
}
function smallerBudget(budget, actualTokens) {
  return Math.floor(budget * Math.min(.8, PROMPT_TOKENS / actualTokens * .95));
}

module.exports = { CONTEXT_TOKENS, PROMPT_TOKENS, clipToTokens, fitHistory, fitMessages, overflowTokens, smallerBudget };
