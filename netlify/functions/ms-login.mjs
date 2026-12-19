import { userStore, validDeviceId, json } from './lib/server.mjs';
import { authorizeUrl, msConfigured } from './lib/msgraph.mjs';

// Starts Microsoft sign-in for this device.
export default async (req) => {
  if (!msConfigured()) return json({ error: 'MS_CLIENT_ID and MS_CLIENT_SECRET are not set in Netlify.' }, 500);
  const device = new URL(req.url).searchParams.get('device');
  if (!validDeviceId(device)) return json({ error: 'Bad device id' }, 400);
  const nonce = crypto.randomUUID();
  const store = userStore();
  const u = (await store.get(device, { type: 'json' })) || {};
  u.msNonce = { value: nonce, at: Date.now() };
  await store.setJSON(device, u);
  return Response.redirect(authorizeUrl(req, `${device}.${nonce}`), 302);
};

export const config = { path: '/api/ms/login' };
