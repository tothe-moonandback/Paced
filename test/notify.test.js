import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processUser } from '../netlify/functions/lib/notify.mjs';

const H = 3600000;
const now = Date.UTC(2026, 11, 19, 10, 0); // 12:00 Cairo

function run(u, events, t = now) {
  const sent = [];
  return processUser(u, { now: t, fetchFeed: async () => events, send: async (_s, m) => { sent.push(m); return true; } }).then(() => sent);
}

const base = () => ({ subscription: { endpoint: 'x' }, feeds: ['https://e-learning.msa.edu.eg/x'], settings: { reminders: [1440, 180], digestHour: 8 } });

test('first run records existing deadlines without spamming', async () => {
  const u = base();
  const sent = await run(u, [{ uid: 'a', kind: 'deadline', title: 'A', due: now + 5 * 24 * H }]);
  assert.equal(sent.length, 0);
  assert.deepEqual(u.seen, ['a']);
});

test('new assignment triggers a notification once', async () => {
  const u = { ...base(), seen: [] };
  const ev = [{ uid: 'b', kind: 'deadline', title: 'Lab report', course: 'PHY101', due: now + 5 * 24 * H }];
  assert.equal((await run(u, ev)).length, 1);
  assert.equal((await run(u, ev, now + H)).length, 0);
});

test('reminders fire at 24h and 3h, never twice, skip done', async () => {
  const u = { ...base(), seen: ['c', 'd'], done: ['d'] };
  const ev = [
    { uid: 'c', kind: 'deadline', title: 'C', due: now + 23.5 * H },
    { uid: 'd', kind: 'deadline', title: 'D', due: now + 23.5 * H },
  ];
  let sent = await run(u, ev);
  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /left/);
  assert.equal((await run(u, ev, now + H)).length, 0);
  sent = await run(u, ev, now + 21 * H);
  assert.equal(sent.length, 1, '3h reminder');
});

test('late-added deadline gets only the closest reminder', async () => {
  const u = { ...base(), seen: ['e'] };
  const sent = await run(u, [{ uid: 'e', kind: 'deadline', title: 'E', due: now + 2.5 * H }]);
  assert.equal(sent.length, 1);
});

test('morning digest at 8am Cairo, once a day', async () => {
  const u = { ...base(), seen: ['f'] };
  const eight = Date.UTC(2026, 11, 19, 6, 10); // 08:10 Cairo
  const ev = [{ uid: 'f', kind: 'deadline', title: 'F', due: eight + 3 * 24 * H }];
  const sent = await run(u, ev, eight);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].tag, 'digest');
  assert.equal((await run(u, ev, eight + 20 * 60000)).length, 0);
});

test('expired subscription is dropped', async () => {
  const u = { ...base(), seen: [] };
  await processUser(u, { now, fetchFeed: async () => [{ uid: 'g', kind: 'deadline', title: 'G', due: now + 48 * H }], send: async () => 'gone' });
  assert.equal(u.subscription, null);
});

test('coursework emails since the last check are pushed, others ignored', async () => {
  const u = { ...base(), seen: [], ms: { refresh: 'r', lastSeen: now - 2 * H } };
  const mail = [
    { id: 'm1', subject: 'Assignment 3 posted', from: 'Dr. Sara', preview: 'Deadline is Sunday', received: now - H, school: true },
    { id: 'm2', subject: 'Club meeting', from: 'Student Union', preview: 'Pizza', received: now - 0.5 * H, school: false },
    { id: 'm0', subject: 'Old quiz', from: 'Dr. X', preview: '', received: now - 3 * H, school: true },
  ];
  const sent = [];
  await processUser(u, { now, fetchFeed: async () => [], fetchMail: async () => mail, send: async (_s, m) => { sent.push(m); return true; } });
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /Dr. Sara: Assignment 3/);
  assert.equal(sent[0].url, '/#mail');
  assert.equal(u.ms.lastSeen, now - 0.5 * H);
  sent.length = 0;
  await processUser(u, { now: now + H, fetchFeed: async () => [], fetchMail: async () => mail, send: async (_s, m) => { sent.push(m); return true; } });
  assert.equal(sent.length, 0, 'no repeats');
});

test('mail alerts can be turned off', async () => {
  const u = { ...base(), seen: [], settings: { reminders: [], mailAlerts: false }, ms: { refresh: 'r', lastSeen: 0 } };
  const sent = [];
  await processUser(u, { now, fetchFeed: async () => [], fetchMail: async () => [{ id: 'a', subject: 'Quiz', from: 'x', preview: '', received: now, school: true }], send: async (_s, m) => { sent.push(m); return true; } });
  assert.equal(sent.length, 0);
});
