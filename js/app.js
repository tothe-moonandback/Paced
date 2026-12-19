import { state, save, onChange, setStatus, replaceState, resetState } from './store.js';
import { API } from './api.js';
import * as Motion from './motion.js';
import { classOccurrences, planStudy } from './planner.js';
import * as U from './util.js';
import * as Mail from './mail.js';
import { $, I, openSheet, closeSheet, toast, field, group, timePicker, readTime, minsOf, hhmm, dateInput, readDate } from './ui.js';
import { demoState } from './demo.js';
import { parseExamTable } from './exams.js';
import { PRESET_EXAMS } from './preset-exams.js';
import { ctx } from './ctx.js';
import * as Courses from './courses.js';
import * as Focus from './focus.js';
import * as Life from './life.js';
import * as Chat from './chat.js';

const { esc, DAY, MIN } = U;
const view = $('#view');

const config = ctx.config;
const ui = {
  day: U.startOfDay(Date.now()).getTime(),
  filter: 'upcoming',
  mailFilter: 'school',
  busy: false,
  mailBusy: false,
  mailError: null,
};

/* ----------------------------------------------------------------- data */
function feedItems() {
  return Object.values(state.feedEvents).flat();
}

function allDeadlines() {
  const list = [...feedItems().filter((e) => e.kind === 'deadline'), ...state.manual.map((m) => ({ ...m, kind: 'deadline', source: 'manual' })), ...state.exams.map(examAsDeadline)];
  const seen = new Set();
  const out = [];
  for (const d of list) {
    if (seen.has(d.uid)) continue;
    seen.add(d.uid);
    const st = state.status[d.uid] || {};
    if (st.hidden) continue;
    out.push({ ...d, notBefore: d.kind === 'exam' ? d.due - (state.settings.examWindowDays ?? 7) * DAY : undefined, done: !!st.done, estimateMin: st.estimateMin ?? (d.kind === 'exam' ? state.settings.examPrep : state.settings.defaultEstimate), loggedMin: st.loggedMin || 0 });
  }
  return out.sort((a, b) => a.due - b.due);
}

function examAsDeadline(x) {
  return { uid: 'exam-' + x.id, id: x.id, kind: 'exam', title: `${x.name || x.code} exam`, course: x.code, due: x.start, end: x.end, room: x.room, source: 'exam' };
}

function calendarEvents() {
  return feedItems().filter((e) => e.kind === 'event' && !state.status[e.uid]?.hidden);
}

let planCache = null;
function plan() {
  if (planCache) return planCache;
  const now = Date.now();
  const from = U.startOfDay(now).getTime();
  const to = from + 41 * DAY;
  const busy = [
    ...classOccurrences(state.classes, from, to),
    ...state.events,
    ...state.exams,
    ...calendarEvents().filter((e) => !e.allDay),
    ...state.tasks.filter((t) => t.start && !t.done).map((t) => ({ start: t.start, end: t.start + (t.durationMin || 30) * MIN })),
  ];
  planCache = planStudy({ now, assignments: allDeadlines(), busy, settings: state.settings, horizonDays: 40 });
  return planCache;
}

function dayItems(dayMs) {
  const from = dayMs, to = dayMs + DAY;
  const inDay = (s, e = s) => e >= from && s < to;
  const items = [
    ...classOccurrences(state.classes, from, to),
    ...state.events.filter((e) => inDay(e.start, e.end)).map((e) => ({ kind: 'event', id: e.id, title: e.title, sub: e.location, start: e.start, end: e.end, manual: true })),
    ...calendarEvents().filter((e) => inDay(e.start, e.end)).map((e) => ({ kind: 'event', uid: e.uid, title: e.title, sub: e.course, start: e.start, end: e.end, allDay: e.allDay })),
    ...state.tasks.filter((t) => t.start && inDay(t.start)).map((t) => ({ kind: 'task', id: t.id, title: t.title, start: t.start, end: t.start + (t.durationMin || 30) * MIN, done: t.done })),
    ...plan().blocks.filter((b) => inDay(b.start, b.end)),
    ...state.exams.filter((x) => inDay(x.start, x.end)).map((x) => ({ kind: 'exam', id: x.id, title: x.name || x.code, sub: [x.code, x.room].filter(Boolean).join(', '), start: x.start, end: x.end })),
    ...allDeadlines().filter((d) => d.kind === 'deadline' && !d.done && inDay(d.due)).map((d) => ({ kind: 'deadline', uid: d.uid, title: d.title, sub: d.course, start: d.due, end: d.due })),
  ];
  return items.sort((a, b) => a.start - b.start || (a.kind === 'deadline') - (b.kind === 'deadline'));
}

/* ------------------------------------------------------------ rendering */
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function ago(ms) {
  if (!ms) return 'never';
  const d = Date.now() - ms;
  if (d < 90 * 1000) return 'just now';
  return `${U.span(d)} ago`;
}

