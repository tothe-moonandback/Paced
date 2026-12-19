import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planStudy, classOccurrences } from '../public/js/planner.js';

const H = 3600000;
// Local-time anchors: the planner works in the device's time zone.
const day0 = new Date(2026, 11, 19, 0, 0).getTime();
const at = (d, h, m = 0) => new Date(2026, 11, 19 + d, h, m).getTime();
const settings = { dayStart: '09:00', dayEnd: '23:00', blockMin: 60, breakMin: 10, maxStudyMin: 240, bufferMin: 60 };

test('study blocks never overlap busy time or each other', () => {
  const busy = [{ start: at(0, 10), end: at(0, 12) }, { start: at(1, 9), end: at(1, 17) }];
  const { blocks, warnings } = planStudy({
    now: at(0, 8), busy, settings,
    assignments: [
      { uid: 'a', title: 'A', due: at(2, 23, 59), estimateMin: 240 },
      { uid: 'b', title: 'B', due: at(1, 23, 59), estimateMin: 120 },
    ],
  });
  assert.equal(warnings.length, 0);
  const all = [...busy, ...blocks].sort((x, y) => x.start - y.start);
  for (let i = 1; i < all.length; i++) assert.ok(all[i].start >= all[i - 1].end, 'overlap');
  const mins = (uid) => blocks.filter((b) => b.uid === uid).reduce((s, b) => s + (b.end - b.start) / 60000, 0);
  assert.equal(mins('a'), 240);
  assert.equal(mins('b'), 120);
  for (const b of blocks) assert.ok(new Date(b.start).getHours() >= 9);
});

test('earliest deadline gets the earliest slot', () => {
  const { blocks } = planStudy({
    now: at(0, 8), busy: [], settings,
    assignments: [{ uid: 'late', title: 'L', due: at(5, 12), estimateMin: 60 }, { uid: 'soon', title: 'S', due: at(1, 12), estimateMin: 60 }],
  });
  assert.equal(blocks[0].uid, 'soon');
});

test('warns when there is not enough time', () => {
  const { warnings } = planStudy({
    now: at(0, 20), busy: [], settings,
    assignments: [{ uid: 'x', title: 'X', due: at(0, 23, 0), estimateMin: 300 }],
  });
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0].remainingMin > 0);
});

test('done and logged work are respected', () => {
  const { blocks } = planStudy({
    now: at(0, 8), busy: [], settings,
    assignments: [{ uid: 'd', due: at(2, 12), estimateMin: 120, done: true }, { uid: 'l', due: at(2, 12), estimateMin: 120, loggedMin: 90 }],
  });
  assert.equal(blocks.length, 1);
  assert.equal((blocks[0].end - blocks[0].start) / 60000, 30);
});

test('weekly classes expand on the right weekday', () => {
  const sat = new Date(2026, 11, 19).getDay(); // Saturday
  const occ = classOccurrences([{ id: 'c', course: 'CS101', day: sat, start: '09:00', end: '10:30' }], day0, day0 + 14 * 24 * H);
  assert.equal(occ.length, 2);
  assert.equal(new Date(occ[0].start).getHours(), 9);
  assert.equal(occ[0].end - occ[0].start, 1.5 * H);
});

test('no study block shorter than 30 minutes', () => {
  // 50-minute gap before a class, then free afternoon: the classic fragment trap.
  const busy = [{ start: at(1, 10), end: at(1, 11, 30) }];
  for (const est of [70, 110, 120, 130, 200]) {
    const { blocks } = planStudy({ now: at(0, 21), busy, settings, assignments: [{ uid: 'p', due: at(2, 23, 59), estimateMin: est }] });
    for (const b of blocks) assert.ok((b.end - b.start) / 60000 >= 30, `estimate ${est}: got ${(b.end - b.start) / 60000} min block`);
    assert.equal(blocks.reduce((s, b) => s + (b.end - b.start) / 60000, 0), est);
  }
});

test('exam revision waits until its window, but pulls earlier if time is short', () => {
  const exam = { uid: 'exam-1', due: at(10, 9), estimateMin: 240, notBefore: at(10, 9) - 4 * 24 * H };
  let { blocks } = planStudy({ now: at(0, 8), busy: [], settings, assignments: [exam] });
  assert.ok(blocks.length && blocks.every((b) => b.start >= exam.notBefore));
  // A window too small for the work: the planner goes earlier rather than giving up.
  const tight = { ...exam, estimateMin: 1800 };
  ({ blocks } = planStudy({ now: at(0, 8), busy: [], settings, assignments: [tight] }));
  assert.ok(blocks.some((b) => b.start < tight.notBefore));
  assert.equal(blocks.reduce((s, b) => s + (b.end - b.start) / 60000, 0), 1800);
});
