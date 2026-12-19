import { withCors } from './lib/cors.mjs';
import { json, getVapid } from './lib/server.mjs';

// Public, non-secret settings the web app needs at start.
export default withCors(async () => {
  let publicKey = null;
  try { publicKey = (await getVapid()).publicKey; } catch (e) { console.error('vapid', e.message); }
  return json({
    publicKey,
    mail: !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET),
    chat: !!process.env.ANTHROPIC_API_KEY,
  });
});

export const config = { path: '/api/config' };
