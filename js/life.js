// Life tab: daily habits with streaks, and a monthly spending tracker in EGP.
import { state, save } from './store.js';
import * as U from './util.js';
import { I, openSheet, closeSheet, toast, field, dateInput, readDate } from './ui.js';

const { esc, DAY } = U;
export const ui = { seg: 'habits' };

const key = (ms) => U.toDateInput(ms);
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ORDER = [6, 0, 1, 2, 3, 4, 5];

/* ---------------------------------------------------------------- habits */
const isDue = (h, ms) => (h.days?.length ? h.days.includes(new Date(ms).getDay()) : true);
export const doneOn = (h, ms) => (state.habitLog[key(ms)] || []).includes(h.id);

/** Scheduled days in a row that were done, counting back from today (today counts once done). */
export function streak(h, now = Date.now()) {
  let n = 0;
  let d = U.startOfDay(now).getTime();
  if (isDue(h, d) && !doneOn(h, d)) d -= DAY; // today isn't over yet
  for (let i = 0; i < 400; i++, d -= DAY) {
    if (!isDue(h, d)) continue;
    if (doneOn(h, d)) n++; else break;
  }
  return n;
}

export const dueToday = () => state.habits.filter((h) => isDue(h, Date.now()));

export function habitChecklist(compact = false) {
  const list = dueToday();
  if (!list.length) return '';
  const now = Date.now();
  return `<ul class="checklist habits">${list.map((h) => {
    const done = doneOn(h, now), s = streak(h, now);
    return `<li class="${done ? 'is-done' : ''}">
      <button class="tick" data-action="habit-toggle" data-id="${h.id}" aria-label="${done ? 'Undo' : 'Done today'}">${done ? I.check : ''}</button>
      <span>${esc(h.name)}</span>${s ? `<em class="streak" title="${s} in a row">${s}<small>${s === 1 ? 'day' : 'days'}</small></em>` : ''}
      ${compact ? '' : `<button class="icon-btn subtle" data-action="habit-edit" data-id="${h.id}" aria-label="Edit habit">${I.settings}</button>`}
    </li>`;
  }).join('')}</ul>`;
}

const SUGGEST = ['Sleep before 1 AM', 'Workout', 'Drink 2 liters of water', 'Read 20 minutes', 'Review today\'s lectures', 'No phone for the first 30 minutes'];

function renderHabits() {
  const now = Date.now();
  const days = Array.from({ length: 7 }, (_, i) => U.startOfDay(now - (6 - i) * DAY).getTime());
  const all = state.habits.map((h) => `
    <div class="habit-row">
      <button class="cell-btn" data-action="habit-edit" data-id="${h.id}"><b>${esc(h.name)}</b><span class="muted small">${h.days?.length && h.days.length < 7 ? ORDER.filter((d) => h.days.includes(d)).map((d) => DAY_SHORT[d]).join(', ') : 'Every day'}</span></button>
      <div class="dots">${days.map((d) => `<i class="${!isDue(h, d) ? 'off' : doneOn(h, d) ? 'on' : ''}" title="${U.fmtDate(d)}"></i>`).join('')}</div>
      <b class="streak-n">${streak(h, now)}</b>
    </div>`).join('');
  return `
    <section class="block-section">
      <h3 class="section-title">Today</h3>
      ${habitChecklist() || `<p class="muted small">${state.habits.length ? 'Nothing scheduled today.' : 'Pick a habit to start a streak.'}</p>`}
    </section>
    ${state.habits.length ? `<section class="block-section"><h3 class="section-title">Last 7 days<span>streak</span></h3>${all}</section>` : ''}
    <section class="block-section">
      ${state.habits.length < 3 ? `<div class="chips">${SUGGEST.filter((s) => !state.habits.some((h) => h.name === s)).map((s) => `<button class="chip" data-action="habit-quick" data-name="${esc(s)}">${I.plus}${esc(s)}</button>`).join('')}</div>` : ''}
      <button class="btn btn-ghost" data-action="habit-new">New habit</button>
    </section>`;
}

