// Minimal iCalendar (RFC 5545) reader, tuned for Moodle calendar exports.
// Shared by the browser and the Netlify functions, so no DOM APIs here.

const DEFAULT_TZ = 'Africa/Cairo';

const unescapeText = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

function tzOffsetMs(utcMs, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}

export function zonedToUtc(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo, d, h, mi, s);
  const first = guess - tzOffsetMs(guess, tz);
  return guess - tzOffsetMs(first, tz);
}

function validTz(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

export function parseICSDate(value, params = {}, defaultTz = DEFAULT_TZ) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value).trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '0', z] = m;
  if (h === undefined) {
    // All-day item: treat as due at the end of that day.
    return { ms: zonedToUtc(+y, mo - 1, +d, 23, 59, 0, defaultTz), allDay: true };
  }
  if (z) return { ms: Date.UTC(+y, mo - 1, +d, +h, +mi, +s), allDay: false };
  const tz = params.TZID && validTz(params.TZID) ? params.TZID : defaultTz;
  return { ms: zonedToUtc(+y, mo - 1, +d, +h, +mi, +s, tz), allDay: false };
}

function parseLine(line) {
  const idx = line.indexOf(':');
  if (idx < 0) return null;
  const [name, ...rawParams] = line.slice(0, idx).split(';');
  const params = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: line.slice(idx + 1) };
}

export function parseICSRaw(text) {
  const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    const p = parseLine(line);
    if (p && !cur[p.name]) cur[p.name] = p;
  }
  return out;
}

const DEADLINE_RE = /\b(is due|due|deadline|closes|close|submission|should be completed)\b/i;
const OPENS_RE = /\b(opens|starts)\b/i;
const TITLE_SUFFIX_RE = /\s+(is due( to be graded)?|closes|should be completed|is due for submission)\s*$/i;

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function normalizeEvent(raw, defaultTz = DEFAULT_TZ) {
  if (!raw.DTSTART) return null;
  const start = parseICSDate(raw.DTSTART.value, raw.DTSTART.params, defaultTz);
  if (!start) return null;
  const end = raw.DTEND ? parseICSDate(raw.DTEND.value, raw.DTEND.params, defaultTz) : null;
  const summary = raw.SUMMARY ? unescapeText(raw.SUMMARY.value) : 'Untitled';
  const description = raw.DESCRIPTION ? unescapeText(raw.DESCRIPTION.value) : '';
  const course = raw.CATEGORIES ? unescapeText(raw.CATEGORIES.value).split(',')[0].trim() : '';
  const url = raw.URL ? raw.URL.value.trim() : '';
  const pointInTime = !end || end.ms === start.ms;
  const isDeadline = !OPENS_RE.test(summary) && (DEADLINE_RE.test(summary) || pointInTime);
  const uid = raw.UID ? raw.UID.value.trim() : 'gen-' + hash(summary + raw.DTSTART.value);
  const base = { uid, title: summary.replace(TITLE_SUFFIX_RE, '').trim() || summary, rawTitle: summary, course, description: description.slice(0, 600), url };
  if (isDeadline) return { ...base, kind: 'deadline', due: start.ms };
  return { ...base, kind: 'event', start: start.ms, end: end && end.ms > start.ms ? end.ms : start.ms + 60 * 60000, allDay: start.allDay };
}

export function parseICS(text, defaultTz = DEFAULT_TZ) {
  return parseICSRaw(text).map((r) => normalizeEvent(r, defaultTz)).filter(Boolean);
}
