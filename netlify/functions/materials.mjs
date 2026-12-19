import { withCors } from './lib/cors.mjs';
import { toFile } from '@anthropic-ai/sdk';
import { json } from './lib/server.mjs';
import { isOwner } from './lib/owner.mjs';
import { claude, materials, saveMaterials } from './lib/claude.mjs';

// Course material for the Ask tab. Files go to the Claude Files API once and are
// referenced by id in each chat, so they never sit in the public repo.
const TYPES = {
  'application/pdf': 'document',
  'text/plain': 'document',
  'text/markdown': 'document',
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
};
const MAX = 5.5 * 1024 * 1024;

export default withCors(async (req) => {
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'Add ANTHROPIC_API_KEY in Netlify to use course material.' }, 503);
  if (!(await isOwner(req))) return json({ error: 'This device is not set up for Ask yet. Open Settings, then Ask.' }, 401);
  const url = new URL(req.url);
  const list = await materials();

  if (req.method === 'GET') {
    const course = url.searchParams.get('course');
    return json({ items: list.filter((m) => !course || m.course === course).map(({ fileId, ...m }) => m) });
  }

  if (req.method === 'POST') {
    const course = (req.headers.get('x-course') || '').slice(0, 20);
    const name = decodeURIComponent(req.headers.get('x-filename') || 'file').slice(0, 120);
    let type = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (type === '' || type === 'application/octet-stream') type = /\.md$/i.test(name) ? 'text/markdown' : /\.txt$/i.test(name) ? 'text/plain' : type;
    if (!course) return json({ error: 'Pick a course first.' }, 400);
    if (!TYPES[type]) return json({ error: 'Use a PDF, a text file or a photo (JPG, PNG, WebP).' }, 415);
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) return json({ error: 'That file is empty.' }, 400);
    if (buf.length > MAX) return json({ error: 'Files can be up to 5.5 MB. Split the PDF or export fewer pages.' }, 413);
    // The Files API takes text documents as text/plain.
    const uploadType = type === 'text/markdown' ? 'text/plain' : type;
    const file = await claude().files.upload({ file: await toFile(buf, name, { type: uploadType }) });
    const item = { id: file.id.slice(-12), fileId: file.id, course, name, type, kind: TYPES[type], size: buf.length, at: Date.now() };
    list.push(item);
    await saveMaterials(list);
    const { fileId, ...pub } = item;
    return json({ item: pub });
  }

  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    const item = list.find((m) => m.id === id);
    if (!item) return json({ error: 'Not found' }, 404);
    try { await claude().files.delete(item.fileId); } catch (e) { console.error('files.delete', e.status, e.message); }
    await saveMaterials(list.filter((m) => m.id !== id));
    return json({ ok: true });
  }

  return json({ error: 'Method not allowed' }, 405);
});

export const config = { path: '/api/materials' };
