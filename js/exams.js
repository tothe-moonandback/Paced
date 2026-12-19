// Turns an exam timetable copied from Student Zone (or typed by hand) into exams.
// Copying a web table gives tabs, new lines or both, so we split on dates
// instead of trusting the layout.

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const DATE_RE = /(\d{1,2})[\s/-]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?[\s/-]+(\d{4})/gi;
const CODE_RE = /\b([A-Z]{2,4}[_ -]?\d{3}[A-Za-z]?)\b/;
const TIME_RE = /(\d{1,2})[:.](\d{2})\s*(am|pm)?/gi;
const pad = (n) => String(n).padStart(2, '0');

function to24(h, m, ap) {
  h = Number(h);
  if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
  else if (h >= 1 && h <= 7) h += 12; // "3:15" with no am/pm on an exam timetable means afternoon
  return `${pad(h)}:${pad(m)}`;
}

/** Returns [{ code, name, date: 'YYYY-MM-DD', start: 'HH:MM', end: 'HH:MM' }] */
export function parseExamTable(text) {
  const src = String(text).replace(/\u00a0/g, ' ');
  const hits = [...src.matchAll(DATE_RE)];
  const out = [];
  hits.forEach((m, i) => {
    const seg = src.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : undefined);
    const code = CODE_RE.exec(seg);
    const times = [...seg.matchAll(TIME_RE)];
    if (!code || !times.length) return;
    const afterCode = seg.slice(code.index + code[0].length, times[0].index);
    const name = afterCode.replace(/[\t\r\n|\\]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
    const start = to24(times[0][1], times[0][2], times[0][3]);
    let end = times[1] ? to24(times[1][1], times[1][2], times[1][3]) : null;
    if (!end || end <= start) end = `${pad(Math.min(23, Number(start.slice(0, 2)) + 3))}:${start.slice(3)}`;
    out.push({
      code: code[1].replace(/[ -]/, '_').toUpperCase().replace(/X$/, 'x'),
      name,
      date: `${m[3]}-${pad(month + 1)}-${pad(m[1])}`,
      start, end,
    });
  });
  return out;
}