function habitForm(h = {}) {
  const days = h.days?.length ? h.days : [0, 1, 2, 3, 4, 5, 6];
  openSheet(h.id ? 'Edit habit' : 'New habit', `
    <form data-form="habit">
      <input type="hidden" name="id" value="${h.id || ''}">
      ${field('Habit', `<input name="name" required maxlength="60" value="${esc(h.name || '')}" placeholder="Workout">`)}
      <div class="field"><span>Days</span><div class="chips">${ORDER.map((d) => `<label class="chip"><input type="checkbox" name="days" value="${d}" ${days.includes(d) ? 'checked' : ''}>${DAY_SHORT[d]}</label>`).join('')}</div></div>
      <button class="btn" type="submit">${h.id ? 'Save' : 'Add habit'}</button>
      ${h.id ? `<button class="btn btn-danger" type="button" data-action="habit-del" data-id="${h.id}">Delete habit</button>` : ''}
    </form>`);
}

/* ----------------------------------------------------------------- money */
export const CATS = ['Food', 'Coffee', 'Transport', 'Uni', 'Going out', 'Gaming', 'Shopping', 'Bills', 'Other'];
const egp = (n) => `${Math.round(n).toLocaleString('en-US')} EGP`;
const monthStart = (ms = Date.now()) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
const nextMonth = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); };

