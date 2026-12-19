import { userStore, validDeviceId } from './lib/server.mjs';
import { exchangeCode, graph, inbox } from './lib/msgraph.mjs';

const back = (req, status, msg = '') => Response.redirect(new URL(`/?mail=${status}${msg ? '&msg=' + encodeURIComponent(msg) : ''}#mail`, req.url).toString(), 302);

// Microsoft sends you back here after sign-in.
export default async (req) => {
  const q = new URL(req.url).searchParams;
  if (q.get('error')) return back(req, 'error', q.get('error_description') || q.get('error'));
  const [device, nonce] = String(q.get('state') || '').split('.');
  if (!validDeviceId(device)) return back(req, 'error', 'Sign-in was interrupted. Try again.');
  const store = userStore();
  const u = await store.get(device, { type: 'json' });
  if (!u?.msNonce || u.msNonce.value !== nonce || Date.now() - u.msNonce.at > 15 * 60000) return back(req, 'error', 'Sign-in took too long. Try again.');
  try {
    const t = await exchangeCode(req, q.get('code'));
    const me = await graph(t.access_token, '/me?$select=displayName,mail,userPrincipalName');
    // Start the "new mail" clock now so the first check doesn't notify about old mail.
    const latest = await inbox(t.access_token, { top: 1 });
    u.ms = {
      refresh: t.refresh_token, access: t.access_token, expires: Date.now() + t.expires_in * 1000,
      account: { name: me.displayName, email: me.mail || me.userPrincipalName },
      lastSeen: latest[0]?.received || Date.now(),
    };
    delete u.msNonce;
    await store.setJSON(device, u);
    return back(req, 'ok');
  } catch (e) {
    return back(req, 'error', e.message);
  }
};

export const config = { path: '/api/ms/callback' };
