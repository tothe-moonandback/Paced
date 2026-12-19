// Ask: a study chat per course, answered by Claude with your plan as context.
// Two ways to reach Claude: through the Paced server (/api/chat, which can also
// attach uploaded course files), or straight from the phone with your own API
// key, for networks where the server can't be reached.
import { state, save } from './store.js';
import { API } from './api.js';
import * as U from './util.js';
import { $, I, openSheet, closeSheet, toast, field } from './ui.js';
import { ctx } from './ctx.js';
import { md } from './md.js';
import { buildRequest } from './chatreq.js';
import { findCourse, examFor, deadlinesFor, weekStart, minsBetween, target, parseTopics, ui as courseUi, loadMaterials } from './courses.js';

const { esc, DAY } = U;
const SENTINEL = '\u0000';
export const ui = { course: 'general', busy: false };

const thread = (code = ui.course) => (state.chats[code] ||= []);
const label = (code) => (code === 'general' ? 'General' : code);

/** What the app knows that helps an answer: date, exams, topics, deadlines, study time. */
export function contextFor(code, now = Date.now()) {
  const lines = [`Now: ${new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${U.fmtTime(now)} (Cairo).`];
  const ws = weekStart(now);
  const c = findCourse(code);
  if (c) {
    lines.push(`Course: ${c.code}, ${c.name}.`);
    const ex = examFor(c.code);
    lines.push(ex ? `Exam: ${U.fmtDate(ex.start)} at ${U.fmtTime(ex.start)}, in ${Math.ceil((ex.start - now) / DAY)} days.` : 'No exam date added.');
    lines.push(`Studied this week: ${Math.round(minsBetween(c.code, ws, ws + 7 * DAY))} of ${target(c)} minutes planned.`);
    if (c.topics.length) lines.push(`Topics and status:\n${c.topics.map((t) => `- ${t.title}: ${t.status}`).join('\n')}`);
    const dls = deadlinesFor(c.code);
    if (dls.length) lines.push(`Open deadlines:\n${dls.map((d) => `- ${d.title}, due ${U.fmtDue(d.due, now)}`).join('\n')}`);
    const files = courseUi.materials[c.code];
    if (files?.length) lines.push(`Attached material: ${files.map((f) => f.name).join(', ')}.`);
  } else {
    lines.push(`Courses: ${state.courses.map((x) => `${x.code} (${x.name})`).join(', ')}.`);
    const exams = state.exams.filter((x) => x.end > now).sort((a, b) => a.start - b.start);
    if (exams.length) lines.push(`Upcoming exams:\n${exams.map((x) => `- ${x.code} ${x.name || ''}: ${U.fmtDate(x.start)} ${U.fmtTime(x.start)}`).join('\n')}`);
    const dls = ctx.allDeadlines().filter((d) => d.kind === 'deadline' && !d.done && d.due > now).slice(0, 8);
    if (dls.length) lines.push(`Open deadlines:\n${dls.map((d) => `- ${d.title}${d.course ? ` (${d.course})` : ''}, due ${U.fmtDue(d.due, now)}`).join('\n')}`);
    lines.push(`Study time this week: ${state.courses.map((x) => `${x.code} ${Math.round(minsBetween(x.code, ws, ws + 7 * DAY))} min`).join(', ')}.`);
  }
  return lines.join('\n');
}

/** 'server' when the Paced server can answer, 'direct' with your own key on this phone, else null. */
export function mode() {
  if (ctx.config.chat && state.chatKey) return 'server';
  if (state.claudeKey) return 'direct';
  return null;
}

/** Streams an answer. onText gets the full text so far. */
export async function ask(code, messages, onText) {
  if (mode() === 'direct') return askDirect(code, messages, onText);
  const res = await fetch(API + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-paced-key': state.chatKey || '' },
    body: JSON.stringify({ course: code === 'general' ? '' : code, messages, context: contextFor(code) }),
  });
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || `Ask failed (HTTP ${res.status})`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let raw = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    raw += dec.decode(value, { stream: true });
    onText?.(raw.split(SENTINEL)[0]);
  }
  const [text, metaRaw] = raw.split(SENTINEL);
  let meta = {};
  try { meta = JSON.parse(metaRaw || '{}'); } catch {}
  if (meta.error) throw new Error(meta.error);
  return { text, meta };
}

