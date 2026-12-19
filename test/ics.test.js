import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseICS, parseICSDate } from '../public/js/ics.js';

const MOODLE = [
  'BEGIN:VCALENDAR', 'METHOD:PUBLISH', 'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2024100700//EN', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:4521@e-learning.msa.edu.eg', 'SUMMARY:Problem Set 4 is due',
  'DESCRIPTION:Submit a PDF\\, one file only.\\nLate work loses 10%.', 'CLASS:PUBLIC', 'LAST-MODIFIED:20261201T100000Z',
  'DTSTAMP:20261219T100000Z', 'DTSTART:20261220T215900Z', 'DTEND:20261220T215900Z', 'CATEGORIES:CS101',
  'URL:https://e-learning.msa.edu.eg/mod/assign/view.php?id=99', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:4522@e-learning.msa.edu.eg', 'SUMMARY:Quiz 2 opens', 'DTSTART:20261221T080000Z', 'DTEND:20261221T080000Z', 'CATEGORIES:MTH101', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:4523@e-learning.msa.edu.eg', 'SUMMARY:Revision session with a very long title that Moodle w',
  ' raps onto the next line', 'DTSTART;TZID=Africa/Cairo:20261222T140000', 'DTEND;TZID=Africa/Cairo:20261222T160000', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('parses a Moodle export into deadlines and events', () => {
  const ev = parseICS(MOODLE);
  assert.equal(ev.length, 3);
  const [due, opens, session] = ev;
  assert.equal(due.kind, 'deadline');
  assert.equal(due.title, 'Problem Set 4');
  assert.equal(due.course, 'CS101');
  assert.equal(due.due, Date.UTC(2026, 11, 20, 21, 59));
  assert.match(due.description, /one file only\.\nLate/);
  assert.equal(due.uid, '4521@e-learning.msa.edu.eg');
  assert.equal(opens.kind, 'event', '"opens" is not a deadline');
  assert.equal(session.kind, 'event');
  assert.equal(session.title, 'Revision session with a very long title that Moodle wraps onto the next line');
  // 14:00 Cairo in December is UTC+2
  assert.equal(session.start, Date.UTC(2026, 11, 22, 12, 0));
  assert.equal(session.end - session.start, 2 * 3600000);
});

test('Cairo summer time is handled', () => {
  // Egypt uses UTC+3 in summer
  assert.equal(parseICSDate('20260715T120000', { TZID: 'Africa/Cairo' }).ms, Date.UTC(2026, 6, 15, 9, 0));
});

test('all-day dates count as end of day', () => {
  const r = parseICSDate('20261225');
  assert.equal(r.allDay, true);
  assert.equal(r.ms, Date.UTC(2026, 11, 25, 21, 59));
});

test('garbage in, nothing out', () => {
  assert.deepEqual(parseICS('<html>login</html>'), []);
});
