import { withCors } from './lib/cors.mjs';
import { userStore, validDeviceId, json } from './lib/server.mjs';
import { accessTokenFor, inbox } from './lib/msgraph.mjs';

// POST { deviceId }             -> latest inbox (read-only)
// POST { deviceId, signOut: 1 } -> forget the Microsoft connection
export default withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const { deviceId, signOut } = await req.json().catch(() => ({}));
  if (!validDeviceId(deviceId)) return json({ error: 'Bad device id' }, 400);
  const store = userStore();
  const u = await store.get(deviceId, { type: 'json' });
  if (signOut) { if (u) { delete u.ms; await store.setJSON(deviceId, u); } return json({ ok: true }); }
  if (!u?.ms?.refresh) return json({ connected: false, expired: !!u?.ms?.expired, account: u?.ms?.account || null });
  try {
    const token = await accessTokenFor(u);
    const items = await inbox(token);
    await store.setJSON(deviceId, u);
    return json({ connected: true, account: u.ms.account, items });
  } catch (e) {
    await store.setJSON(deviceId, u);
    return json({ connected: !!u.ms?.refresh, expired: !!u.ms?.expired, account: u.ms?.account || null, error: e.message }, 502);
  }
});

export const config = { path: '/api/mail' };