/** Calls the Claude API from the phone itself with the key saved on this device. */
const MODEL = 'claude-opus-5-5';
async function askDirect(code, messages, onText) {
  const params = buildRequest({ messages, context: contextFor(code) }, [], { model: MODEL, fallback: true });
  if (!params) throw new Error('Nothing to answer.');
  const send = async (withFallback) => {
    const { betas, ...body } = params;
    if (!withFallback) delete body.fallbacks;
    return fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': state.claudeKey,
        'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true',
        ...(withFallback && betas ? { 'anthropic-beta': betas.join(',') } : {}),
      },
      body: JSON.stringify({ ...body, stream: true }),
    });
  };
  let res;
  try {
    res = await send(true);
    if (res.status === 400) {
      const j = await res.clone().json().catch(() => ({}));
      if (/fallback|beta/i.test(j.error?.message || '')) res = await send(false);
    }
  } catch {
    throw new Error("Couldn't reach Claude. Check your internet connection.");
  }
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => ({}));
    const m = j.error?.message || '';
    throw new Error(res.status === 401 ? "That Claude API key isn't valid. Paste it again in Settings, Ask."
      : /credit|balance|billing/i.test(m) ? 'Your Claude API account has no credit. Add some at console.anthropic.com, Billing.'
      : res.status === 429 ? 'Claude is rate limited right now. Try again in a minute.'
      : res.status === 529 || res.status >= 500 ? 'Claude is busy right now. Try again in a minute.'
      : m || `Claude returned an error (HTTP ${res.status}).`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', text = '', stop = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (!data) continue;
      let ev;
      try { ev = JSON.parse(data); } catch { continue; }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { text += ev.delta.text; onText?.(text); }
      else if (ev.type === 'message_delta' && ev.delta?.stop_reason) stop = ev.delta.stop_reason;
      else if (ev.type === 'error') throw new Error(ev.error?.message || 'Claude stopped with an error.');
    }
  }
  return { text, meta: { stop } };
}

/* ---------------------------------------------------------------- render */
const STARTERS = {
  general: ['What should I study today?', 'Make me a plan for the week before my first exam', 'How do I stop procrastinating tonight?'],
  course: ['Explain the hardest topic simply', 'Quiz me, one question at a time', 'Summarize the material in 10 points', 'Give me a practice problem with the solution hidden'],
};

const KEY_STEPS = `
  <ol class="steps">
    <li>Open <a href="https://console.anthropic.com" target="_blank" rel="noopener">console.anthropic.com</a> and sign up (it's separate from your Claude app account).</li>
    <li>Go to <b>Billing</b> and add credit. $5 lasts a long time for questions without files.</li>
    <li>Go to <b>API keys</b>, tap <b>Create key</b>, and copy it. It starts with <code>sk-ant-</code>.</li>
    <li>Come back here and tap <b>Paste my key</b>.</li>
  </ol>`;

function setupCard() {
  const own = `<div class="btn-row center"><button class="btn" data-action="claude-key">Paste my key</button></div>
    <p class="muted small">The key is saved on this phone only and is sent to nobody but Claude.</p>`;
  if (ctx.config.chat) return `
    <div class="empty">
      <p>Set up Ask on this phone</p>
      <p class="muted">Only your devices can use Ask, so nobody else spends your Claude credit. The first device gets a key; paste it on your other devices.</p>
      <div class="btn-row center"><button class="btn" data-action="chat-claim">Set up</button><button class="btn btn-ghost" data-action="chat-paste">I have a key</button></div>
    </div>`;
  if (ctx.config.reachable === false) return `
    <div class="empty left">
      <p>Ask with your own Claude key</p>
      <p class="muted">This network can't reach the Paced server, so Ask talks to Claude straight from your phone. You need a Claude API key once:</p>
      ${KEY_STEPS}${own}
    </div>`;
  return `
    <div class="empty left">
      <p>Ask needs a Claude API key</p>
      <p class="muted">Get one and paste it here; it stays on this phone.</p>
      ${KEY_STEPS}${own}
    </div>`;
}

