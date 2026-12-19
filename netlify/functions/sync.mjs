import { withCors } from './lib/cors.mjs';
import { userStore, allowedFeed, validDeviceId, json } from './lib/server.mjs';

// Stores what the hourly checker needs: push subscription, feed links,
// finished items, manual deadlines and reminder settings. Nothing else.
export default withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const text = await req.text();
  if (text.length > 200_000) return json({ error: 'Too large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'Bad JSON' }, 400); }
  if (!validDeviceId(body.deviceId)) return json({ error: 'Bad device id' }, 400);

  const store = userStore();
  if (body.delete) { await store.delete(body.deviceId); return json({ ok: true, deleted: true }); }

  const prev = (await store.get(body.deviceId, { type: 'json' })) || {};
  const next = {
    ...prev,
    subscription: 'subscription' in body ? body.subscription : prev.subscription ?? null,
    feeds: (body.feeds || []).filter(allowedFeed).slice(0, 10),
    done: (body.done || []).map(String).slice(-2000),
    manual: (body.manual || []).slice(0, 300).map((m) => ({ uid: String(m.uid), title: String(m.title).slice(0, 200), course: String(m.course || '').slice(0, 80), due: Number(m.due) })).filter((m) => m.due > 0),
    settings: {
      reminders: (body.settings?.reminders || [1440, 180]).map(Number).filter((n) => n > 0 && n <= 20160).slice(0, 5),
      digestHour: body.settings?.digestHour === null ? null : Number(body.settings?.digestHour ?? 8),
      mailAlerts: body.settings?.mailAlerts !== false,
    },
    updatedAt: Date.now(),
  };
  await store.setJSON(body.deviceId, next);
  return json({ ok: true, lastError: next.lastError || null });
});

export const config = { path: '/api/sync' };
