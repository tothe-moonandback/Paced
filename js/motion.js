// Motion. The screen is re-rendered on every change, so animations only run
// when you arrive on a screen (enter) or on the thing you just tapped (just);
// a plain re-render stays still.
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Staggered rise for the blocks of a screen you just opened, plus number count-ups. */
export function enter(view) {
  if (reduce()) return;
  view.classList.remove('is-entering');
  [...view.children].slice(0, 14).forEach((el, i) => el.style.setProperty('--i', i));
  void view.offsetWidth; // restart the animation
  view.classList.add('is-entering');
  clearTimeout(enter.t);
  enter.t = setTimeout(() => view.classList.remove('is-entering'), 1100);
  view.querySelectorAll('[data-count], .countdown .n').forEach(countUp);
}

/** Counts a number up from 0 to what's written in the element. */
export function countUp(el) {
  const m = /^(\D*)([\d,]+(?:\.\d+)?)(.*)$/s.exec(el.textContent);
  if (!m) return;
  const target = Number(m[2].replace(/,/g, ''));
  if (!(target > 0)) return;
  const decimals = (m[2].split('.')[1] || '').length;
  const fmt = (v) => m[1] + (m[2].includes(',') ? Math.round(v).toLocaleString('en-US') : v.toFixed(decimals)) + m[3];
  const t0 = performance.now(), dur = 650;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    el.textContent = fmt(target * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(step);
}

/** After an action re-renders the screen, give the element that was tapped a small pop. */
export function just(dataset) {
  if (reduce()) return;
  const keys = ['action', 'id', 'uid', 'code', 'v', 'day', 'm'].filter((k) => dataset[k] !== undefined);
  const sel = keys.map((k) => `[data-${k}="${CSS.escape(dataset[k])}"]`).join('');
  requestAnimationFrame(() => {
    const el = document.querySelector('#view ' + sel);
    if (!el) return;
    el.classList.remove('just'); void el.offsetWidth; el.classList.add('just');
    // a ticked row slides a little too
    el.closest('li, .dl, .row, tr')?.classList.add('just-row');
  });
}

/** Bounce the dock icon for the tab you moved to. */
export function bumpTab(a) {
  if (!a || reduce()) return;
  a.classList.remove('bump'); void a.offsetWidth; a.classList.add('bump');
}
