// University mail, read-only. Sign-in happens on Microsoft's own page and the
// server keeps the connection so it can check for coursework emails every hour.
// Paced only has Mail.Read: it cannot send, delete or move anything.

import { API } from './api.js';

const post = (body) => fetch(API + '/api/mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function signIn(deviceId) {
  location.assign(API + `/api/ms/login?device=${encodeURIComponent(deviceId)}`);
}

export async function signOut(deviceId) {
  await post({ deviceId, signOut: true }).catch(() => {});
}

/** { connected, expired, account, items, error } */
export async function fetchMail(deviceId) {
  const res = await post({ deviceId });
  const j = await res.json().catch(() => ({}));
  if (!res.ok && !('connected' in j)) throw new Error(j.error || `Mail failed (${res.status})`);
  return j;
}

/** Reads ?mail=ok|error after Microsoft sends you back. */
export function handleReturn() {
  const q = new URLSearchParams(location.search);
  if (!q.has('mail')) return null;
  const r = { status: q.get('mail'), msg: q.get('msg') || '' };
  history.replaceState(null, '', location.pathname + location.hash);
  return r;
}