function renderToday() {
  const now = Date.now();
  const dls = allDeadlines().filter((d) => !d.done);
  const next = dls.find((d) => d.due > now);
  const overdue = dls.filter((d) => d.due <= now);
  const p = plan();

  let hero;
  if (next) {
    const planned = p.blocks.filter((b) => b.uid === next.uid).reduce((s, b) => s + (b.end - b.start) / MIN, 0);
    const urgent = next.due - now < DAY;
    hero = `
      <section class="hero ${urgent ? 'is-urgent' : ''} ${next.kind === 'exam' ? 'is-exam' : ''}" data-action="open-deadline" data-uid="${esc(next.uid)}">
        <p class="hero-label">Next ${next.kind === 'exam' ? 'exam' : 'deadline'} in</p>
        <p class="countdown">${bigSpan(next.due - now)}</p>
        <h2 class="hero-title">${esc(next.title)}</h2>
        <p class="hero-meta">${next.course ? `<span class="course">${esc(next.course)}</span>` : ''}<span>${next.kind === 'exam' ? 'Starts' : 'Due'} ${U.fmtDue(next.due)}</span>${planned ? `<span>${U.fmtDuration(planned)} of ${next.kind === 'exam' ? 'revision' : 'study'} planned</span>` : ''}</p>
      </section>`;
  } else {
    hero = `
      <section class="hero is-calm">
        <p class="hero-label">Next deadline</p>
        <p class="countdown">Clear</p>
        <p class="hero-meta">${state.feeds.length ? 'Nothing due right now. Enjoy it.' : 'Connect your Moodle calendar and your deadlines show up here.'}</p>
        ${state.feeds.length ? '' : '<a class="btn btn-light" href="#settings">Connect Moodle</a>'}
      </section>`;
  }

  const alerts = [];
  if (overdue.length) alerts.push(`<a class="alert is-bad" href="#deadlines">${overdue.length === 1 ? '1 deadline is' : `${overdue.length} deadlines are`} past due. Mark them done or check them.</a>`);
  for (const w of p.warnings.slice(0, 2)) {
    alerts.push(`<div class="alert" data-action="open-deadline" data-uid="${esc(w.uid)}">Not enough free time before <b>${esc(w.title)}</b>. ${U.fmtDuration(w.remainingMin)} still unplanned.</div>`);
  }
  const freshMail = (state.mail.items || []).filter((x) => x.school && x.unread && x.received > now - 3 * DAY);
  if (freshMail.length) alerts.push(`<a class="alert is-mail" href="#mail"><b>${freshMail.length === 1 ? '1 coursework email' : `${freshMail.length} coursework emails`}</b> you haven't read: ${esc(freshMail[0].subject)}${freshMail.length > 1 ? ' and more' : ''}</a>`);
  if (presetAvailable()) alerts.push(presetBanner());
  if (isIOS() && !isStandalone()) {
    alerts.push('<div class="alert is-info">To get notifications on iPhone, tap Share then <b>Add to Home Screen</b>, and open Paced from there.</div>');
  }
  const feedErr = state.feeds.find((f) => f.error);
  if (feedErr) alerts.push(`<a class="alert is-bad" href="#settings">Couldn't read "${esc(feedErr.name)}": ${esc(feedErr.error)}</a>`);

  const days = Array.from({ length: 7 }, (_, i) => U.addDays(U.startOfDay(now), i).getTime());
  const dueDays = new Set(dls.map((d) => U.startOfDay(d.due).getTime()));
  const strip = days.map((d) => {
    const dt = new Date(d);
    return `<button class="day ${d === ui.day ? 'is-on' : ''}" data-action="select-day" data-day="${d}" aria-pressed="${d === ui.day}">
      <span>${dt.toLocaleDateString('en-GB', { weekday: 'short' })}</span><b>${dt.getDate()}</b>${dueDays.has(d) ? '<i aria-label="deadline"></i>' : ''}
    </button>`;
  }).join('');

  const items = dayItems(ui.day);
  const isToday = ui.day === U.startOfDay(now).getTime();
  let rows = '';
  let nowPlaced = !isToday;
  for (const it of items) {
    if (!nowPlaced && it.start > now) { rows += nowLine(now); nowPlaced = true; }
    rows += row(it, now);
  }
  if (!nowPlaced && items.length) rows += nowLine(now);
  if (!items.length) {
    rows = `<div class="empty">
      <p>${isToday ? 'Nothing on today.' : 'Nothing on this day.'}</p>
      <p class="muted">${state.classes.length ? 'Free day. The planner will fill it if a deadline needs the time.' : 'Add your classes in <a href="#week">Week</a> so the planner knows when you are busy.'}</p>
    </div>`;
  }

  const untimed = state.tasks.filter((t) => !t.start);
  const taskList = untimed.length ? `
    <section class="block-section">
      <h3 class="section-title">To do</h3>
      <ul class="checklist">${untimed.map((t) => `
        <li class="${t.done ? 'is-done' : ''}">
          <button class="tick" data-action="toggle-task" data-id="${t.id}" aria-label="Mark done">${t.done ? I.check : ''}</button>
          <span>${esc(t.title)}</span>
          <button class="icon-btn subtle" data-action="del-task" data-id="${t.id}" aria-label="Delete">${I.close}</button>
        </li>`).join('')}
      </ul>
    </section>` : '';

  const greeting = new Date(now).getHours() < 12 ? 'Morning' : new Date(now).getHours() < 18 ? 'Afternoon' : 'Evening';
  return `
    <header class="top">
      <div>
        <p class="eyebrow">${greeting}</p>
        <h1>${new Date(now).toLocaleDateString('en-GB', { weekday: 'long' })}<span>${new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span></h1>
      </div>
      <div class="top-actions">${refreshButton()}${mailIcon()}<a class="icon-btn" href="#settings" aria-label="Settings">${I.settings}</a></div>
    </header>
    ${hero}
    ${todayStudy(now)}
    ${alerts.length ? `<div class="alerts">${alerts.join('')}</div>` : ''}
    <nav class="strip" aria-label="Pick a day">${strip}</nav>
    <section class="timeline" aria-label="Schedule">${rows}</section>
    ${taskList}
    ${Life.dueToday().length ? `<section class="block-section"><h3 class="section-title">Habits<a class="link-btn" href="#life">All</a></h3>${Life.habitChecklist(true)}</section>` : ''}`;
}

function mailIcon() {
  if (!config.mail) return '';
  const unread = (state.mail.items || []).filter((x) => x.school && x.unread).length;
  return `<a class="icon-btn" href="#mail" aria-label="Mail${unread ? `, ${unread} unread` : ''}">${I.mail}${unread ? `<i class="badge">${unread > 9 ? '9+' : unread}</i>` : ''}</a>`;
}

/** One line under the hero: study done today, and a button to start focusing. */
function todayStudy(now) {
  const from = U.startOfDay(now).getTime();
  const done = state.studyLog.filter((l) => l.start >= from && l.start < from + DAY).reduce((s, l) => s + l.min, 0);
  const planned = plan().blocks.filter((b) => b.start >= from && b.start < from + DAY).reduce((s, b) => s + (b.end - b.start) / MIN, 0);
  const next = plan().blocks.find((b) => b.end > now);
  const course = next ? Courses.courseOf(`${next.course || ''} ${next.title}`) : null;
  return `<div class="today-study">
    <p><b>${U.fmtDuration(done) || '0 min'}</b> studied today${planned ? `, ${U.fmtDuration(planned)} planned` : ''}</p>
    <button class="pill" data-action="focus-start" ${course ? `data-course="${esc(course)}"` : ''} ${next ? `data-uid="${esc(next.uid)}"` : ''}>${I.play}Focus</button>
  </div>`;
}

/** "8d 19h" as scoreboard digits with small units. */
function bigSpan(ms) {
  return U.span(ms).split(' ').map((part) => {
    const [, n, u] = /^(\d+)(\D+)$/.exec(part) || [, part, ''];
    return `<span class="n">${n}</span><span class="u">${u}</span>`;
  }).join('');
}

function refreshButton() {
  return `<button class="icon-btn ${ui.busy ? 'is-spinning' : ''}" data-action="refresh" aria-label="Sync calendars">${I.refresh}</button>`;
}

function nowLine(now) {
  return `<div class="now-line" aria-label="Now"><time>${U.fmtTime(now)}</time></div>`;
}

const KIND_LABEL = { class: 'Class', study: 'Study', deadline: 'Due', event: 'Event', task: 'Task', exam: 'Exam' };

function row(it, now) {
  const past = it.end < now && it.kind !== 'deadline';
  const timeCol = it.kind === 'deadline'
    ? `<time>${U.fmtTime(it.start)}</time>`
    : it.allDay ? '<time>All day</time>' : `<time>${U.fmtTime(it.start)}<small>${U.fmtTime(it.end)}</small></time>`;
  let sub = esc(it.sub || '');
  let action = '';
  let open = '';
  if (it.kind === 'study') {
    sub = `${esc(it.course || 'Study block')}, ${U.fmtDuration((it.end - it.start) / MIN)}`;
    const code = Courses.courseOf(`${it.course || ''} ${it.title}`);
    action = it.start <= now && it.end > now && code
      ? `<button class="pill" data-action="focus-start" data-course="${esc(code)}" data-uid="${esc(it.uid)}" data-min="${Math.round((it.end - now) / MIN)}">Start</button>`
      : `<button class="pill" data-action="study-done" data-uid="${esc(it.uid)}" data-min="${(it.end - it.start) / MIN}" data-start="${it.start}">Done</button>`;
    open = `data-action="open-deadline" data-uid="${esc(it.uid)}"`;
  } else if (it.kind === 'deadline') {
    open = `data-action="open-deadline" data-uid="${esc(it.uid)}"`;
  } else if (it.kind === 'task') {
    action = `<button class="tick" data-action="toggle-task" data-id="${it.id}" aria-label="Mark done">${it.done ? I.check : ''}</button>`;
  } else if (it.kind === 'exam') {
    open = `data-action="edit-exam" data-id="${it.id}"`;
  } else if (it.kind === 'class') {
    open = `data-action="edit-class" data-id="${it.id}"`;
  } else if (it.kind === 'event' && it.manual) {
    open = `data-action="edit-event" data-id="${it.id}"`;
  }
  return `
    <div class="row k-${it.kind} ${past ? 'is-past' : ''} ${it.done ? 'is-done' : ''}">
      ${timeCol}
      <div class="card" ${open}>
        <span class="kind">${KIND_LABEL[it.kind]}</span>
        <b>${it.kind === 'study' ? (String(it.uid).startsWith('exam-') ? 'Revise for ' : 'Work on ') : ''}${esc(it.title)}</b>
        ${sub ? `<span class="sub">${sub}</span>` : ''}
      </div>
      ${action}
    </div>`;
}

