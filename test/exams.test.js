import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExamTable } from '../public/js/exams.js';

const TABS = `Exam Day	Course ID	Course Name	Start Time	End Time
Monday, 28 Dec, 2026	ENG_101	English for academic purposes	12:15 \\	15:15
Saturday, 2 Jan, 2027	MTH103	Discrete Mathematics	08:45 \\	11:45
Thursday, 14 Jan, 2027	CS101x	Fundamentals Of Computing I	08:45 \\	12:45`;

const LINES = `Exam Day
Course ID
Monday, 18 Jan, 2027
PHY103x
Fundamentals Of Electronics
08:45 \\
11:45
Tuesday, 5 Jan, 2027
MTH100
Calculus
08:45 \\
11:45`;

test('parses a tab-separated copy', () => {
  const ex = parseExamTable(TABS);
  assert.equal(ex.length, 3);
  assert.deepEqual(ex[0], { code: 'ENG_101', name: 'English for academic purposes', date: '2026-12-28', start: '12:15', end: '15:15' });
  assert.deepEqual(ex[2], { code: 'CS101x', name: 'Fundamentals Of Computing I', date: '2027-01-14', start: '08:45', end: '12:45' });
});

test('parses one-cell-per-line copies', () => {
  const ex = parseExamTable(LINES);
  assert.equal(ex.length, 2);
  assert.equal(ex[0].code, 'PHY103x');
  assert.equal(ex[0].name, 'Fundamentals Of Electronics');
  assert.equal(ex[1].date, '2027-01-05');
});

test('12-hour times and missing end', () => {
  const [e] = parseExamTable('Sun 3 Jan 2027 CS102 Data Structures 1:30 pm');
  assert.equal(e.start, '13:30');
  assert.equal(e.end, '16:30');
});
