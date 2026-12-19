// Focus timer: counts down a study session for a course, keeps the screen on,
// and logs the minutes to that course when it ends.
import { state, save } from './store.js';
import * as U from './util.js';
import { $, I, openSheet, closeSheet, toast, field } from './ui.js';
import { addLog, findCourse } from './courses.js';

const { esc, MIN } = U;
let wakeLock = null;
let tick = null;

const running = () => state.focus;
function elapsedMs(f = running(), now = Date.now()) {
  if (!f) return 0;
  const end = f.pausedAt || now;
  return Math.max(0, end - f.startedAt - (f.pausedMs || 0));
}
const leftMs = (f = running()) => Math.max(0, f.plannedMin * MIN - elapsedMs(f));
const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${U.pad(s % 60)}`; };

async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

function chime() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = [660, 880, 990][i];
      g.gain.setValueAtTime(0.0001, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.35);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.4);
    });
  } catch {}
}

async function notify(title, body) {
  try {
    if (Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification(title, { body, icon: '/icons/icon-192.png', tag: 'paced-focus' });
  } catch {}
}

/* ---------------------------------------------------------------- views */
function pickerBody(preset = {}) {
  const course = preset.course || state.courses[0]?.code;
  const c = findCourse(course);
  const lengths = [15, 25, 45, 50, 60, 90];
  return `
    <form data-form="focus">
      <input type="hidden" name="uid" value="${esc(preset.uid || '')}">
      ${field('Course', `<select name="course" data-topics-for="focus-topic">${state.courses.map((x) => `<option value="${esc(x.code)}" ${x.code === course ? 'selected' : ''}>${esc(x.code)}, ${esc(x.name)}</option>`).join('')}</select>`)}
      ${field('Topic', `<select name="topicId" id="focus-topic"><option value="">No topic</option>${(c?.topics || []).filter((t) => t.status !== 'done').map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</select>`)}
      <div class="field"><span>Length</span><div class="chips">${lengths.map((m) => `
        <label class="chip"><input type="radio" name="min" value="${m}" ${m === (preset.min || state.settings.focusMin) ? 'checked' : ''}>${m} min</label>`).join('')}</div></div>
      <button class="btn" type="submit">${I.play}Start</button>
    </form>`;
}

function timerBody() {
  const f = running();
  const c = findCourse(f.course);
  const t = c?.topics.find((x) => x.id === f.topicId);
  const pct = Math.min(100, (elapsedMs(f) / (f.plannedMin * MIN)) * 100);
  return `
    <div class="focus ${f.mode === 'break' ? 'is-break' : ''}">
      <p class="focus-what">${f.mode === 'break' ? 'Break' : esc(f.course)}${t ? `<span>${esc(t.title)}</span>` : ''}</p>
      <div class="focus-ring" style="--p:${pct}"><b id="focus-clock">${clock(leftMs(f))}</b><span>${f.pausedAt ? 'Paused' : f.mode === 'break' ? 'Stand up, drink water' : `of ${f.plannedMin} min`}</span></div>
      <div class="btn-row center">
        <button class="btn btn-ghost" data-action="focus-pause">${f.pausedAt ? 'Resume' : 'Pause'}</button>
        <button class="btn btn-ghost" data-action="focus-plus">+5 min</button>
        <button class="btn ${f.mode === 'break' ? '' : 'btn-danger'}" data-action="focus-stop">${f.mode === 'break' ? 'End break' : 'Stop'}</button>
      </div>
      <p class="muted small center">Keep Paced open and the screen stays on. iPhone can't ring when Paced is closed, so check back when the time is up.</p>
    </div>`;
}

export function openFocus(preset) {
  if (running()) openSheet('Focus', timerBody());
  else openSheet('Focus session', pickerBody(preset));
}

/** Floating pill above the dock while a session runs. */
function updatePill() {
  const pill = $('#focus-pill');
  const f = running();
  if (!pill) return;
  if (!f) { pill.hidden = true; return; }
  pill.hidden = false;
  pill.innerHTML = `${I.timer}<b>${clock(leftMs(f))}</b><span>${f.mode === 'break' ? 'Break' : esc(f.course)}${f.pausedAt ? ', paused' : ''}</span>`;
}

function loop() {
  const f = running();
  if (!f) { clearInterval(tick); tick = null; updatePill(); return; }
  if (!f.pausedAt && leftMs(f) <= 0) return finish(true);
  const el = $('#focus-clock');
  if (el) {
    el.textContent = clock(leftMs(f));
    el.parentElement.style.setProperty('--p', Math.min(100, (elapsedMs(f) / (f.plannedMin * MIN)) * 100));
  }
  updatePill();
}

function startLoop() {
  if (!tick) tick = setInterval(loop, 1000);
  keepAwake(true);
  loop();
}

function begin(f) {
  state.focus = { pausedAt: null, pausedMs: 0, startedAt: Date.now(), ...f };
  save();
  startLoop();
  openSheet('Focus', timerBody());
}

function finish(completed) {
  const f = running();
  if (!f) return;
  const min = Math.round(elapsedMs(f) / MIN);
  state.focus = null;
  if (f.mode === 'focus' && min >= 1) {
    addLog({ course: f.course, topicId: f.topicId, start: f.startedAt, min, source: 'focus', uid: f.uid || undefined });
    if (f.uid) state.status[f.uid] = { ...(state.status[f.uid] || {}), loggedMin: (state.status[f.uid]?.loggedMin || 0) + min };
  }
  save();
  keepAwake(false);
  if (completed) {
    chime();
    if (f.mode === 'focus') {
      notify('Focus done', `${min} min of ${f.course} logged. Take a break.`);
      const brk = state.settings.breakMin2 || 5;
      openSheet('Nice work', `
        <div class="focus-done">
          <p><b>${U.fmtDuration(min)}</b> of ${esc(f.course)} logged.</p>
          <div class="btn-row center">
            <button class="btn" data-action="focus-break" data-min="${brk}">Take a ${brk} min break</button>
            <button class="btn btn-ghost" data-action="focus-again" data-course="${esc(f.course)}" data-topic="${f.topicId || ''}" data-min="${f.plannedMin}">Another round</button>
          </div>
        </div>`);
    } else {
      notify('Break over', 'Back to it.');
      openSheet('Break over', `<div class="focus-done"><p>Ready for the next round?</p><div class="btn-row center"><button class="btn" data-action="focus-pick">Start focus</button><button class="btn btn-ghost" data-action="close-sheet">Done for now</button></div></div>`);
    }
  } else {
    closeSheet();
    if (f.mode === 'focus') toast(min >= 1 ? `Logged ${U.fmtDuration(min)}` : 'Stopped. Under a minute, nothing logged.');
  }
}

export const actions = {
  'focus-pick': () => openFocus(),
  'focus-open': () => openFocus(),
  'focus-start': ({ course, uid, min }) => openFocus({ course, uid, min: min ? Number(min) : undefined }),
  'focus-pause': () => {
    const f = running(); if (!f) return;
    if (f.pausedAt) { f.pausedMs += Date.now() - f.pausedAt; f.pausedAt = null; keepAwake(true); }
    else { f.pausedAt = Date.now(); keepAwake(false); }
    save(); openSheet('Focus', timerBody());
  },
  'focus-plus': () => { const f = running(); if (f) { f.plannedMin += 5; save(); loop(); } },
  'focus-stop': () => finish(false),
  'focus-break': ({ min }) => begin({ mode: 'break', course: null, topicId: null, plannedMin: Number(min) }),
  'focus-again': ({ course, topic, min }) => begin({ mode: 'focus', course, topicId: topic || null, plannedMin: Number(min) }),
};

export const forms = {
  focus: (f) => {
    const min = Number(f.get('min')) || state.settings.focusMin;
    state.settings.focusMin = min;
    begin({ mode: 'focus', course: f.get('course'), topicId: f.get('topicId') || null, uid: f.get('uid') || null, plannedMin: min });
  },
};

export function initFocus() {
  if (!$('#focus-pill')) {
    const b = Object.assign(document.createElement('button'), { id: 'focus-pill', className: 'focus-pill', hidden: true });
    b.dataset.action = 'focus-open';
    document.body.append(b);
  }
  if (running()) startLoop();
  document.addEventListener('visibilitychange', () => { if (running() && document.visibilityState === 'visible') { keepAwake(!running().pausedAt); loop(); } });
}
