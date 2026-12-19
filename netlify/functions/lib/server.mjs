import { getStore } from '@netlify/blobs';
import webpush from 'web-push';
import { parseICS } from '../../../public/js/ics.js';

export const userStore = () => getStore('paced-users');

const DEFAULT_HOSTS = ['e-learning.msa.edu.eg', 'outlook.office365.com', 'outlook.live.com', 'calendar.google.com'];

export function allowedFeed(raw) {
  let u;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const extra = (process.env.ALLOWED_FEED_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return [...DEFAULT_HOSTS, ...extra].includes(u.hostname.toLowerCase());
}

export async function fetchFeed(url) {
  if (!allowedFeed(url)) throw new Error('This calendar host is not allowed. Add it to ALLOWED_FEED_HOSTS in Netlify.');
  const res = await fetch(url, { headers: { 'User-Agent': 'Paced/1.0 (+calendar sync)', Accept: 'text/calendar,*/*' }, redirect: 'follow' });
  if (!res.ok) throw new Error(`Calendar link returned HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('That link did not return a calendar. Copy the URL again from Moodle (it may have expired).');
  return parseICS(text);
}

export const configStore = () => getStore('paced-config');

// VAPID keys: use the env vars if set, otherwise make a pair once and keep it in Blobs,
// so push works on a fresh deploy with nothing to configure.
let vapid = null;
export async function getVapid() {
  if (vapid) return vapid;
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
    vapid = { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY };
  } else {
    const store = configStore();
    vapid = await store.get('vapid', { type: 'json' });
    if (!vapid) {
      vapid = webpush.generateVAPIDKeys();
      await store.setJSON('vapid', vapid);
    }
  }
  return vapid;
}

let pushReady = false;
export async function initPush() {
  if (pushReady) return true;
  const { publicKey, privateKey } = await getVapid();
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:paced@example.com', publicKey, privateKey);
  pushReady = true;
  return true;
}

export async function sendPush(subscription, payload) {
  if (!subscription) return false;
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), { TTL: 6 * 3600 });
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) return 'gone';
    console.error('push failed', e.statusCode, e.body);
    return false;
  }
}

export const validDeviceId = (id) => typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id);
export const json = (data, status = 200) => Response.json(data, { status });
