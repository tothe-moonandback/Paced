// Per-course study tracker: hours this week against a target, topics, a study log,
// course material for Ask, and an Excel export with one sheet per course.
import { state, save } from './store.js';
import { API } from './api.js';
import * as U from './util.js';
import { I, openSheet, closeSheet, toast, field, group, timePicker, readTime, minsOf, dateInput, readDate } from './ui.js';
import { ctx } from './ctx.js';
import { buildXlsx } from './xlsx.js';

const { esc, DAY, MIN } = U;

export const STATUS = [
  { v: 'todo', label: 'Not started' },
  { v: 'doing', label: 'Studying' },
  { v: 'review', label: 'Needs review' },
  { v: 'done', label: 'Got it' },
];
const statusLabel = (v) => STATUS.find((s) => s.v === v)?.label || 'Not started';

/** Weeks start on Saturday, like the MSA timetable. */
export function weekStart(ms = Date.now()) {
  const d = U.startOfDay(ms);
  return U.addDays(d, -((d.getDay() + 1) % 7)).getTime();
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/x$/, '');
export const findCourse = (code) => state.courses.find((c) => c.code === code);
export const courseOf = (text) => {
  const t = norm(text);
  return state.courses.find((c) => t.includes(norm(c.code)))?.code || null;
};

export const target = (c) => c.targetMin ?? state.settings.weeklyTargetMin;
export const logFor = (code) => state.studyLog.filter((l) => l.course === code);
export const minsBetween = (code, from, to) => logFor(code).filter((l) => l.start >= from && l.start < to).reduce((s, l) => s + l.min, 0);
export const examFor = (code) => state.exams.filter((x) => norm(x.code) === norm(code) && x.end > Date.now()).sort((a, b) => a.start - b.start)[0];
export const deadlinesFor = (code) => ctx.allDeadlines().filter((d) => d.kind === 'deadline' && !d.done && d.due > Date.now() && courseOf(`${d.course} ${d.title}`) === code);

export function addLog(entry) {
  if (!entry.course || !(entry.min >= 1)) return;
  state.studyLog.push({ id: U.newId(), topicId: null, note: '', source: 'manual', ...entry, min: Math.round(entry.min) });
  const t = topicById(entry.course, entry.topicId);
  if (t && t.status === 'todo') t.status = 'doing';
}
const topicById = (code, id) => (id ? findCourse(code)?.topics.find((t) => t.id === id) : null);
const topicMins = (code, id) => logFor(code).filter((l) => l.topicId === id).reduce((s, l) => s + l.min, 0);
const hrs = (min) => (min ? (min / 60).toFixed(min % 60 ? 1 : 0).replace(/\.0$/, '') + 'h' : '0h');

/* ------------------------------------------------------------ rendering */
export function studyTabs(active) {
  const t = (r, label) => `<a role="tab" href="#${r}" aria-selected="${active === r}">${label}</a>`;
  return `<nav class="segmented" role="tablist">${t('study', 'Courses')}${t('deadlines', 'Deadlines')}${t('week', 'Week')}</nav>`;
}

export function renderStudy() {
  const now = Date.now();
  const ws = weekStart(now);
  const totalWeek = state.courses.reduce((s, c) => s + minsBetween(c.code, ws, ws + 7 * DAY), 0);
  const totalTarget = state.courses.reduce((s, c) => s + target(c), 0);
  const rows = state.courses.map((c) => {
    const week = minsBetween(c.code, ws, ws + 7 * DAY);
    const pct = Math.min(100, Math.round((week / Math.max(target(c), 1)) * 100));
    const ex = examFor(c.code);
    const done = c.topics.filter((t) => t.status === 'done').length;
    const next = deadlinesFor(c.code)[0];
    return `
      <a class="course-row" href="#course-${encodeURIComponent(c.code)}">
        <div class="cr-head"><b>${esc(c.code)}</b><span>${esc(c.name)}</span></div>
        <div class="cr-bar"><div class="bar"><i style="width:${pct}%"></i></div><span>${hrs(week)} of ${hrs(target(c))}</span></div>
        <div class="cr-meta">
          ${ex ? `<span class="tag tag-exam">Exam in ${U.span(ex.start - now).split(' ')[0]}</span>` : ''}
          ${next ? `<span>Due ${U.fmtDue(next.due, now)}</span>` : ''}
          ${c.topics.length ? `<span>${done} of ${c.topics.length} topics</span>` : '<span class="muted">No topics yet</span>'}
        </div>
      </a>`;
  }).join('');
  return `
    <header class="top">
      <div><h1>Study</h1><p class="muted small">This week: ${hrs(totalWeek)} of ${hrs(totalTarget)}</p></div>
      <div class="top-actions">
        <button class="icon-btn" data-action="export-xlsx" aria-label="Download Excel sheet">${I.download}</button>
        <button class="icon-btn" data-action="focus-pick" aria-label="Start a focus session">${I.timer}</button>
      </div>
    </header>
    ${studyTabs('study')}
    <section class="courses">${rows || '<div class="empty"><p>No courses.</p></div>'}</section>
    <div class="btn-row center"><button class="link-btn" data-action="course-new">Add a course</button><button class="link-btn" data-action="log-time">Log study time</button></div>`;
}

