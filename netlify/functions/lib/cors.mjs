// Lets the copy of the app on GitHub Pages call these functions from another origin.
const ORIGINS = ['https://tothe-moonandback.github.io', ...(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)];

export function withCors(handler) {
  return async (req, ctx) => {
    const origin = req.headers.get('origin');
    const allowed = origin && ORIGINS.includes(origin);
    const extra = allowed ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-paced-key, x-course, x-filename',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: extra });
    const res = await handler(req, ctx);
    if (!allowed) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
