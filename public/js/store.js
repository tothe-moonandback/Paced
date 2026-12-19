import { newId } from './util.js';
import { PRESET_COURSES } from './preset-exams.js';

const KEY = 'paced:v1';

export const DEFAULT_SETTINGS = {
  dayStart: '09:00', dayEnd: '23:00', blockMin: 60, breakMin: 10, maxStudyMin: 240,
  bufferMin: 60, defaultEstimate: 120, examPrep: 600, examWindowDays: 7, reminders: [1440, 180], digestHour: 8,
  weeklyTargetMin: 240, focusMin: 25, breakMin2: 5, budget: 0,
};

const defaultCourses = () => PRESET_COURSES.map((c) => ({ ...c, topics: [], targetMin: null }));

function fresh() {
  return {
    version: 1, deviceId: newId(),
    feeds: [],        // { id, name, url, lastFetched, error }
    feedEvents: {},   // feedId -> normalized events
    manual: [],       // manual deadlines { uid, title, course, due, url }
    status: {},       // uid -> { done, estimateMin, loggedMin, hidden }
    classes: [],      // { id, course, type, room, day, start, end }
    events: [],       // { id, title, location, start, end }
    tasks: [],        // { id, title, start?, durationMin, done }
    exams: [],        // { id, code, name, room, start, end }
    dismissed: [],    // preset suggestions you said no to
    mail: { items: [], fetchedAt: 0, connected: false },
    settings: { ...DEFAULT_SETTINGS },
    push: { enabled: false, subscription: null },
    onboarded: false,
    courses: defaultCourses(), // { code, name, targetMin, topics: [{ id, title, status }] }
    studyLog: [],     // { id, course, start, min, topicId, note, source }
    focus: null,      // running timer { course, topicId, uid, mode, startedAt, plannedMin, pausedAt, pausedMs }
    habits: [],       // { id, name, days: [0-6] }
    habitLog: {},     // 'YYYY-MM-DD' -> [habitId]
    spend: [],        // { id, amount, cat, note, at }
    chats: {},        // course code or 'general' -> [{ role, text, at }]
    chatKey: null,    // owner key for the Ask tab on this device
    claudeKey: null,  // your own Claude API key, when Ask talks to Claude directly
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.version === 1) {
      const base = fresh();
      return { ...base, ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings }, mail: s.mail || base.mail };
    }
  } catch {}
  return fresh();
}

export let state = load();
const listeners = new Set();

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  for (const fn of listeners) fn(state);
}
export const onChange = (fn) => listeners.add(fn);

export function replaceState(next) {
  state = { ...fresh(), ...next, settings: { ...DEFAULT_SETTINGS, ...(next.settings || {}) } };
  save();
}
export function resetState() { state = fresh(); save(); }

export function setStatus(uid, patch) {
  state.status[uid] = { ...(state.status[uid] || {}), ...patch };
}
