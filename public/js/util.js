export const MIN = 60000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const pad = (n) => String(n).padStart(2, '0');
export const hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };

export function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function atMinutes(day, mins) { const x = startOfDay(day); x.setMinutes(mins); return x; }
export const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();

/** Always 12-hour: "9 AM", "2:30 PM". */
export function fmtTime(d) {
  const x = new Date(d);
  const h = x.getHours(), m = x.getMinutes();
  return `${((h + 11) % 12) + 1}${m ? ':' + pad(m) : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
/** "8:45 to 11:45 AM", "11 AM to 1 PM" */
export function fmtRange(a, b) {
  const s = fmtTime(a), e = fmtTime(b);
  return s.slice(-2) === e.slice(-2) ? `${s.slice(0, -3)} to ${e}` : `${s} to ${e}`;
}
export const toDateInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtLongDate = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function fmtDue(ms, now = Date.now()) {
  const d = new Date(ms);
  if (sameDay(d, now)) return `Today, ${fmtTime(d)}`;
  if (sameDay(d, now + DAY)) return `Tomorrow, ${fmtTime(d)}`;
  return `${fmtDate(d)}, ${fmtTime(d)}`;
}

/** "3d 4h", "5h 20m", "12m" */
export function span(ms) {
  ms = Math.abs(ms);
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / MIN);
  if (d > 0) return h ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m ? `${h}h ${m}m` : `${h}h`;
  return `${Math.max(m, 1)}m`;
}

export function fmtDuration(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (s) => (s ? new Date(s).getTime() : null);

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
