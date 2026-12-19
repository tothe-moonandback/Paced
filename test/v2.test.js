import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildXlsx } from '../public/js/xlsx.js';
import { md } from '../public/js/md.js';
import { state } from '../public/js/store.js';
import { parseTopics, weekStart, courseOf, minsBetween } from '../public/js/courses.js';
import { streak, monthSummary } from '../public/js/life.js';
import { buildRequest } from '../netlify/functions/lib/chatreq.mjs';

/** Reads a store-only zip back into { name: text }. */
function unzip(buf) {
  const files = {};
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 0;
  while (dv.getUint32(p, true) === 0x04034b50) {
    const size = dv.getUint32(p + 18, true), nlen = dv.getUint16(p + 26, true), xlen = dv.getUint16(p + 28, true);
    const name = new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nlen));
    files[name] = new TextDecoder().decode(buf.subarray(p + 30 + nlen + xlen, p + 30 + nlen + xlen + size));
    p += 30 + nlen + xlen + size;
  }
  return files;
}

test('xlsx has a workbook, one sheet per entry, escaped text and numbers', () => {
  const out = buildXlsx([{ name: 'Overview', rows: [['A & <b>', 2.5]] }, { name: 'CS101x', rows: [['عربي']] }]);
  const f = unzip(out);
  assert.ok(f['[Content_Types].xml'] && f['xl/workbook.xml'] && f['xl/styles.xml']);
  assert.match(f['xl/workbook.xml'], /name="Overview".*name="CS101x"/);
  assert.match(f['xl/worksheets/sheet1.xml'], /A &amp; &lt;b&gt;/);
  assert.match(f['xl/worksheets/sheet1.xml'], /<v>2.5<\/v>/);
  assert.match(f['xl/worksheets/sheet2.xml'], /عربي/);
});

test('xlsx sheet names are cleaned and unique', () => {
  const f = unzip(buildXlsx([{ name: 'A/B', rows: [] }, { name: 'a b', rows: [] }]));
  assert.match(f['xl/workbook.xml'], /name="A B".*name="a b 2"/);
});

test('markdown escapes HTML from the model', () => {
  const html = md('**Bold** and <img src=x onerror=alert(1)>\n\n- one\n- two\n\n```js\n<script>\n```');
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script>'));
  assert.match(html, /<b>Bold<\/b>/);
  assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
});

test('topic lists lose bullets and numbers', () => {
  assert.deepEqual(parseTopics('1. Limits\n- Derivatives\n• Chain rule\n\n**Integrals**\nb) Series'), ['Limits', 'Derivatives', 'Chain rule', 'Integrals', 'Series']);
});

test('weeks start on Saturday', () => {
  const wed = new Date(2026, 11, 23, 15).getTime(); // Wed 23 Dec 2026
  assert.equal(new Date(weekStart(wed)).getDay(), 6);
  assert.equal(new Date(weekStart(wed)).getDate(), 19);
  const sat = new Date(2026, 11, 19, 1).getTime();
  assert.equal(new Date(weekStart(sat)).getDate(), 19);
});

test('course matching ignores case, underscores and the trailing x', () => {
  assert.equal(courseOf('CS101 Assignment 3'), 'CS101x');
  assert.equal(courseOf('eng101 essay'), 'ENG_101');
  assert.equal(courseOf('Lab report'), null);
  state.studyLog = [{ course: 'MTH100', start: 1000, min: 30 }, { course: 'MTH100', start: 5000, min: 45 }];
  assert.equal(minsBetween('MTH100', 0, 2000), 30);
});

test('habit streaks count scheduled days and skip unscheduled ones', () => {
  const now = new Date(2026, 11, 19, 20).getTime(); // Saturday
  const k = (d) => { const x = new Date(2026, 11, d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const daily = { id: 'a', days: [] };
  const weekdays = { id: 'b', days: [0, 1, 2, 3, 4] }; // Sun to Thu
  state.habitLog = { [k(16)]: ['a', 'b'], [k(17)]: ['a', 'b'], [k(18)]: ['a'], [k(19)]: [] };
  assert.equal(streak(daily, now), 3, 'today not done yet still keeps the streak');
  assert.equal(streak(weekdays, now), 2, 'Fri and Sat are not scheduled');
  state.habitLog[k(19)] = ['a'];
  assert.equal(streak(daily, now), 4);
});

test('money summary works out what is left per day', () => {
  const now = new Date(2026, 11, 22, 10).getTime(); // 22 Dec, 10 days left including today
  state.settings.budget = 3000;
  state.spend = [{ amount: 500, cat: 'Food', at: new Date(2026, 11, 3).getTime() }, { amount: 100, cat: 'Coffee', at: new Date(2026, 11, 20).getTime() }, { amount: 999, cat: 'Food', at: new Date(2026, 10, 30).getTime() }];
  const m = monthSummary(now);
  assert.equal(m.total, 600);
  assert.equal(m.daysLeft, 10);
  assert.equal(m.perDay, 240);
  assert.deepEqual(m.byCat, [['Food', 500], ['Coffee', 100]]);
});

test('chat request: files first and cached, context only on the last turn, fallback on', () => {
  const body = { context: 'Exam in 5 days', messages: [{ role: 'assistant', text: 'stray' }, { role: 'user', text: 'Explain limits' }, { role: 'assistant', text: 'A limit is...' }, { role: 'user', text: 'Quiz me' }] };
  const files = [{ kind: 'document', fileId: 'file_1', name: 'Week 1.pdf' }, { kind: 'image', fileId: 'file_2', name: 'board.jpg' }];
  const p = buildRequest(body, files, { model: 'claude-opus-5-5', fallback: true });
  assert.equal(p.messages.length, 3);
  assert.equal(p.messages[0].role, 'user');
  assert.equal(p.messages[0].content[0].source.file_id, 'file_1');
  assert.deepEqual(p.messages[0].content[1].cache_control, { type: 'ephemeral' });
  assert.equal(p.messages[0].content[2].text, 'Explain limits');
  assert.match(p.messages[2].content, /^\[Context\]\nExam in 5 days/);
  assert.equal(p.fallbacks, 'default');
  assert.deepEqual(p.thinking, { type: 'adaptive' });
  assert.equal(p.output_config.effort, 'medium');
  assert.equal(buildRequest({ messages: [{ role: 'assistant', text: 'hi' }] }, [], { model: 'x' }), null);
  assert.equal(buildRequest(body, [], { model: 'claude-haiku-5-5', fallback: false }).fallbacks, undefined);
});

test('CORS: GitHub Pages origin is allowed, others are not', async () => {
  const { withCors } = await import('../netlify/functions/lib/cors.mjs');
  const h = withCors(async () => Response.json({ ok: true }));
  const gh = { origin: 'https://tothe-moonandback.github.io' };
  const pre = await h(new Request('https://x/api/chat', { method: 'OPTIONS', headers: gh }));
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /x-paced-key/);
  const res = await h(new Request('https://x/api/config', { headers: gh }));
  assert.equal(res.headers.get('access-control-allow-origin'), gh.origin);
  assert.deepEqual(await res.json(), { ok: true });
  const evil = await h(new Request('https://x/api/config', { headers: { origin: 'https://evil.example' } }));
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  assert.equal((await h(new Request('https://x/api/chat', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }))).status, 403);
});
