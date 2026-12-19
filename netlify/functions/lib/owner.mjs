import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { configStore } from './server.mjs';

// The Ask tab spends money on the site owner's Claude key, so it only answers
// requests that carry the owner key. The first device to set it up gets the key;
// other devices are added by pasting it in Settings.
const sha = (s) => createHash('sha256').update(String(s)).digest();

export async function claimOwner() {
  const store = configStore();
  if (await store.get('owner')) return null;
  const key = randomBytes(24).toString('base64url');
  await store.set('owner', sha(key).toString('hex'));
  return key;
}

export async function isOwner(req) {
  const key = req.headers.get('x-paced-key');
  if (!key || key.length > 100) return false;
  const stored = await configStore().get('owner');
  if (!stored) return false;
  const a = Buffer.from(stored, 'hex');
  const b = sha(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
