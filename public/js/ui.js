// Shared UI pieces: icons, bottom sheets, toasts, form fields and 12-hour pickers.
import * as U from './util.js';

export const $ = (s, r = document) => r.querySelector(s);
const { esc } = U;

/* ---------------------------------------------------------------- icons */
export const I = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L6.8 5M3.5 12l1.2 1.2L6.8 11M3.5 18l1.2 1.2L6.8 17"/></svg>',
  week: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  study: '<svg viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/></svg>',
  ask: '<svg viewBox="0 0 24 24"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M9.5 9.2a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.3M12 14.6v.1"/></svg>',
  life: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7"/><path d="M12 10v3.5l2 1.5M10 3h4M12 3v3.5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M5 12h13M12.5 6l6 6-6 6"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v4h14v-4"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 15v4h14v-4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/></svg>',
};

/* --------------------------------------------------------------- sheets */
export function openSheet(title, body) {
  const root = $('#sheet-root');
  root.innerHTML = `
    <div class="backdrop" data-action="close-sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      <header><h2>${esc(title)}</h2><button class="icon-btn subtle" data-action="close-sheet" aria-label="Close">${I.close}</button></header>
      ${body}
    </div>`;
  root.classList.add('is-open');
  setTimeout(() => root.querySelector('input:not([type=hidden]), select, textarea')?.focus({ preventScroll: true }), 250);
}
export function closeSheet() {
  const root = $('#sheet-root');
  root.classList.remove('is-open');
  root.innerHTML = '';
}

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('is-on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('is-on'), 2600);
}

export const field = (label, input) => `<label class="field"><span>${label}</span>${input}</label>`;
export const group = (label, input) => `<div class="field" role="group" aria-label="${label}"><span>${label}</span>${input}</div>`;

/* 12-hour time pickers. Native time inputs follow the phone's 24-hour setting, these don't. */
export function timePicker(name, mins) {
  mins = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h24 = Math.floor(mins / 60), m = mins % 60, h12 = ((h24 + 11) % 12) + 1;
  const minutes = [...new Set([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, m])].sort((a, b) => a - b);
  return `<div class="tp">
    <select name="${name}_h" aria-label="Hour">${[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => `<option ${h === h12 ? 'selected' : ''}>${h}</option>`).join('')}</select>
    <b>:</b>
    <select name="${name}_m" aria-label="Minutes">${minutes.map((x) => `<option value="${x}" ${x === m ? 'selected' : ''}>${U.pad(x)}</option>`).join('')}</select>
    <select name="${name}_ap" aria-label="AM or PM"><option ${h24 < 12 ? 'selected' : ''}>AM</option><option ${h24 >= 12 ? 'selected' : ''}>PM</option></select>
  </div>`;
}
export function readTime(f, name) {
  let h = Number(f.get(name + '_h')) % 12;
  if (f.get(name + '_ap') === 'PM') h += 12;
  return h * 60 + Number(f.get(name + '_m'));
}
export const minsOf = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
export const hhmm = (mins) => `${U.pad(Math.floor(mins / 60))}:${U.pad(mins % 60)}`;
export const dateInput = (name, ms) => `<input name="${name}" type="date" required value="${U.toDateInput(ms)}">`;
export function readDate(f, name, mins = 0) {
  const [y, mo, d] = String(f.get(name)).split('-').map(Number);
  return new Date(y, mo - 1, d, Math.floor(mins / 60), mins % 60).getTime();
}