function renderDeadlines() {
  const now = Date.now();
  const all = allDeadlines();
  const list = ui.filter === 'done' ? all.filter((d) => d.done).reverse() : all.filter((d) => !d.done);
  const groups = ui.filter === 'done' ? [['Finished', list]] : [
    ['Past due', list.filter((d) => d.due <= now)],
    ['Next 7 days', list.filter((d) => d.due > now && d.due <= now + 7 * DAY)],
    ['Later', list.filter((d) => d.due > now + 7 * DAY)],
  ];
  const lastSync = Math.max(0, ...state.feeds.map((f) => f.lastFetched || 0));
  const body = list.length ? groups.filter(([, g]) => g.length).map(([name, g]) => `
    <section class="block-section">
      <h3 class="section-title">${name}<span>${g.length}</span></h3>
      ${g.map((d) => deadlineCard(d, now)).join('')}
    </section>`).join('') : `
    <div class="empty">
      <p>${ui.filter === 'done' ? 'Nothing finished yet.' : 'No deadlines.'}</p>
      <p class="muted">${state.feeds.length ? 'New assignments from Moodle appear here after each sync.' : 'Connect your Moodle calendar in Settings, or add one with the + button.'}</p>
    </div>`;
  return `
    <header class="top">
      <div><h1>Deadlines</h1><p class="muted small">${state.feeds.length ? `Synced ${ago(lastSync)}` : 'No calendar connected'}</p></div>
      ${refreshButton()}
    </header>
    ${Courses.studyTabs('deadlines')}
    <div class="segmented is-small" role="tablist">
      <button role="tab" aria-selected="${ui.filter === 'upcoming'}" data-action="filter" data-v="upcoming">Open</button>
      <button role="tab" aria-selected="${ui.filter === 'done'}" data-action="filter" data-v="done">Done</button>
    </div>
    ${body}`;
}

function deadlineCard(d, now) {
  const left = d.due - now;
  const tone = d.done ? '' : left <= 0 ? 'is-over' : left < DAY ? 'is-urgent' : left < 3 * DAY ? 'is-soon' : '';
  const pct = Math.min(100, Math.round((d.loggedMin / Math.max(d.estimateMin, 1)) * 100));
  return `
    <article class="dl ${tone} ${d.done ? 'is-done' : ''}">
      <button class="tick" data-action="toggle-done" data-uid="${esc(d.uid)}" aria-label="${d.done ? 'Mark not done' : 'Mark done'}">${d.done ? I.check : ''}</button>
      <div class="dl-main" data-action="open-deadline" data-uid="${esc(d.uid)}">
        <h4>${esc(d.title)}</h4>
        <p>${d.kind === 'exam' ? '<span class="tag">Exam</span>' : ''}${d.course ? `<span class="course">${esc(d.course)}</span>` : ''}${U.fmtDue(d.due, now)}</p>
        ${!d.done && d.loggedMin ? `<div class="bar" title="${pct}% of estimate"><i style="width:${pct}%"></i></div>` : ''}
      </div>
      <div class="dl-left">${d.done ? '' : left <= 0 ? `<b>late</b><span>${U.span(left)}</span>` : `<b>${U.span(left)}</b><span>left</span>`}</div>
    </article>`;
}

const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function renderWeek() {
  const today = new Date().getDay();
  const days = WEEK_ORDER.map((d) => {
    const cls = state.classes.filter((c) => Number(c.day) === d).sort((a, b) => U.hm(a.start) - U.hm(b.start));
    return `
      <section class="wday ${d === today ? 'is-today' : ''}">
        <header><h3>${DAY_NAMES[d]}</h3><button class="link-btn" data-action="add-class" data-day="${d}">Add class</button></header>
        ${cls.length ? cls.map((c) => `
          <button class="class-chip" data-action="edit-class" data-id="${c.id}">
            <time>${U.fmtRange(hmDate(c.start), hmDate(c.end))}</time>
            <b>${esc(c.course)}</b>
            <span>${esc([c.type, c.room].filter(Boolean).join(', '))}</span>
          </button>`).join('') : '<p class="muted small">No classes</p>'}
      </section>`;
  }).join('');
  const upcoming = state.events.filter((e) => e.end > Date.now()).sort((a, b) => a.start - b.start);
  return `
    <header class="top"><div><h1>Week</h1><p class="muted small">Your timetable repeats every week.</p></div></header>
    ${Courses.studyTabs('week')}
    <div class="week">${days}</div>
    ${examSection()}
    <section class="block-section">
      <h3 class="section-title">One-off events<span>${upcoming.length}</span></h3>
      ${upcoming.length ? upcoming.map((e) => `
        <button class="event-row" data-action="edit-event" data-id="${e.id}">
          <b>${esc(e.title)}</b><span>${U.fmtDate(e.start)}, ${U.fmtRange(e.start, e.end)}${e.location ? `, ${esc(e.location)}` : ''}</span>
        </button>`).join('') : '<p class="muted small">Quizzes, exams, meetings. Add them with the + button.</p>'}
    </section>`;
}

function presetAvailable() {
  return !state.exams.length && !state.dismissed.includes(PRESET_EXAMS.id) && parseExamTable(PRESET_EXAMS.text).some((x) => new Date(`${x.date}T${x.end}`).getTime() > Date.now());
}

function presetBanner() {
  const n = parseExamTable(PRESET_EXAMS.text).length;
  return `<div class="alert is-info">Add your ${PRESET_EXAMS.label} (${n} exams) so Paced plans revision for them?
    <div class="btn-row"><button class="pill" data-action="add-preset">Add exams</button><button class="link-btn" data-action="dismiss-preset">Not now</button></div></div>`;
}

function examSection() {
  const now = Date.now();
  const list = [...state.exams].sort((a, b) => a.start - b.start);
  return `
    <section class="block-section">
      <h3 class="section-title">Exams<span>${list.filter((x) => x.end > now).length} left</span></h3>
      ${presetAvailable() ? presetBanner() : ''}
      ${list.map((x) => `
        <button class="event-row k-exam ${x.end < now ? 'is-past' : ''}" data-action="edit-exam" data-id="${x.id}">
          <b>${esc(x.name || x.code)}</b>
          <span>${esc(x.code)}, ${U.fmtDate(x.start)}, ${U.fmtRange(x.start, x.end)}${x.room ? `, ${esc(x.room)}` : ''}${x.end > now ? `, in ${U.span(x.start - now)}` : ''}</span>
        </button>`).join('')}
      <div class="btn-row">
        <button class="btn btn-ghost" data-action="import-exams">Paste exam table</button>
        <button class="btn btn-ghost" data-action="add-type" data-t="exam">Add one exam</button>
      </div>
    </section>`;
}