function weekBars(code) {
  const ws = weekStart();
  const days = Array.from({ length: 7 }, (_, i) => ws + i * DAY);
  const mins = days.map((d) => minsBetween(code, d, d + DAY));
  const max = Math.max(60, ...mins);
  const today = U.startOfDay(Date.now()).getTime();
  return `<div class="wbars">${days.map((d, i) => `
    <div class="wbar ${d === today ? 'is-today' : ''}"><b>${mins[i] ? hrs(mins[i]) : ''}</b><i style="height:${Math.round((mins[i] / max) * 100)}%"></i><span>${new Date(d).toLocaleDateString('en-GB', { weekday: 'narrow' })}</span></div>`).join('')}</div>`;
}

export function renderCourse(code) {
  const c = findCourse(code);
  if (!c) return `<header class="top"><div><h1>Course not found</h1></div></header><p><a href="#study">Back to courses</a></p>`;
  const now = Date.now();
  const ws = weekStart(now);
  const week = minsBetween(c.code, ws, ws + 7 * DAY);
  const total = logFor(c.code).reduce((s, l) => s + l.min, 0);
  const ex = examFor(c.code);
  const dls = deadlinesFor(c.code);
  const done = c.topics.filter((t) => t.status === 'done').length;
  const log = logFor(c.code).sort((a, b) => b.start - a.start);
  const mats = ui.materials[c.code];

  return `
    <header class="top">
      <div><a class="back" href="#study">Courses</a><h1 class="course-title">${esc(c.code)}</h1><p class="muted">${esc(c.name)}</p></div>
      <div class="top-actions"><button class="icon-btn" data-action="course-edit" data-code="${esc(c.code)}" aria-label="Course settings">${I.settings}</button></div>
    </header>

    <section class="stats">
      <div><b>${hrs(week)}</b><span>this week of ${hrs(target(c))}</span></div>
      <div><b>${hrs(total)}</b><span>total</span></div>
      <div><b>${c.topics.length ? `${done}/${c.topics.length}` : '0'}</b><span>topics done</span></div>
    </section>
    ${ex ? `<div class="alert is-exam">Exam ${U.fmtDue(ex.start, now)}${ex.room ? `, ${esc(ex.room)}` : ''}. ${U.span(ex.start - now)} left.</div>` : ''}
    ${dls.map((d) => `<div class="alert" data-action="open-deadline" data-uid="${esc(d.uid)}"><b>${esc(d.title)}</b> due ${U.fmtDue(d.due, now)}</div>`).join('')}

    ${weekBars(c.code)}
    <div class="btn-row">
      <button class="btn" data-action="focus-start" data-course="${esc(c.code)}">${I.play}Focus</button>
      <button class="btn btn-ghost" data-action="log-time" data-course="${esc(c.code)}">Log time</button>
      <a class="btn btn-ghost" href="#ask" data-action="ask-course" data-course="${esc(c.code)}">${I.ask}Ask</a>
    </div>

    <section class="block-section">
      <h3 class="section-title">Topics<span>${c.topics.length}</span></h3>
      ${c.topics.length ? `<table class="sheet-table">
        <thead><tr><th>Topic</th><th>Status</th><th>Time</th></tr></thead>
        <tbody>${c.topics.map((t) => `
          <tr>
            <td><button class="cell-btn" data-action="topic-edit" data-code="${esc(c.code)}" data-id="${t.id}">${esc(t.title)}</button></td>
            <td><button class="status s-${t.status}" data-action="topic-cycle" data-code="${esc(c.code)}" data-id="${t.id}">${statusLabel(t.status)}</button></td>
            <td class="num">${hrs(topicMins(c.code, t.id))}</td>
          </tr>`).join('')}</tbody></table>` : '<p class="muted small">Add the chapters or lectures for this course. Paste a list from the course outline, one per line.</p>'}
      <div class="btn-row"><button class="link-btn" data-action="topics-add" data-code="${esc(c.code)}">Add topics</button>${ctx.config.chat && mats?.length ? `<button class="link-btn" data-action="topics-from-material" data-code="${esc(c.code)}">Get topics from material</button>` : ''}</div>
    </section>

    <section class="block-section">
      <h3 class="section-title">Study log<span>${log.length}</span></h3>
      ${log.length ? `<table class="sheet-table">
        <thead><tr><th>When</th><th>Time</th><th>Topic</th></tr></thead>
        <tbody>${log.slice(0, 40).map((l) => `
          <tr>
            <td><button class="cell-btn" data-action="log-edit" data-id="${l.id}">${U.fmtDate(l.start)}<small>${U.fmtTime(l.start)}</small></button></td>
            <td class="num">${U.fmtDuration(l.min)}</td>
            <td>${esc(topicById(c.code, l.topicId)?.title || l.note || (l.source === 'focus' ? 'Focus session' : ''))}</td>
          </tr>`).join('')}</tbody></table>${log.length > 40 ? `<p class="muted small">Showing the latest 40. The Excel download has all ${log.length}.</p>` : ''}` : '<p class="muted small">Every focus session and study block you finish lands here.</p>'}
    </section>

    ${materialSection(c)}`;
}

