import { MIN, DAY, hm, startOfDay, addDays, atMinutes } from './util.js';

/** Expand weekly classes into concrete time blocks in [from, to). */
export function classOccurrences(classes, from, to) {
  const out = [];
  for (let d = startOfDay(from); d.getTime() < to; d = addDays(d, 1)) {
    for (const c of classes) {
      if (Number(c.day) !== d.getDay()) continue;
      out.push({
        kind: 'class', id: c.id, title: c.course, sub: [c.type, c.room].filter(Boolean).join(', '),
        start: atMinutes(d, hm(c.start)).getTime(), end: atMinutes(d, hm(c.end)).getTime(),
      });
    }
  }
  return out;
}

const roundUp = (ms, step) => Math.ceil(ms / step) * step;

function freeSlots(day, occupied, s0, e0, gapMin) {
  let s = s0, e = e0;
  if (e <= s) return [];
  const busy = occupied
    .filter((b) => b.end + gapMin * MIN > s && b.start - gapMin * MIN < e)
    .map((b) => ({ start: b.start - gapMin * MIN, end: b.end + gapMin * MIN }))
    .sort((a, b) => a.start - b.start);
  const slots = [];
  let cursor = s;
  for (const b of busy) {
    if (b.start > cursor) slots.push({ start: cursor, end: Math.min(b.start, e) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= e) break;
  }
  if (cursor < e) slots.push({ start: cursor, end: e });
  return slots.filter((x) => x.end > x.start);
}

/**
 * Earliest-deadline-first planner. Puts study blocks into free time before each deadline.
 * Pass 0 spreads work (one block per assignment per day); pass 1 fills the rest.
 */
export function planStudy({ now, assignments, busy, settings = {}, horizonDays = 14 }) {
  const {
    dayStart = '09:00', dayEnd = '23:00', blockMin = 60, breakMin = 10,
    maxStudyMin = 240, bufferMin = 60, minBlockMin = 30,
  } = settings;
  const blocks = [];
  const warnings = [];
  const usedPerDay = new Map();
  const occupied = busy.map((b) => ({ start: b.start, end: b.end }));
  const earliest = roundUp(now + 10 * MIN, 15 * MIN);
  const horizonEnd = startOfDay(now).getTime() + horizonDays * DAY;

  const todo = assignments
    .filter((a) => !a.done && a.due > now)
    .sort((a, b) => a.due - b.due);

  for (const a of todo) {
    let remaining = Math.max(0, (a.estimateMin ?? 120) - (a.loggedMin || 0));
    const deadline = a.due - bufferMin * MIN;
    // Passes: 0 spreads one block a day, 1 fills, 2 ignores notBefore if time ran short.
    for (let pass = 0; pass < 3 && remaining > 0; pass++) {
      const from = pass < 2 && a.notBefore ? Math.max(now, a.notBefore) : now;
      if (pass === 2 && !(a.notBefore > now)) break;
      for (let d = startOfDay(from); d.getTime() < Math.min(deadline, horizonEnd) && remaining > 0; d = addDays(d, 1)) {
        const key = d.getTime();
        let used = usedPerDay.get(key) || 0;
        if (used >= maxStudyMin) continue;
        const s0 = Math.max(atMinutes(d, hm(dayStart)).getTime(), earliest, pass < 2 && a.notBefore ? a.notBefore : 0);
        const e0 = Math.min(atMinutes(d, hm(dayEnd)).getTime(), deadline);
        let placedToday = 0;
        // Prefer slots that fit a full block; short gaps are a fallback.
        const want = Math.min(blockMin, remaining);
        const slots = freeSlots(d, occupied, s0, e0, breakMin);
        const ordered = [...slots.filter((x) => x.end - x.start >= want * MIN), ...slots.filter((x) => x.end - x.start < want * MIN)];
        for (const slot of ordered) {
          // Fill the slot block by block, with a break between blocks.
          let cursor = slot.start;
          while (remaining > 0 && used < maxStudyMin && !(pass === 0 && placedToday > 0)) {
            const room = Math.min(maxStudyMin - used, (slot.end - cursor) / MIN);
            let len = Math.min(blockMin, remaining, room);
            // Never leave a leftover shorter than a minimum block.
            const rest = remaining - len;
            if (rest > 0 && rest < minBlockMin) {
              if (room >= remaining) len = remaining;
              else if (len - (minBlockMin - rest) >= minBlockMin) len -= minBlockMin - rest;
            }
            if (len < Math.min(minBlockMin, remaining)) break;
            const block = { kind: 'study', uid: a.uid, title: a.title, course: a.course, start: cursor, end: cursor + len * MIN };
            blocks.push(block);
            occupied.push(block);
            remaining -= len; used += len; placedToday++;
            cursor = block.end + breakMin * MIN;
          }
          if (remaining <= 0 || used >= maxStudyMin || (pass === 0 && placedToday > 0)) break;
        }
        usedPerDay.set(key, used);
      }
    }
    if (remaining > 0) warnings.push({ uid: a.uid, title: a.title, due: a.due, remainingMin: Math.round(remaining) });
  }
  blocks.sort((x, y) => x.start - y.start);
  return { blocks, warnings };
}