function hourOptions(from, to, current) {
  const out = [];
  for (let m = from; m <= to; m += 30) out.push(`<option value="${hhmm(m)}" ${hhmm(m) === current ? 'selected' : ''}>${fmtHM(hhmm(m))}</option>`);
  return out.join('');
}

function hmDate(s) { const d = new Date(); d.setHours(...s.split(':').map(Number), 0, 0); return d; }
const fmtHM = (s) => U.fmtTime(hmDate(s));

function renderMail() {
  const m = state.mail;
  const head = `<header class="top"><div><h1>Uni mail</h1><p class="muted small">${m.connected ? esc(m.account?.email || 'Connected') : 'Read-only'}</p></div>${m.connected ? `<button class="icon-btn ${ui.mailBusy ? 'is-spinning' : ''}" data-action="mail-refresh" aria-label="Refresh mail">${I.refresh}</button>` : ''}</header>`;
  if (!config.mail) {
    return `${head}
      <div class="empty left">
        <p>Mail isn't switched on for this site yet.</p>
        <p class="muted">It needs a free Microsoft app registration (about 10 minutes). The steps are in the README under "Connect university mail". Once <code>MS_CLIENT_ID</code> and <code>MS_CLIENT_SECRET</code> are added in Netlify, a sign-in button shows up here.</p>
      </div>`;
  }
  if (!m.connected) {
    return `${head}
      <div class="empty left">
        <p>${m.expired ? 'Your Microsoft sign-in expired.' : 'Get told when a doctor emails about coursework.'}</p>
        <p class="muted">You sign in on Microsoft's own page, so Paced never sees your password. It can only <b>read</b> mail: it cannot send, delete or move anything. Paced checks your inbox every hour and notifies you about assignments, quizzes and deadlines.</p>
        <button class="btn" data-action="mail-signin">Sign in with Microsoft</button>
        ${ui.mailError ? `<p class="error">${esc(ui.mailError)}</p>` : ''}
      </div>`;
  }
  const items = m.items.filter((x) => ui.mailFilter === 'all' || x.school);
  return `${head}
    <div class="segmented" role="tablist">
      <button role="tab" aria-selected="${ui.mailFilter === 'school'}" data-action="mail-filter" data-v="school">Coursework</button>
      <button role="tab" aria-selected="${ui.mailFilter === 'all'}" data-action="mail-filter" data-v="all">All</button>
    </div>
    ${ui.mailError ? `<p class="alert is-bad">${esc(ui.mailError)}</p>` : ''}
    ${items.length ? `<ul class="mail-list">${items.map((x) => `
      <li class="${x.unread ? 'is-unread' : ''}">
        <a href="${esc(x.link)}" target="_blank" rel="noopener">
          <div class="mail-top"><b>${esc(x.from)}</b><time>${U.sameDay(x.received, Date.now()) ? U.fmtTime(x.received) : U.fmtDate(x.received)}</time></div>
          <p class="mail-subject">${esc(x.subject)}</p>
          <p class="mail-preview">${esc(x.preview.slice(0, 140))}</p>
        </a>
        ${x.school ? `<button class="link-btn" data-action="mail-to-deadline" data-id="${esc(x.id)}">Add as deadline</button>` : ''}
      </li>`).join('')}</ul>` : `<div class="empty"><p>${m.fetchedAt ? 'No coursework emails in the latest 40.' : 'Loading your inbox...'}</p></div>`}
    <p class="muted small center">Updated ${ago(m.fetchedAt)}. <button class="link-btn" data-action="mail-signout">Disconnect mail</button></p>`;
}