export function renderAsk() {
  const chips = ['general', ...state.courses.map((c) => c.code)].map((code) => `
    <button class="chip ${ui.course === code ? 'is-on' : ''}" data-action="chat-course" data-code="${esc(code)}">${esc(label(code))}</button>`).join('');
  const ready = !!mode();
  if (mode() === 'server' && ui.course !== 'general' && courseUi.materials[ui.course] === undefined) loadMaterials(ui.course);
  const msgs = thread();
  const files = courseUi.materials[ui.course];
  const body = !ready ? setupCard() : msgs.length ? msgs.map((m, i) => `
    <div class="msg ${m.role} ${Date.now() - (m.at || 0) < 1500 ? 'is-new' : ''}" dir="auto" ${m.pending ? 'id="msg-live"' : ''}>${m.role === 'assistant' ? (m.text ? md(m.text) : '<span class="typing"><i></i><i></i><i></i></span>') : esc(m.text).replace(/\n/g, '<br>')}${m.error ? `<p class="error small">${esc(m.error)} <button class="link-btn" data-action="chat-retry" data-i="${i}">Try again</button></p>` : ''}</div>`).join('') : `
    <div class="starters">
      <p class="muted small">${ui.course === 'general' ? 'Ask about anything: your plan, a concept, how to start.' : `Ask about ${esc(findCourse(ui.course)?.name || ui.course)}.${mode() !== 'server' ? '' : files?.length ? ` Answers use your ${files.length} uploaded file${files.length > 1 ? 's' : ''}.` : ` Upload slides in the <a href="#course-${encodeURIComponent(ui.course)}">course page</a> to get answers from your material.`}`}</p>
      ${(ui.course === 'general' ? STARTERS.general : STARTERS.course).map((s) => `<button class="starter" data-action="chat-starter" data-q="${esc(s)}">${esc(s)}</button>`).join('')}
    </div>`;
  return `
    <header class="top">
      <div><h1>Ask</h1><p class="muted small">${ui.course === 'general' ? 'Study help, any course' : esc(findCourse(ui.course)?.name || '')}</p></div>
      ${msgs.length ? '<div class="top-actions"><button class="link-btn" data-action="chat-clear">Clear</button></div>' : ''}
    </header>
    <nav class="chips chip-scroll" aria-label="Course">${chips}</nav>
    <section class="chat" id="chat">${body}</section>
    ${ready ? `<form class="composer" data-form="chat">
      <textarea id="composer" name="q" rows="1" data-keep placeholder="Ask ${esc(label(ui.course))}..." dir="auto" enterkeyhint="send"></textarea>
      <button class="icon-btn send" type="submit" aria-label="Send" ${ui.busy ? 'disabled' : ''}>${I.send}</button>
    </form>` : ''}`;
}

export function afterRender() {
  const chat = $('#chat');
  if (chat && document.body.dataset.route === 'ask') window.scrollTo(0, document.body.scrollHeight);
}

/* --------------------------------------------------------------- sending */
async function send(q, code = ui.course) {
  q = q.trim();
  if (!q || ui.busy) return;
  const msgs = thread(code);
  msgs.push({ role: 'user', text: q, at: Date.now() });
  await answer(code);
}

async function answer(code) {
  const msgs = thread(code);
  const reply = { role: 'assistant', text: '', at: Date.now(), pending: true };
  msgs.push(reply);
  ui.busy = true;
  save();
  afterRender();
  const history = msgs.filter((m) => !m.pending && !m.error).map(({ role, text }) => ({ role, text }));
  try {
    const { text, meta } = await ask(code, history, (t) => {
      reply.text = t;
      const el = $('#msg-live');
      if (el) { el.innerHTML = md(t); window.scrollTo(0, document.body.scrollHeight); }
    });
    reply.text = text || (meta.stop === 'refusal' ? 'Claude declined to answer that one. Try asking it differently.' : '');
    if (meta.stop === 'max_tokens') reply.text += '\n\n(Cut off. Ask "continue" for the rest.)';
  } catch (e) {
    reply.error = e.message;
  }
  delete reply.pending;
  if (!reply.text && !reply.error) reply.error = 'No answer came back.';
  if (msgs.length > 120) msgs.splice(0, msgs.length - 120);
  ui.busy = false;
  save();
  afterRender();
}