/* ------------------------------------------------------- course material */
export const ui = { materials: {}, uploading: false };

function materialSection(c) {
  if (!ctx.config.chat) return '';
  const list = ui.materials[c.code];
  if (!state.chatKey) return `
    <section class="block-section"><h3 class="section-title">Material for Ask</h3>
      <p class="muted small">Upload slides, notes or past papers and Ask answers from them. Set up Ask on this device first.</p>
      <a class="btn btn-ghost" href="#ask">Set up Ask</a></section>`;
  if (!list) { loadMaterials(c.code); }
  const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  return `
    <section class="block-section">
      <h3 class="section-title">Material for Ask<span>${list ? list.length : ''}</span></h3>
      ${!list ? '<p class="muted small">Loading</p>' : list.length ? list.map((m) => `
        <div class="setting-row"><div><b>${esc(m.name)}</b><span class="muted small">${kb(m.size)}, added ${U.fmtDate(m.at)}</span></div>
        <button class="icon-btn subtle" data-action="material-del" data-code="${esc(c.code)}" data-id="${esc(m.id)}" aria-label="Remove file">${I.trash}</button></div>`).join('')
        : '<p class="muted small">PDF slides, text notes or photos of the board, up to 5.5 MB each. Files stay private to your Netlify site and your Claude account.</p>'}
      <label class="btn btn-ghost ${ui.uploading ? 'is-busy' : ''}">${I.upload}${ui.uploading ? 'Uploading' : 'Upload files'}
        <input type="file" data-upload="${esc(c.code)}" accept="application/pdf,text/plain,.md,.txt,image/jpeg,image/png,image/webp" multiple hidden></label>
      <p class="muted small">Each question sends the course files to Claude. Big PDFs cost more per question; keep the ones you need.</p>
    </section>`;
}

const authed = (init = {}) => ({ ...init, headers: { ...(init.headers || {}), 'x-paced-key': state.chatKey || '' } });

export async function loadMaterials(code) {
  ui.materials[code] = ui.materials[code] || null;
  try {
    const res = await fetch(API + `/api/materials?course=${encodeURIComponent(code)}`, authed());
    const j = await res.json();
    ui.materials[code] = res.ok ? j.items : [];
    if (!res.ok) toast(j.error);
  } catch { ui.materials[code] = []; }
  save();
}