function renderSettings() {
  const s = state.settings;
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window;
  const remLabel = (m) => (m >= 1440 ? `${m / 1440} day${m === 1440 ? '' : 's'}` : `${m / 60} hour${m === 60 ? '' : 's'}`);
  return `
    <header class="top"><div><h1>Settings</h1></div></header>

    <section class="block-section">
      <h3 class="section-title">Calendars</h3>
      ${state.feeds.map((f) => `
        <div class="setting-row">
          <div><b>${esc(f.name)}</b><span class="${f.error ? 'error' : 'muted'} small">${f.error ? esc(f.error) : `Synced ${ago(f.lastFetched)}, ${(state.feedEvents[f.id] || []).length} items`}</span></div>
          <button class="icon-btn subtle" data-action="del-feed" data-id="${f.id}" aria-label="Remove calendar">${I.trash}</button>
        </div>`).join('')}
      <button class="btn ${state.feeds.length ? 'btn-ghost' : ''}" data-action="add-feed">${state.feeds.length ? 'Add another calendar' : 'Connect Moodle calendar'}</button>
    </section>

    <section class="block-section">
      <h3 class="section-title">Notifications</h3>
      ${!pushSupported ? `<p class="muted small">${isIOS() ? 'Open Paced from your Home Screen to turn on notifications (Share, then Add to Home Screen).' : 'This browser does not support push notifications.'}</p>` : state.push.enabled ? `
        <div class="setting-row"><div><b>On</b><span class="muted small">New deadlines, reminders and a morning summary.</span></div><button class="pill" data-action="test-push">Send test</button></div>
        <label class="field"><span>Remind me before a deadline</span>
          <div class="chips">${[10080, 4320, 1440, 360, 180, 60].map((m) => `<button class="chip ${s.reminders.includes(m) ? 'is-on' : ''}" data-action="toggle-reminder" data-m="${m}">${remLabel(m)}</button>`).join('')}</div>
        </label>
        <label class="field"><span>Morning summary</span>
          <select data-setting="digestHour">${['off', 6, 7, 8, 9, 10].map((h) => `<option value="${h}" ${String(s.digestHour ?? 'off') === String(h) ? 'selected' : ''}>${h === 'off' ? 'Off' : `${h}:00 AM`}</option>`).join('')}</select>
        </label>
        ${config.mail ? `<label class="field"><span>Coursework emails</span>
          <div class="chips"><button class="chip ${s.mailAlerts !== false ? 'is-on' : ''}" data-action="toggle-mail-alerts">${s.mailAlerts !== false ? 'Notify me' : 'Off'}</button></div>
        </label>` : ''}
        <button class="link-btn" data-action="disable-push">Turn notifications off</button>` : `
        <p class="muted small">Get told when a new assignment shows up on Moodle, and before each deadline.</p>
        <button class="btn" data-action="enable-push">Turn on notifications</button>`}
    </section>

    <section class="block-section">
      <h3 class="section-title">Study planner</h3>
      <p class="muted small">Paced puts study blocks into your free time before each deadline, earliest deadline first.</p>
      <div class="grid2">
        <label class="field"><span>Day starts</span><select data-setting="dayStart">${hourOptions(5 * 60, 13 * 60, s.dayStart)}</select></label>
        <label class="field"><span>Day ends</span><select data-setting="dayEnd">${hourOptions(17 * 60, 23 * 60 + 30, s.dayEnd)}</select></label>
        <label class="field"><span>Block length</span><select data-setting="blockMin">${[30, 45, 60, 90, 120].map((v) => `<option value="${v}" ${s.blockMin == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Max study a day</span><select data-setting="maxStudyMin">${[120, 180, 240, 300, 360, 480].map((v) => `<option value="${v}" ${s.maxStudyMin == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Default effort per task</span><select data-setting="defaultEstimate">${[60, 90, 120, 180, 240, 360].map((v) => `<option value="${v}" ${s.defaultEstimate == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Revision per exam</span><select data-setting="examPrep">${[240, 360, 480, 600, 900, 1200].map((v) => `<option value="${v}" ${s.examPrep == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Start revising</span><select data-setting="examWindowDays">${[3, 5, 7, 10, 14].map((v) => `<option value="${v}" ${s.examWindowDays == v ? 'selected' : ''}>${v} days before</option>`).join('')}</select></label>
        <label class="field"><span>Finish before due</span><select data-setting="bufferMin">${[0, 60, 180, 720, 1440].map((v) => `<option value="${v}" ${s.bufferMin == v ? 'selected' : ''}>${v ? U.fmtDuration(v) : 'Right up to it'}</option>`).join('')}</select></label>
      </div>
    </section>

    <section class="block-section">
      <h3 class="section-title">Study tracker</h3>
      <div class="grid2">
        <label class="field"><span>Weekly goal per course</span><select data-setting="weeklyTargetMin">${[60, 120, 180, 240, 300, 360, 480].map((v) => `<option value="${v}" ${s.weeklyTargetMin == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Focus break</span><select data-setting="breakMin2">${[3, 5, 10, 15].map((v) => `<option value="${v}" ${s.breakMin2 == v ? 'selected' : ''}>${v} min</option>`).join('')}</select></label>
      </div>
      <p class="muted small">Set a different goal for one course from its page.</p>
    </section>

    <section class="block-section">
      <h3 class="section-title">Ask</h3>
      ${state.claudeKey ? `
        <div class="setting-row"><div><b>Using your own Claude key</b><span class="muted small">Saved on this phone. Ask talks to Claude directly.</span></div><button class="pill" data-action="claude-key">Change</button></div>
        <button class="link-btn danger" data-action="claude-key-forget">Remove key</button>` : ''}
      ${config.chat && state.chatKey ? `
        <div class="setting-row"><div><b>Paced server set up</b><span class="muted small">Use the key to add your other devices.</span></div><button class="pill" data-action="chat-show-key">Show key</button></div>
        <button class="link-btn danger" data-action="chat-forget-key">Remove from this device</button>` : ''}
      ${!state.claudeKey && !(config.chat && state.chatKey) ? '<a class="btn btn-ghost" href="#ask">Set up Ask</a>' : ''}
    </section>

    <section class="block-section">
      <h3 class="section-title">Your data</h3>
      <p class="muted small">Everything lives on this phone. Back it up before you switch devices.</p>
      <div class="btn-row">
        <button class="btn btn-ghost" data-action="export">Save backup</button>
        <button class="btn btn-ghost" data-action="import">Restore backup</button>
      </div>
      <div class="btn-row">
        <button class="link-btn" data-action="demo">Load sample data</button>
        <button class="link-btn danger" data-action="reset">Erase everything</button>
      </div>
      <input type="file" id="import-file" accept="application/json" hidden>
    </section>
    <p class="muted small center">Paced 2.0</p>`;
}

const ROUTES = {
  today: renderToday, deadlines: renderDeadlines, week: renderWeek, mail: renderMail, settings: renderSettings,
  study: Courses.renderStudy, course: () => Courses.renderCourse(decodeURIComponent(location.hash.slice(8))),
  ask: Chat.renderAsk, life: Life.renderLife,
};
const route = () => {
  const h = location.hash.slice(1);
  if (h.startsWith('course-')) return 'course';
  return ROUTES[h] ? h : 'today';
};
const TAB = { deadlines: 'study', week: 'study', course: 'study', mail: 'today', settings: 'today' };

let lastRoute = null;
function render() {
  planCache = null;
  const r = route();
  const entering = r !== lastRoute || location.hash !== render.hash;
  lastRoute = r; render.hash = location.hash;
  // Keep what you were typing (chat box) across re-renders.
  const kept = [...document.querySelectorAll('[data-keep]')].map((el) => [el.id, el.value, document.activeElement === el]);
  view.innerHTML = ROUTES[r]();
  for (const [id, value, focused] of kept) {
    const el = document.getElementById(id);
    if (el && value) el.value = value;
    if (el && focused) el.focus({ preventScroll: true });
  }
  document.body.dataset.route = r;
  const tab = TAB[r] || r;
  document.querySelectorAll('.dock a').forEach((a) => a.setAttribute('aria-current', a.dataset.r === tab ? 'page' : 'false'));
  if (entering) {
    Motion.enter(view);
    Motion.bumpTab(document.querySelector(`.dock a[data-r="${tab}"]`));
  }
  if (r === 'ask') Chat.afterRender();
}

function deadlineForm(d = {}) {
  const editing = !!d.uid;
  const isFeed = editing && d.source !== 'manual';
  openSheet(editing ? (isFeed ? 'Assignment' : 'Edit deadline') : 'New deadline', `
    <form data-form="deadline">
      <input type="hidden" name="uid" value="${esc(d.uid || '')}">
      ${isFeed ? `
        <div class="readonly">
          <b>${esc(d.title)}</b>
          <span>${esc(d.course)}${d.course ? ', ' : ''}due ${U.fmtDue(d.due)}</span>
          ${d.description ? `<p>${esc(d.description).slice(0, 280)}</p>` : ''}
          ${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">Open on Moodle ${I.out}</a>` : ''}
        </div>` : `
        ${field('Title', `<input name="title" required maxlength="140" value="${esc(d.title || '')}" placeholder="Physics lab report">`)}
        ${field('Course', `<input name="course" maxlength="60" value="${esc(d.course || '')}" placeholder="PHY101">`)}
        ${(() => { const due = d.due || U.atMinutes(U.addDays(Date.now(), 2), 23 * 60 + 59).getTime(); return `${field('Due date', dateInput('due', due))}${group('Time', timePicker('due', minsOf(due)))}`; })()}`}
      ${field('How long will it take you?', `<select name="estimate">${[30, 60, 90, 120, 180, 240, 360, 480, 720].map((v) => `<option value="${v}" ${(d.estimateMin ?? state.settings.defaultEstimate) == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select>`)}
      ${editing && d.loggedMin ? `<p class="muted small">You've logged ${U.fmtDuration(d.loggedMin)} on this so far.</p>` : ''}
      <div class="btn-row">
        <button class="btn" type="submit">${editing ? 'Save' : 'Add deadline'}</button>
        ${editing ? `<button class="btn btn-ghost" type="button" data-action="toggle-done" data-uid="${esc(d.uid)}">${d.done ? 'Mark not done' : 'Mark done'}</button>` : ''}
      </div>
      ${editing ? `<button class="link-btn danger" type="button" data-action="${isFeed ? 'hide-deadline' : 'del-deadline'}" data-uid="${esc(d.uid)}">${isFeed ? 'Hide from Paced' : 'Delete'}</button>` : ''}
    </form>`);
}

function classForm(c = {}) {
  openSheet(c.id ? 'Edit class' : 'New class', `
    <form data-form="class">
      <input type="hidden" name="id" value="${esc(c.id || '')}">
      ${field('Course', `<input name="course" required maxlength="60" value="${esc(c.course || '')}" placeholder="CS101">`)}
      <div class="grid2">
        ${field('Type', `<select name="type">${['Lecture', 'Lab', 'Tutorial', 'Section', 'Other'].map((t) => `<option ${c.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}
        ${field('Room', `<input name="room" maxlength="40" value="${esc(c.room || '')}" placeholder="Hall B">`)}
      </div>
      ${field('Day', `<select name="day">${WEEK_ORDER.map((d) => `<option value="${d}" ${Number(c.day ?? 6) === d ? 'selected' : ''}>${DAY_NAMES[d]}</option>`).join('')}</select>`)}
      <div class="grid2">
        ${group('From', timePicker('start', U.hm(c.start || '09:00')))}
        ${group('To', timePicker('end', U.hm(c.end || '10:30')))}
      </div>
      <button class="btn" type="submit">${c.id ? 'Save' : 'Add class'}</button>
      ${c.id ? `<button class="link-btn danger" type="button" data-action="del-class" data-id="${c.id}">Delete class</button>` : ''}
    </form>`);
}

function eventForm(e = {}) {
  const start = e.start || U.atMinutes(U.addDays(Date.now(), 1), 10 * 60).getTime();
  openSheet(e.id ? 'Edit event' : 'New event', `
    <form data-form="event">
      <input type="hidden" name="id" value="${esc(e.id || '')}">
      ${field('What', `<input name="title" required maxlength="120" value="${esc(e.title || '')}" placeholder="Calculus quiz">`)}
      ${field('Where', `<input name="location" maxlength="60" value="${esc(e.location || '')}" placeholder="Room 204">`)}
      <div class="grid2">
        ${field('Day', dateInput('day', start))}
        <div></div>
        ${group('From', timePicker('start', minsOf(start)))}
        ${group('To', timePicker('end', minsOf(e.end || start + 60 * MIN)))}
      </div>
      <button class="btn" type="submit">${e.id ? 'Save' : 'Add event'}</button>
      ${e.id ? `<button class="link-btn danger" type="button" data-action="del-event" data-id="${e.id}">Delete event</button>` : ''}
    </form>`);
}

function examForm(x = {}) {
  const start = x.start || U.atMinutes(U.addDays(Date.now(), 7), 8 * 60 + 45).getTime();
  const uid = x.id ? 'exam-' + x.id : null;
  const est = (uid && state.status[uid]?.estimateMin) ?? state.settings.examPrep;
  openSheet(x.id ? 'Edit exam' : 'New exam', `
    <form data-form="exam">
      <input type="hidden" name="id" value="${esc(x.id || '')}">
      <div class="grid2">
        ${field('Course code', `<input name="code" required maxlength="20" value="${esc(x.code || '')}" placeholder="MTH100">`)}
        ${field('Room', `<input name="room" maxlength="40" value="${esc(x.room || '')}" placeholder="Hall C">`)}
      </div>
      ${field('Course name', `<input name="name" maxlength="80" value="${esc(x.name || '')}" placeholder="Calculus">`)}
      <div class="grid2">
        ${field('Day', dateInput('day', start))}
        <div></div>
        ${group('From', timePicker('start', minsOf(start)))}
        ${group('To', timePicker('end', minsOf(x.end || start + 3 * 60 * MIN)))}
      </div>
      ${field('Revision you need', `<select name="estimate">${[120, 240, 360, 480, 600, 900, 1200, 1800].map((v) => `<option value="${v}" ${est == v ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select>`)}
      <button class="btn" type="submit">${x.id ? 'Save' : 'Add exam'}</button>
      ${x.id ? `<button class="link-btn danger" type="button" data-action="del-exam" data-id="${x.id}">Delete exam</button>` : ''}
    </form>`);
}

function examImportForm() {
  openSheet('Paste exam table', `
    <form data-form="exam-import">
      <p class="muted small">On Student Zone, select the whole exam table, copy it, and paste it here. Each row needs a date, a course code and a start time.</p>
      <label class="field"><span>Exam table</span><textarea name="text" rows="8" required placeholder="Monday, 28 Dec, 2026   ENG_101   English for academic purposes   12:15   15:15"></textarea></label>
      <button class="btn" type="submit">Add exams</button>
    </form>`);
}

function importExams(text) {
  const rows = parseExamTable(text);
  let added = 0;
  for (const r of rows) {
    const start = new Date(`${r.date}T${r.start}`).getTime();
    const end = new Date(`${r.date}T${r.end}`).getTime();
    if (state.exams.some((x) => x.code === r.code && x.start === start)) continue;
    state.exams.push({ id: U.newId(), code: r.code, name: r.name, room: '', start, end });
    added++;
  }
  return { found: rows.length, added };
}

function taskForm() {
  openSheet('New task', `
    <form data-form="task">
      ${field('Task', '<input name="title" required maxlength="140" placeholder="Print the lab sheet">')}
      ${field('When', '<select name="when"><option value="">Any time</option><option value="set">At a set time</option></select>')}
      <div class="when-set">${field('Day', dateInput('day', Date.now()))}${group('Time', timePicker('start', Math.ceil((minsOf(Date.now()) + 30) / 15) * 15))}</div>
      ${field('Takes', `<select name="durationMin">${[15, 30, 45, 60, 90, 120].map((v) => `<option value="${v}" ${v === 30 ? 'selected' : ''}>${U.fmtDuration(v)}</option>`).join('')}</select>`)}
      <button class="btn" type="submit">Add task</button>
    </form>`);
}

function feedForm() {
  openSheet('Connect Moodle', `
    <form data-form="feed">
      <ol class="steps">
        <li>Open <a href="https://e-learning.msa.edu.eg/calendar/export.php" target="_blank" rel="noopener">e-learning.msa.edu.eg ${I.out}</a> and log in.</li>
        <li>Go to <b>Calendar</b>, then <b>Import or export calendars</b>, then <b>Export calendar</b>.</li>
        <li>Pick <b>All courses</b> (or Events related to courses) and <b>Recent and next 60 days</b>.</li>
        <li>Tap <b>Get calendar URL</b> and copy the link it shows.</li>
      </ol>
      ${field('Calendar link', '<input name="url" type="url" required placeholder="https://e-learning.msa.edu.eg/calendar/export_execute.php?...">')}
      ${field('Name', '<input name="name" maxlength="40" value="Moodle">')}
      <p class="muted small">This link only lets Paced read your Moodle calendar. No password is stored. Keep it private like a password anyway.</p>
      <button class="btn" type="submit">Connect</button>
    </form>`);
}

function addChooser() {
  openSheet('Add', `
    <div class="chooser">
      <button data-action="add-type" data-t="deadline"><span class="sw k-deadline"></span><b>Deadline</b><span>Assignment, report, project</span></button>
      <button data-action="add-type" data-t="event"><span class="sw k-event"></span><b>Event</b><span>Quiz, exam, meeting</span></button>
      <button data-action="add-type" data-t="class"><span class="sw k-class"></span><b>Class</b><span>Repeats every week</span></button>
      <button data-action="add-type" data-t="exam"><span class="sw k-exam"></span><b>Exam</b><span>Midterm or final</span></button>
      <button data-action="add-type" data-t="task"><span class="sw k-task"></span><b>Task</b><span>A quick to-do</span></button>
      <button data-action="add-type" data-t="log"><span class="sw k-study"></span><b>Study time</b><span>Log time on a course</span></button>
      <button data-action="add-type" data-t="spend"><span class="sw k-money"></span><b>Spending</b><span>What you just paid</span></button>
      <button data-action="add-type" data-t="habit"><span class="sw k-habit"></span><b>Habit</b><span>Something to do daily</span></button>
    </div>
    <button class="btn" data-action="focus-pick">${I.timer}Start a focus session</button>`);
}

/* -------------------------------------------------------------- syncing */
async function refreshFeeds(force = false) {
  if (!state.feeds.length || ui.busy) return;
  ui.busy = true; render();
  let added = 0;
  const before = new Set(allDeadlines().map((d) => d.uid));
  await Promise.all(state.feeds.map(async (f) => {
    if (!force && f.lastFetched && Date.now() - f.lastFetched < 20 * MIN) return;
    try {
      const res = await fetch(API + '/api/ics?url=' + encodeURIComponent(f.url));
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Sync failed (${res.status})`);
      state.feedEvents[f.id] = j.events;
      f.lastFetched = Date.now();
      f.error = null;
    } catch (e) {
      f.error = e.message === 'Failed to fetch' ? 'No connection' : e.message;
    }
  }));
  added = allDeadlines().filter((d) => !before.has(d.uid)).length;
  ui.busy = false;
  save();
  if (force) toast(added ? `${added} new deadline${added > 1 ? 's' : ''}` : 'Up to date');
}

let syncTimer;
function scheduleServerSync() {
  if (!state.push.enabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(serverSync, 1500);
}
async function serverSync(extra = {}) {
  const body = {
    deviceId: state.deviceId,
    subscription: state.push.subscription,
    feeds: state.feeds.map((f) => f.url),
    done: Object.entries(state.status).filter(([, s]) => s.done || s.hidden).map(([uid]) => uid),
    manual: [...state.manual, ...state.exams.map(examAsDeadline)].map(({ uid, title, course, due }) => ({ uid, title, course, due })),
    settings: { reminders: state.settings.reminders, digestHour: state.settings.digestHour, mailAlerts: state.settings.mailAlerts !== false },
    ...extra,
  };
  const res = await fetch(API + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Sync failed');
}

function urlB64ToUint8Array(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function enablePush() {
  try {
    if (!config.publicKey) throw new Error('Notifications are not set up on the server yet (VAPID keys missing).');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in iPhone Settings, Notifications, Paced.');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(config.publicKey) });
    state.push = { enabled: true, subscription: sub.toJSON() };
    await serverSync();
    save();
    toast('Notifications on');
  } catch (e) {
    toast(e.message);
  }
}

async function loadMail() {
  if (!config.mail || ui.mailBusy) return;
  ui.mailBusy = true; ui.mailError = null;
  if (route() === 'mail') render();
  try {
    const r = await Mail.fetchMail(state.deviceId);
    state.mail = { ...state.mail, connected: !!r.connected, expired: !!r.expired, account: r.account, items: r.items || state.mail.items, fetchedAt: r.items ? Date.now() : state.mail.fetchedAt };
    if (r.error) ui.mailError = r.error;
  } catch (e) {
    ui.mailError = e.message === 'Failed to fetch' ? 'No connection' : e.message;
  }
  ui.mailBusy = false;
  save();
}

/* -------------------------------------------------------------- actions */
const findDeadline = (uid) => allDeadlines().find((d) => d.uid === uid) || (() => {
  const raw = [...feedItems(), ...state.manual].find((d) => d.uid === uid);
  return raw ? { ...raw, estimateMin: state.settings.defaultEstimate, loggedMin: 0 } : null;
})();

const actions = {
  'close-sheet': closeSheet,
  refresh: () => refreshFeeds(true),
  add: addChooser,
  'add-type': ({ t }) => ({ deadline: () => deadlineForm(), event: () => eventForm(), class: () => classForm(), task: taskForm, exam: () => examForm(), log: () => Courses.logForm(), spend: () => Life.spendForm(), habit: () => Life.actions['habit-new']() })[t](),
  'select-day': ({ day }) => { ui.day = Number(day); render(); },
  filter: ({ v }) => { ui.filter = v; render(); },
  'open-deadline': ({ uid }) => {
    if (uid.startsWith('exam-')) { const x = state.exams.find((e) => 'exam-' + e.id === uid); if (x) examForm(x); return; }
    const d = findDeadline(uid); if (d) deadlineForm(d);
  },
  'edit-exam': ({ id }) => { const x = state.exams.find((e) => e.id === id); if (x) examForm(x); },
  'del-exam': ({ id }) => { state.exams = state.exams.filter((e) => e.id !== id); delete state.status['exam-' + id]; closeSheet(); save(); toast('Exam deleted'); },
  'import-exams': examImportForm,
  'add-preset': () => {
    const { added } = importExams(PRESET_EXAMS.text);
    save(); toast(`${added} exams added`);
  },
  'dismiss-preset': () => { state.dismissed.push(PRESET_EXAMS.id); save(); },
  'toggle-done': ({ uid }) => {
    const done = !state.status[uid]?.done;
    setStatus(uid, { done });
    closeSheet(); save();
    toast(done ? 'Marked done' : 'Moved back to open');
  },
  'hide-deadline': ({ uid }) => { setStatus(uid, { hidden: true }); closeSheet(); save(); toast('Hidden'); },
  'del-deadline': ({ uid }) => { state.manual = state.manual.filter((m) => m.uid !== uid); delete state.status[uid]; closeSheet(); save(); toast('Deleted'); },
  'study-done': ({ uid, min, start }) => {
    const st = state.status[uid] || {};
    setStatus(uid, { loggedMin: (st.loggedMin || 0) + Number(min) });
    const d = findDeadline(uid);
    const code = d && Courses.courseOf(`${d.course || ''} ${d.title}`);
    if (code) Courses.addLog({ course: code, start: Number(start) || Date.now() - Number(min) * MIN, min: Number(min), source: 'plan', note: d.title });
    save();
    toast(`Logged ${U.fmtDuration(Number(min))}`);
  },
  'toggle-task': ({ id }) => { const t = state.tasks.find((x) => x.id === id); if (t) { t.done = !t.done; save(); } },
  'del-task': ({ id }) => { state.tasks = state.tasks.filter((t) => t.id !== id); save(); },
  'add-class': ({ day }) => classForm({ day: Number(day) }),
  'edit-class': ({ id }) => { const c = state.classes.find((x) => x.id === id); if (c) classForm(c); },
  'del-class': ({ id }) => { state.classes = state.classes.filter((c) => c.id !== id); closeSheet(); save(); toast('Class deleted'); },
  'edit-event': ({ id }) => { const e = state.events.find((x) => x.id === id); if (e) eventForm(e); },
  'del-event': ({ id }) => { state.events = state.events.filter((e) => e.id !== id); closeSheet(); save(); toast('Event deleted'); },
  'add-feed': feedForm,
  'del-feed': ({ id }) => {
    if (!confirm('Remove this calendar? Its deadlines disappear from Paced.')) return;
    state.feeds = state.feeds.filter((f) => f.id !== id);
    delete state.feedEvents[id];
    save();
  },
  'enable-push': enablePush,
  'disable-push': async () => {
    try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); await sub?.unsubscribe(); } catch {}
    state.push = { enabled: false, subscription: null };
    try { await serverSync({ subscription: null }); } catch {}
    save(); toast('Notifications off');
  },
  'test-push': async () => {
    try {
      await serverSync();
      const res = await fetch(API + '/api/test-push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: state.deviceId }) });
      const j = await res.json();
      toast(res.ok ? 'Test sent. Check your notifications.' : j.error);
    } catch (e) { toast(e.message); }
  },
  'toggle-mail-alerts': () => { state.settings.mailAlerts = state.settings.mailAlerts === false; save(); },
  'toggle-reminder': ({ m }) => {
    m = Number(m);
    const r = state.settings.reminders;
    state.settings.reminders = r.includes(m) ? r.filter((x) => x !== m) : [...r, m].sort((a, b) => b - a);
    save();
  },
  export: () => {
    const blob = new Blob([JSON.stringify({ ...state, mail: undefined, chatKey: undefined, claudeKey: undefined }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `paced-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  import: () => $('#import-file').click(),
  demo: () => {
    if (!confirm('Replace your data with sample data? Download a backup first if you have real data.')) return;
    replaceState(demoState(state.deviceId));
    location.hash = '#today';
    toast('Sample data loaded');
  },
  reset: () => {
    if (!confirm('Erase all Paced data on this phone? This cannot be undone.')) return;
    if (state.push.enabled) serverSync({ delete: true }).catch(() => {});
    resetState();
    toast('Erased');
  },
  'mail-signin': () => Mail.signIn(state.deviceId),
  'mail-signout': async () => {
    if (!confirm('Disconnect your university mail from Paced?')) return;
    await Mail.signOut(state.deviceId);
    state.mail = { items: [], fetchedAt: 0, connected: false };
    save(); toast('Mail disconnected');
  },
  'mail-refresh': loadMail,
  'mail-filter': ({ v }) => { ui.mailFilter = v; render(); },
  'mail-to-deadline': ({ id }) => {
    const m = state.mail.items.find((x) => x.id === id);
    if (m) deadlineForm({ title: m.subject.slice(0, 140) });
  },
};

Object.assign(actions, Courses.actions, Focus.actions, Life.actions, Chat.actions);

const forms = {
  deadline: (f) => {
    const uid = f.get('uid');
    const estimateMin = Number(f.get('estimate'));
    const existingManual = state.manual.find((m) => m.uid === uid);
    if (uid && !existingManual) {
      setStatus(uid, { estimateMin });
    } else {
      const item = { uid: uid || 'manual-' + U.newId(), title: f.get('title').trim(), course: f.get('course').trim(), due: readDate(f, 'due', readTime(f, 'due')) };
      if (existingManual) Object.assign(existingManual, item); else state.manual.push(item);
      setStatus(item.uid, { estimateMin });
    }
    closeSheet(); save(); toast(uid ? 'Saved' : 'Deadline added');
  },
  class: (f) => {
    const c = { id: f.get('id') || U.newId(), course: f.get('course').trim(), type: f.get('type'), room: f.get('room').trim(), day: Number(f.get('day')), start: hhmm(readTime(f, 'start')), end: hhmm(readTime(f, 'end')) };
    if (U.hm(c.end) <= U.hm(c.start)) return toast('End time must be after start time');
    const i = state.classes.findIndex((x) => x.id === c.id);
    if (i >= 0) state.classes[i] = c; else state.classes.push(c);
    closeSheet(); save(); toast(i >= 0 ? 'Saved' : 'Class added');
  },
  event: (f) => {
    const e = { id: f.get('id') || U.newId(), title: f.get('title').trim(), location: f.get('location').trim(), start: readDate(f, 'day', readTime(f, 'start')), end: readDate(f, 'day', readTime(f, 'end')) };
    if (e.end <= e.start) return toast('End must be after start');
    const i = state.events.findIndex((x) => x.id === e.id);
    if (i >= 0) state.events[i] = e; else state.events.push(e);
    closeSheet(); save(); toast(i >= 0 ? 'Saved' : 'Event added');
  },
  exam: (f) => {
    const x = { id: f.get('id') || U.newId(), code: f.get('code').trim().toUpperCase().replace(/X$/, 'x'), name: f.get('name').trim(), room: f.get('room').trim(), start: readDate(f, 'day', readTime(f, 'start')), end: readDate(f, 'day', readTime(f, 'end')) };
    if (x.end <= x.start) return toast('End must be after start');
    const i = state.exams.findIndex((e) => e.id === x.id);
    if (i >= 0) state.exams[i] = x; else state.exams.push(x);
    setStatus('exam-' + x.id, { estimateMin: Number(f.get('estimate')) });
    closeSheet(); save(); toast(i >= 0 ? 'Saved' : 'Exam added');
  },
  'exam-import': (f) => {
    const { found, added } = importExams(f.get('text'));
    if (!found) return toast("Couldn't find any exams in that text. Each row needs a date like 28 Dec 2026, a course code and a time.");
    closeSheet(); save();
    toast(added ? `${added} exam${added > 1 ? 's' : ''} added` : 'Those exams are already in');
  },
  task: (f) => {
    state.tasks.push({ id: U.newId(), title: f.get('title').trim(), start: f.get('when') === 'set' ? readDate(f, 'day', readTime(f, 'start')) : null, durationMin: Number(f.get('durationMin')), done: false });
    closeSheet(); save(); toast('Task added');
  },
  feed: async (f) => {
    const url = f.get('url').trim();
    if (!/^https:\/\//.test(url)) return toast('Paste the full link starting with https://');
    const feed = { id: U.newId(), name: f.get('name').trim() || 'Calendar', url, lastFetched: 0, error: null };
    state.feeds.push(feed);
    closeSheet(); save();
    await refreshFeeds(true);
    if (feed.error) toast(feed.error);
  },
};

Object.assign(forms, Courses.forms, Focus.forms, Life.forms, Chat.forms);

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  e.stopPropagation();
  fn({ ...el.dataset }, el);
  Motion.just(el.dataset);
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  forms[form.dataset.form]?.(new FormData(form), form);
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (Courses.onFormChange(el)) return;
  if (el.id === 'import-file' && el.files[0]) {
    el.files[0].text().then((t) => {
      try {
        const data = JSON.parse(t);
        if (data.version !== 1) throw new Error();
        replaceState({ ...data, deviceId: state.deviceId, push: state.push, chatKey: state.chatKey, claudeKey: state.claudeKey });
        toast('Backup restored');
      } catch { toast("That file isn't a Paced backup"); }
    });
    return;
  }
  const key = el.dataset.setting;
  if (!key) return;
  const v = el.value;
  state.settings[key] = key === 'digestHour' ? (v === 'off' ? null : Number(v)) : /^\d+$/.test(v) ? Number(v) : v;
  save();
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

/* ----------------------------------------------------------------- boot */
onChange(() => { render(); scheduleServerSync(); });
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
  if (route() === 'ask') Chat.afterRender();
  if (route() === 'mail' && Date.now() - state.mail.fetchedAt > 5 * MIN) loadMail();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refreshFeeds(); render(); } });
setInterval(() => { if (document.visibilityState === 'visible' && !$('#sheet-root').classList.contains('is-open')) render(); }, 60 * 1000);

ctx.allDeadlines = allDeadlines;
ctx.plan = plan;

async function boot() {
  Focus.initFocus();
  Chat.initChat();
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    const res = await fetch(API + '/api/config', { signal: AbortSignal.timeout(8000) });
    if (res.ok) Object.assign(config, await res.json(), { reachable: true });
    else config.reachable = false;
  } catch { config.reachable = false; }
  const back = Mail.handleReturn();
  if (back?.status === 'ok') toast('Mail connected');
  else if (back) ui.mailError = back.msg || 'Microsoft sign-in failed';
  render();
  refreshFeeds();
  if (config.mail && (back?.status === 'ok' || route() === 'mail' || (state.mail.connected && Date.now() - state.mail.fetchedAt > 15 * MIN))) loadMail();
}
boot();
