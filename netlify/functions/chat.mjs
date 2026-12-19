import { withCors } from './lib/cors.mjs';
import { json } from './lib/server.mjs';
import { isOwner } from './lib/owner.mjs';
import { claude, materials, MODEL, usesFallback } from './lib/claude.mjs';
import { buildRequest, SENTINEL } from '../../public/js/chatreq.js';

export default withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'Ask needs a Claude API key. Add ANTHROPIC_API_KEY in Netlify, then redeploy.' }, 503);
  if (!(await isOwner(req))) return json({ error: 'This device is not set up for Ask yet. Open Settings, then Ask.' }, 401);

  const body = await req.json().catch(() => null);
  const course = typeof body?.course === 'string' ? body.course : '';
  const files = course ? (await materials()).filter((m) => m.course === course) : [];
  const params = buildRequest(body, files, { model: MODEL, fallback: usesFallback() });
  if (!params) return json({ error: 'Nothing to answer.' }, 400);

  const stream = claude().beta.messages.stream(params);
  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      stream.on('text', (t) => controller.enqueue(enc.encode(t)));
      try {
        const final = await stream.finalMessage();
        const u = final.usage || {};
        controller.enqueue(enc.encode(SENTINEL + JSON.stringify({
          stop: final.stop_reason,
          model: final.model,
          usage: { in: u.input_tokens, out: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens },
        })));
      } catch (e) {
        console.error('chat', e.status, e.message);
        const msg = e.status === 401 ? 'The Claude API key in Netlify is wrong.'
          : e.status === 429 ? 'Claude is rate limited right now. Try again in a minute.'
          : e.status === 400 && /file/i.test(e.message) ? 'One of the course files is gone from Claude. Remove it in the course page and upload it again.'
          : /credit|billing/i.test(e.message) ? 'Your Claude API account is out of credit.'
          : 'Claude did not answer. Try again.';
        controller.enqueue(enc.encode(SENTINEL + JSON.stringify({ error: msg })));
      }
      controller.close();
    },
    cancel() { stream.abort(); },
  });
  return new Response(out, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
});

export const config = { path: '/api/chat' };
