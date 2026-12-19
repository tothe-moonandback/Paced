import { withCors } from './lib/cors.mjs';
import { json } from './lib/server.mjs';
import { claimOwner, isOwner } from './lib/owner.mjs';

// POST {action:'claim'} makes the owner key once. POST {action:'check'} with the
// x-paced-key header tells a device whether its key is right.
export default withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const { action } = await req.json().catch(() => ({}));
  if (action === 'claim') {
    const key = await claimOwner();
    if (!key) return json({ error: 'Ask is already set up on another device. Copy the key from Settings there and paste it here.' }, 409);
    return json({ key });
  }
  if (action === 'check') return json({ ok: await isOwner(req) });
  return json({ error: 'Unknown action' }, 400);
});

export const config = { path: '/api/owner' };