export const actions = {
  'chat-course': ({ code }) => { ui.course = code; save(); },
  'ask-course': ({ course }) => { ui.course = course; location.hash = '#ask'; },
  'chat-starter': ({ q }) => send(q),
  'chat-clear': () => { if (confirm(`Clear the ${label(ui.course)} chat?`)) { state.chats[ui.course] = []; save(); } },
  'chat-retry': ({ i }) => {
    const msgs = thread();
    msgs.splice(Number(i), 1);
    if (msgs.at(-1)?.role === 'user') answer(ui.course);
    else save();
  },
  'chat-claim': async () => {
    try {
      const res = await fetch(API + '/api/owner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'claim' }) });
      const j = await res.json();
      if (!res.ok) { toast(j.error); return actions['chat-paste'](); }
      state.chatKey = j.key; save();
      toast('Ask is ready on this phone');
    } catch (e) { toast(e.message); }
  },
  'chat-paste': () => openSheet('Paste your Ask key', `
    <form data-form="chat-key">
      ${field('Key', '<input name="key" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="From Settings on your other device">')}
      <button class="btn" type="submit">Save</button>
    </form>`),
  'chat-show-key': () => openSheet('Your Ask key', `
    <p class="muted small">Paste this on your other devices (Ask, then I have a key). Anyone with it can use your Claude credit, so don't share it.</p>
    <input class="key-box" readonly value="${esc(state.chatKey || '')}" onclick="this.select()">
    <button class="btn" data-action="chat-copy-key">Copy</button>`),
  'chat-copy-key': async () => { try { await navigator.clipboard.writeText(state.chatKey); toast('Copied'); } catch { toast('Select the key and copy it'); } },
  'claude-key': () => openSheet('Your Claude API key', `
    <form data-form="claude-key">
      ${field('API key', '<input name="key" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-...">')}
      <p class="muted small">Saved on this phone only. Paced sends it to Claude and nowhere else, and leaves it out of backups.</p>
      <button class="btn" type="submit">Save</button>
    </form>`),
  'claude-key-forget': () => { if (confirm('Remove your Claude API key from this phone?')) { state.claudeKey = null; save(); } },
  'chat-forget-key': () => { if (confirm('Remove the Ask key from this device?')) { state.chatKey = null; save(); } },
  'topics-from-material': async ({ code }) => {
    toast('Reading your material. This can take a minute.');
    try {
      const { text } = await ask(code, [{ role: 'user', text: 'List the topics covered in the attached course material, in teaching order, as a plain bulleted list with one short topic name per line (under 8 words each). No intro, no sub-points, nothing else.' }]);
      const c = findCourse(code);
      const have = new Set(c.topics.map((t) => t.title.toLowerCase()));
      const add = parseTopics(text).filter((t) => !have.has(t.toLowerCase())).slice(0, 60);
      c.topics.push(...add.map((title) => ({ id: U.newId(), title, status: 'todo' })));
      save();
      toast(add.length ? `${add.length} topics added` : 'No new topics found');
    } catch (e) { toast(e.message); }
  },
};

export const forms = {
  'claude-key': (f) => {
    const key = f.get('key').trim();
    if (!/^sk-ant-[\w-]{20,}$/.test(key)) return toast("That doesn't look like a Claude API key. It starts with sk-ant-");
    state.claudeKey = key; closeSheet(); save(); toast('Ask is ready');
  },
  chat: (f, form) => {
    const q = f.get('q');
    if (form) form.reset();
    send(q);
  },
  'chat-key': async (f) => {
    const key = f.get('key').trim();
    const res = await fetch(API + '/api/owner', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-paced-key': key }, body: JSON.stringify({ action: 'check' }) });
    const j = await res.json().catch(() => ({}));
    if (!j.ok) return toast("That key doesn't match. Copy it again from your other device.");
    state.chatKey = key; closeSheet(); save(); toast('Ask is ready on this device');
  },
};

/** Enter sends, Shift+Enter makes a new line; the box grows with the text. */
export function initChat() {
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'composer' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(hover: hover)').matches) {
      e.preventDefault();
      e.target.form.requestSubmit();
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'composer') return;
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px';
  });
}