export async function uploadMaterials(code, files) {
  ui.uploading = true; save();
  let added = 0;
  for (const f of files) {
    try {
      const res = await fetch(API + '/api/materials', authed({ method: 'POST', body: f, headers: { 'Content-Type': f.type || 'application/octet-stream', 'x-course': code, 'x-filename': encodeURIComponent(f.name) } }));
      const j = await res.json().catch(() => ({ error: `Upload failed (HTTP ${res.status})` }));
      if (!res.ok) { toast(`${f.name}: ${j.error}`); continue; }
      (ui.materials[code] ||= []).push(j.item);
      added++;
    } catch (e) { toast(`${f.name}: ${e.message}`); }
  }
  ui.uploading = false; save();
  if (added) toast(`${added} file${added > 1 ? 's' : ''} added`);
}

/* ----------------------------------------------------------------- forms */
function courseOptions(selected) {
  return state.courses.map((c) => `<option value="${esc(c.code)}" ${c.code === selected ? 'selected' : ''}>${esc(c.code)}, ${esc(c.name)}</option>`).join('');
}
function topicOptions(code, selected) {
  const c = findCourse(code);
  return `<option value="">No topic</option>${(c?.topics || []).map((t) => `<option value="${t.id}" ${t.id === selected ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}`;
}

export function logForm(l = {}) {
  const now = Date.now();
  const editing = !!l.id;
  const course = l.course || state.courses[0]?.code;
  const start = l.start || now - (l.min || 60) * MIN;
  openSheet(editing ? 'Edit study time' : 'Log study time', `
    <form data-form="log">
      <input type="hidden" name="id" value="${l.id || ''}">
      ${field('Course', `<select name="course" data-topics-for="log-topic">${courseOptions(course)}</select>`)}
      ${field('Topic', `<select name="topicId" id="log-topic">${topicOptions(course, l.topicId)}</select>`)}
      <div class="grid2">
        ${field('Day', dateInput('day', start))}
        ${field('How long', `<select name="min">${[15, 20, 25, 30, 45, 50, 60, 75, 90, 120, 150, 180, 240].concat(l.min ? [l.min] : []).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).map((m) => `<option value="${m}" ${m === (l.min || 60) ? 'selected' : ''}>${U.fmtDuration(m)}</option>`).join('')}</select>`)}
      </div>
      ${group('Started at', timePicker('start', minsOf(start)))}
      ${field('Note', `<input name="note" maxlength="140" value="${esc(l.note || '')}" placeholder="Optional">`)}
      <button class="btn" type="submit">${editing ? 'Save' : 'Log it'}</button>
      ${editing ? `<button class="btn btn-danger" type="button" data-action="log-del" data-id="${l.id}">Delete</button>` : ''}
    </form>`);
}

function courseForm(c = {}) {
  const editing = !!c.code;
  openSheet(editing ? c.code : 'Add a course', `
    <form data-form="course">
      <input type="hidden" name="orig" value="${esc(c.code || '')}">
      <div class="grid2">
        ${field('Code', `<input name="code" required maxlength="20" value="${esc(c.code || '')}" placeholder="MTH100">`)}
        ${field('Weekly goal', `<select name="targetMin">${[60, 120, 180, 240, 300, 360, 480, 600].map((m) => `<option value="${m}" ${m === (c.code ? target(c) : state.settings.weeklyTargetMin) ? 'selected' : ''}>${hrs(m)} a week</option>`).join('')}</select>`)}
      </div>
      ${field('Name', `<input name="name" required maxlength="80" value="${esc(c.name || '')}" placeholder="Calculus">`)}
      <button class="btn" type="submit">${editing ? 'Save' : 'Add course'}</button>
      ${editing ? `<button class="btn btn-danger" type="button" data-action="course-del" data-code="${esc(c.code)}">Remove course</button>` : ''}
    </form>`);
}

function topicsForm(code) {
  openSheet(`Topics for ${code}`, `
    <form data-form="topics">
      <input type="hidden" name="code" value="${esc(code)}">
      ${field('One topic per line', `<textarea name="text" rows="8" placeholder="Limits and continuity\nDerivatives\nChain rule\nApplications of derivatives"></textarea>`)}
      <p class="muted small">Paste the chapter list from the course outline. Numbers and bullets at the start of lines are removed.</p>
      <button class="btn" type="submit">Add topics</button>
    </form>`);
}

function topicForm(code, t) {
  openSheet('Topic', `
    <form data-form="topic">
      <input type="hidden" name="code" value="${esc(code)}"><input type="hidden" name="id" value="${t.id}">
      ${field('Name', `<input name="title" required maxlength="120" value="${esc(t.title)}">`)}
      ${field('Status', `<select name="status">${STATUS.map((s) => `<option value="${s.v}" ${s.v === t.status ? 'selected' : ''}>${s.label}</option>`).join('')}</select>`)}
      <button class="btn" type="submit">Save</button>
      <button class="btn btn-danger" type="button" data-action="topic-del" data-code="${esc(code)}" data-id="${t.id}">Delete topic</button>
    </form>`);
}

export function parseTopics(text) {
  return String(text).split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*\u2022]|\d+[.)]|[a-z][.)])\s+/i, '').replace(/\*\*/g, '').trim()).filter((l) => l && l.length <= 120);
}

/* ---------------------------------------------------------- Excel export */
export function workbook(now = Date.now()) {
  const ws = weekStart(now);
  const days = Array.from({ length: 7 }, (_, i) => ws + i * DAY);
  const head = (cells) => cells.map((v) => ({ v, style: 'head' }));
  const h = (min) => Math.round((min / 60) * 100) / 100;

  const overview = [
    [{ v: 'Paced study tracker', style: 'title' }],
    [`Exported ${U.fmtDate(now)} ${U.fmtTime(now)}. Week starting ${U.fmtDate(ws)}. Hours are decimal (1.5 = 1 hour 30 minutes).`],
    [],
    head(['Course', 'Name', 'Exam', 'Days to exam', 'Goal h/week', 'This week h', 'Goal reached', 'Total h', 'Topics done', 'Topics', 'Next deadline']),
    ...state.courses.map((c) => {
      const ex = examFor(c.code);
      const week = minsBetween(c.code, ws, ws + 7 * DAY);
      const next = deadlinesFor(c.code)[0];
      return [c.code, c.name, ex ? `${U.fmtDate(ex.start)} ${U.fmtTime(ex.start)}` : '', ex ? Math.ceil((ex.start - now) / DAY) : '', h(target(c)), h(week), { v: week / Math.max(target(c), 1), style: 'pct' }, h(logFor(c.code).reduce((s, l) => s + l.min, 0)), c.topics.filter((t) => t.status === 'done').length, c.topics.length, next ? `${next.title} (${U.fmtDate(next.due)})` : ''];
    }),
    [],
    [{ v: 'This week, hours per day', bold: true }],
    head(['Course', ...days.map((d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })), 'Total']),
    ...state.courses.map((c) => [c.code, ...days.map((d) => h(minsBetween(c.code, d, d + DAY)) || null), h(minsBetween(c.code, ws, ws + 7 * DAY))]),
  ];

  const sheets = [{ name: 'Overview', cols: [12, 34, 20, 12, 12, 12, 12, 10, 12, 8, 40], rows: overview }];
  for (const c of state.courses) {
    const ex = examFor(c.code);
    const log = logFor(c.code).sort((a, b) => a.start - b.start);
    sheets.push({
      name: c.code,
      cols: [36, 16, 12, 12, 34],
      rows: [
        [{ v: `${c.code}  ${c.name}`, style: 'title' }],
        [ex ? `Exam ${U.fmtDate(ex.start)} ${U.fmtTime(ex.start)}${ex.room ? `, ${ex.room}` : ''}` : 'No exam added'],
        [],
        head(['Topic', 'Status', 'Hours', 'Sessions']),
        ...(c.topics.length ? c.topics.map((t) => {
          const l = log.filter((x) => x.topicId === t.id);
          return [t.title, statusLabel(t.status), h(l.reduce((s, x) => s + x.min, 0)), l.length];
        }) : [['Add topics in Paced to track them here']]),
        [],
        head(['Date', 'Start', 'Hours', 'Minutes', 'Topic or note']),
        ...log.map((l) => [U.fmtDate(l.start), U.fmtTime(l.start), h(l.min), l.min, topicById(c.code, l.topicId)?.title || l.note || (l.source === 'focus' ? 'Focus session' : '')]),
      ],
    });
  }
  return buildXlsx(sheets);
}

function download(bytes, name, type) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* --------------------------------------------------------------- actions */
export const actions = {
  'course-new': () => courseForm(),
  'course-edit': ({ code }) => { const c = findCourse(code); if (c) courseForm(c); },
  'course-del': ({ code }) => {
    if (!confirm(`Remove ${code} and its topics? Your logged study time stays in the backup.`)) return;
    state.courses = state.courses.filter((c) => c.code !== code);
    closeSheet(); location.hash = '#study'; save();
  },
  'log-time': ({ course }) => logForm({ course }),
  'log-edit': ({ id }) => { const l = state.studyLog.find((x) => x.id === id); if (l) logForm(l); },
  'log-del': ({ id }) => { state.studyLog = state.studyLog.filter((x) => x.id !== id); closeSheet(); save(); toast('Deleted'); },
  'topics-add': ({ code }) => topicsForm(code),
  'topic-edit': ({ code, id }) => { const t = topicById(code, id); if (t) topicForm(code, t); },
  'topic-del': ({ code, id }) => { const c = findCourse(code); c.topics = c.topics.filter((t) => t.id !== id); closeSheet(); save(); },
  'topic-cycle': ({ code, id }) => {
    const t = topicById(code, id); if (!t) return;
    const i = STATUS.findIndex((s) => s.v === t.status);
    t.status = STATUS[(i + 1) % STATUS.length].v;
    save();
  },
  'material-del': async ({ code, id }) => {
    if (!confirm('Remove this file from Ask?')) return;
    const res = await fetch(API + `/api/materials?id=${encodeURIComponent(id)}`, authed({ method: 'DELETE' }));
    if (!res.ok) return toast((await res.json().catch(() => ({}))).error || 'Could not remove it');
    ui.materials[code] = (ui.materials[code] || []).filter((m) => m.id !== id);
    save(); toast('Removed');
  },
  'export-xlsx': () => {
    download(workbook(), `paced-study-${U.toDateInput(Date.now())}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Excel sheet downloaded');
  },
};

