import { userStore, initPush, sendPush, fetchFeed } from './lib/server.mjs';
import { processUser } from './lib/notify.mjs';
import { accessTokenFor, inbox } from './lib/msgraph.mjs';

const fetchMail = async (u, since) => inbox(await accessTokenFor(u), { top: 25, since });

// Runs every hour: pulls each saved calendar and the inbox (if connected),
// sends new-deadline alerts, coursework email alerts, reminders and the morning digest.
export default async () => {
  if (!(await initPush())) { console.error('VAPID keys missing'); return; }
  const store = userStore();
  const { blobs } = await store.list();
  const now = Date.now();
  for (const { key } of blobs) {
    const u = await store.get(key, { type: 'json' });
    if (!u?.subscription) continue;
    try {
      const sent = await processUser(u, { now, fetchFeed, fetchMail, send: sendPush });
      u.lastCheck = now;
      await store.setJSON(key, u);
      if (sent.length) console.log(`${key}: sent ${sent.length}`);
    } catch (e) {
      console.error(`${key}: ${e.message}`);
    }
  }
};

export const config = { schedule: '@hourly' };