export function monthSummary(now = Date.now()) {
  const from = monthStart(now), to = nextMonth(from);
  const items = state.spend.filter((s) => s.at >= from && s.at < to);
  const total = items.reduce((s, x) => s + x.amount, 0);
  const byCat = CATS.map((c) => [c, items.filter((x) => x.cat === c).reduce((s, x) => s + x.amount, 0)]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const daysLeft = Math.max(1, Math.round((to - U.startOfDay(now).getTime()) / DAY));
  const budget = state.settings.budget || 0;
  return { items, total, byCat, daysLeft, budget, left: budget - total, perDay: budget ? (budget - total) / daysLeft : 0 };
}

function renderMoney() {
  const now = Date.now();
  const m = monthSummary(now);
  const max = Math.max(1, ...m.byCat.map(([, v]) => v));
  const recent = [...state.spend].sort((a, b) => b.at - a.at).slice(0, 25);
  const month = new Date(now).toLocaleDateString('en-GB', { month: 'long' });
  return `
    <section class="money-head">
      <p class="hero-label">${month} spending</p>
      <p class="money-total">${egp(m.total)}</p>
      ${m.budget ? `
        <div class="bar ${m.left < 0 ? 'is-over' : ''}"><i style="width:${Math.min(100, (m.total / m.budget) * 100)}%"></i></div>
        <p class="muted small">${m.left >= 0 ? `${egp(m.left)} left of ${egp(m.budget)}. That's <b>${egp(m.perDay)} a day</b> for the next ${m.daysLeft} days.` : `${egp(-m.left)} over your ${egp(m.budget)} budget.`}</p>`
        : '<button class="link-btn" data-action="budget-set">Set a monthly budget</button>'}
    </section>
    <button class="btn" data-action="spend-new">${I.plus}Add spending</button>
    ${m.byCat.length ? `<section class="block-section"><h3 class="section-title">By category</h3>
      ${m.byCat.map(([c, v]) => `<div class="cat-row"><span>${c}</span><div class="bar"><i style="width:${(v / max) * 100}%"></i></div><b>${egp(v)}</b></div>`).join('')}</section>` : ''}
    <section class="block-section">
      <h3 class="section-title">Recent</h3>
      ${recent.length ? recent.map((s) => `
        <button class="event-row spend-row" data-action="spend-edit" data-id="${s.id}">
          <b>${egp(s.amount)}</b><span>${esc(s.cat)}${s.note ? `, ${esc(s.note)}` : ''}</span><time>${U.fmtDate(s.at)}</time>
        </button>`).join('') : '<p class="muted small">Log what you spend as you go. It takes two taps.</p>'}
      ${m.budget ? '<button class="link-btn" data-action="budget-set">Change budget</button>' : ''}
    </section>`;
}

export function spendForm(s = {}) {
  const cat = s.cat || 'Food';
  openSheet(s.id ? 'Edit spending' : 'Add spending', `
    <form data-form="spend">
      <input type="hidden" name="id" value="${s.id || ''}">
      ${field('Amount (EGP)', `<input name="amount" required inputmode="decimal" pattern="[0-9]+([.,][0-9]+)?" value="${s.amount ?? ''}" placeholder="120" autocomplete="off">`)}
      <div class="field"><span>Category</span><div class="chips">${CATS.map((c) => `<label class="chip"><input type="radio" name="cat" value="${c}" ${c === cat ? 'checked' : ''}>${c}</label>`).join('')}</div></div>
      <div class="grid2">
        ${field('Note', `<input name="note" maxlength="60" value="${esc(s.note || '')}" placeholder="Optional">`)}
        ${field('Day', dateInput('day', s.at || Date.now()))}
      </div>
      <button class="btn" type="submit">${s.id ? 'Save' : 'Add'}</button>
      ${s.id ? `<button class="btn btn-danger" type="button" data-action="spend-del" data-id="${s.id}">Delete</button>` : ''}
    </form>`);
}

/* ---------------------------------------------------------------- render */
export function renderLife() {
  const tab = (v, label) => `<button role="tab" aria-selected="${ui.seg === v}" data-action="life-seg" data-v="${v}">${label}</button>`;
  return `
    <header class="top"><div><h1>Life</h1><p class="muted small">${ui.seg === 'habits' ? 'Small things, every day.' : 'Where your money goes this month.'}</p></div></header>
    <div class="segmented" role="tablist">${tab('habits', 'Habits')}${tab('money', 'Money')}</div>
    ${ui.seg === 'habits' ? renderHabits() : renderMoney()}`;
}

export const actions = {
  'life-seg': ({ v }) => { ui.seg = v; save(); },
  'habit-new': () => habitForm(),
  'habit-quick': ({ name }) => { state.habits.push({ id: U.newId(), name, days: [] }); save(); toast('Habit added'); },
  'habit-edit': ({ id }) => { const h = state.habits.find((x) => x.id === id); if (h) habitForm(h); },
  'habit-del': ({ id }) => { state.habits = state.habits.filter((h) => h.id !== id); closeSheet(); save(); },
  'habit-toggle': ({ id }) => {
    const k = key(Date.now());
    const day = state.habitLog[k] || [];
    state.habitLog[k] = day.includes(id) ? day.filter((x) => x !== id) : [...day, id];
    save();
    const h = state.habits.find((x) => x.id === id);
    if (h && doneOn(h, Date.now())) { const s = streak(h); if (s > 1) toast(`${s} in a row`); }
  },
  'spend-new': () => spendForm(),
  'spend-edit': ({ id }) => { const s = state.spend.find((x) => x.id === id); if (s) spendForm(s); },
  'spend-del': ({ id }) => { state.spend = state.spend.filter((s) => s.id !== id); closeSheet(); save(); toast('Deleted'); },
  'budget-set': () => openSheet('Monthly budget', `
    <form data-form="budget">
      ${field('Budget for the month (EGP)', `<input name="budget" inputmode="numeric" pattern="[0-9]*" value="${state.settings.budget || ''}" placeholder="3000">`)}
      <p class="muted small">Leave it empty to turn the budget off.</p>
      <button class="btn" type="submit">Save</button>
    </form>`),
};

export const forms = {
  habit: (f) => {
    const days = f.getAll('days').map(Number);
    const h = { id: f.get('id') || U.newId(), name: f.get('name').trim(), days: days.length === 7 ? [] : days };
    if (!days.length) return toast('Pick at least one day');
    const i = state.habits.findIndex((x) => x.id === h.id);
    if (i >= 0) state.habits[i] = h; else state.habits.push(h);
    closeSheet(); save(); toast(i >= 0 ? 'Saved' : 'Habit added');
  },
  spend: (f) => {
    const amount = Number(String(f.get('amount')).replace(',', '.'));
    if (!(amount > 0)) return toast('Enter an amount');
    const id = f.get('id');
    const old = state.spend.find((x) => x.id === id);
    const keepTime = old && U.toDateInput(old.at) === f.get('day');
    const at = keepTime ? old.at : (f.get('day') === U.toDateInput(Date.now()) ? Date.now() : readDate(f, 'day', 12 * 60));
    const s = { id: id || U.newId(), amount, cat: f.get('cat') || 'Other', note: f.get('note').trim(), at };
    if (old) Object.assign(old, s); else state.spend.push(s);
    closeSheet(); save(); toast(old ? 'Saved' : `${egp(amount)} added`);
  },
  budget: (f) => { state.settings.budget = Number(f.get('budget')) || 0; closeSheet(); save(); },
};