export const forms = {
  log: (f) => {
    const min = Number(f.get('min'));
    const entry = { course: f.get('course'), topicId: f.get('topicId') || null, start: readDate(f, 'day', readTime(f, 'start')), min, note: f.get('note').trim() };
    const id = f.get('id');
    const existing = state.studyLog.find((l) => l.id === id);
    if (existing) Object.assign(existing, entry); else addLog(entry);
    closeSheet(); save(); toast(existing ? 'Saved' : `Logged ${U.fmtDuration(min)}`);
  },
  course: (f) => {
    const code = f.get('code').trim().replace(/\s+/g, '_');
    const orig = f.get('orig');
    if (code !== orig && findCourse(code)) return toast(`${code} is already in your courses`);
    const data = { code, name: f.get('name').trim(), targetMin: Number(f.get('targetMin')) };
    const c = findCourse(orig);
    if (c) {
      Object.assign(c, data);
      if (orig !== code) {
        state.studyLog.forEach((l) => { if (l.course === orig) l.course = code; });
        if (state.chats[orig]) { state.chats[code] = state.chats[orig]; delete state.chats[orig]; }
        location.hash = `#course-${encodeURIComponent(code)}`;
      }
    } else state.courses.push({ ...data, topics: [] });
    closeSheet(); save(); toast(c ? 'Saved' : 'Course added');
  },
  topics: (f) => {
    const c = findCourse(f.get('code'));
    const have = new Set(c.topics.map((t) => t.title.toLowerCase()));
    const add = parseTopics(f.get('text')).filter((t) => !have.has(t.toLowerCase()));
    c.topics.push(...add.map((title) => ({ id: U.newId(), title, status: 'todo' })));
    closeSheet(); save(); toast(add.length ? `${add.length} topics added` : 'Those topics are already there');
  },
  topic: (f) => {
    const t = topicById(f.get('code'), f.get('id'));
    if (t) Object.assign(t, { title: f.get('title').trim(), status: f.get('status') });
    closeSheet(); save();
  },
};

/** Keep the topic list in the log form in step with the chosen course. */
export function onFormChange(el) {
  if (el.dataset.topicsFor) {
    const sel = document.getElementById(el.dataset.topicsFor);
    if (sel) sel.innerHTML = topicOptions(el.value);
    return true;
  }
  if (el.dataset.upload && el.files?.length) {
    uploadMaterials(el.dataset.upload, [...el.files]);
    return true;
  }
  return false;
}
