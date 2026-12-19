import { userStore, initPush, sendPush, fetchFeed } from './lib/server.mjs';
import { processUser } from './lib/notify.mjs';

// Runs every hour: pulls each saved calendar, sends new-deadline alerts,
// reminders and the morning digest.
export default async () => {
  if (!initPush()) { console.error('VAPID keys missing'); return; }
  const store = userStore();
  const { blobs } = await store.list();
  const now = Date.now();
  for (const { key } of blobs) {
    const u = await store.get(key, { type: 'json' });
    if (!u?.subscription) continue;
    try {
      const sent = await processUser(u, { now, fetchFeed, send: sendPush });
      u.lastCheck = now;
      await store.setJSON(key, u);
      if (sent.length) console.log(`${key}: sent ${sent.length}`);
    } catch (e) {
      console.error(`${key}: ${e.message}`);
    }
  }
};

export const config = { schedule: '@hourly' };
