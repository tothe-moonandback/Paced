import { withCors } from './lib/cors.mjs';
import { fetchFeed, json } from './lib/server.mjs';

// Proxies a calendar link so the browser can read it (Moodle sends no CORS headers).
export default withCors(async (req) => {
  const url = new URL(req.url).searchParams.get('url');
  if (!url) return json({ error: 'Missing url' }, 400);
  try {
    const events = await fetchFeed(url);
    return json({ events, fetchedAt: Date.now() });
  } catch (e) {
    return json({ error: e.message }, 400);
  }
});

export const config = { path: '/api/ics' };
