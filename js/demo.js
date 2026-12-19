import { DAY, HOUR, startOfDay, newId } from './util.js';
import { DEFAULT_SETTINGS } from './store.js';

// Sample semester so you can try the app before connecting Moodle.
export function demoState(deviceId) {
  const today = startOfDay(Date.now()).getTime();
  const at = (days, h, m = 0) => today + days * DAY + h * HOUR + m * 60000;
  const cls = (course, type, room, day, start, end) => ({ id: newId(), course, type, room, day, start, end });
  const feedId = 'demo-feed';
  return {
    version: 1, deviceId, onboarded: true,
    feeds: [{ id: feedId, name: 'Moodle (sample)', url: 'https://e-learning.msa.edu.eg/calendar/export_execute.php?sample=1', lastFetched: Date.now(), error: null }],
    feedEvents: {
      [feedId]: [
        { uid: 'd1', kind: 'deadline', title: 'Problem Set 4: Recursion', course: 'CS101', due: at(1, 23, 59), url: 'https://e-learning.msa.edu.eg/' },
        { uid: 'd2', kind: 'deadline', title: 'Lab report: Projectile motion', course: 'PHY101', due: at(3, 12, 0) },
        { uid: 'd3', kind: 'deadline', title: 'Sheet 6: Graph theory', course: 'MTH201', due: at(5, 23, 59) },
        { uid: 'd4', kind: 'deadline', title: 'Integration quiz prep notes', course: 'MTH101', due: at(9, 9, 0) },
        { uid: 'd5', kind: 'deadline', title: 'Sheet 5: Proofs by induction', course: 'MTH201', due: at(-1, 23, 59) },
      ],
    },
    manual: [],
    status: { d1: { estimateMin: 180, loggedMin: 60 }, d2: { estimateMin: 240 }, d5: { done: true } },
    classes: [0, 1, 2, 3, 4, 5, 6].flatMap((d) => d === 5 ? [] : d % 2
      ? [cls('CS101', 'Lecture', 'Hall B', d, '09:00', '10:30'), cls('PHY101', 'Lab', 'Lab 3', d, '12:00', '14:00')]
      : [cls('MTH101', 'Lecture', 'Hall A', d, '10:00', '11:30'), cls('MTH201', 'Tutorial', 'Room 204', d, '13:00', '14:30')]),
    events: [{ id: newId(), title: 'Calculus quiz', location: 'Hall A', start: at(4, 11, 0), end: at(4, 12, 0) }],
    tasks: [
      { id: newId(), title: 'Print the physics lab sheet', start: null, durationMin: 15, done: false },
      { id: newId(), title: 'Email Dr. about the attendance', start: null, durationMin: 15, done: true },
    ],
    mail: { items: [], fetchedAt: 0 },
    settings: { ...DEFAULT_SETTINGS },
    push: { enabled: false, subscription: null },
  };
}
