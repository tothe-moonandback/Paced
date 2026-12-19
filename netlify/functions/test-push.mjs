import { withCors } from './lib/cors.mjs';
import { userStore, initPush, sendPush, validDeviceId, json } from './lib/server.mjs';

export default withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!(await initPush())) return json({ error: 'VAPID keys are not set in Netlify environment variables.' }, 500);
  const { deviceId } = await req.json().catch(() => ({}));
  if (!validDeviceId(deviceId)) return json({ error: 'Bad device id' }, 400);
  const u = await userStore().get(deviceId, { type: 'json' });
  if (!u?.subscription) return json({ error: 'No subscription saved for this device. Turn notifications on again.' }, 404);
  const r = await sendPush(u.subscription, { title: 'Paced is connected', body: 'Reminders for your deadlines will show up like this.', url: '/' });
  return r === true ? json({ ok: true }) : json({ error: 'Push service rejected the message.' }, 502);
});

export const config = { path: '/api/test-push' };
