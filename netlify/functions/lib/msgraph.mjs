// Microsoft sign-in (server side) and read-only mail access.
// Scopes: Mail.Read (read only, cannot send/delete/move), User.Read, offline_access.
import { toItem } from '../../../public/js/mailfilter.js';

const AUTH = 'https://login.microsoftonline.com/organizations/oauth2/v2.0';
export const SCOPES = 'openid profile offline_access User.Read Mail.Read';

export const msConfigured = () => !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);
export const redirectUri = (req) => new URL('/api/ms/callback', req.url).toString();

export function authorizeUrl(req, state) {
  const q = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID, response_type: 'code', redirect_uri: redirectUri(req),
    response_mode: 'query', scope: SCOPES, state, prompt: 'select_account',
  });
  return `${AUTH}/authorize?${q}`;
}

async function token(params) {
  const res = await fetch(`${AUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET, scope: SCOPES, ...params }),
  });
  const j = await res.json();
  if (!res.ok) {
    const err = new Error(j.error_description?.split('\r\n')[0] || j.error || 'Microsoft sign-in failed');
    err.code = j.error;
    throw err;
  }
  return j;
}

export const exchangeCode = (req, code) => token({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(req) });

/** Returns an access token and stores the rotated refresh token on u.ms. */
export async function accessTokenFor(u) {
  if (!u.ms?.refresh) throw new Error('Mail is not connected');
  if (u.ms.access && u.ms.expires > Date.now() + 60000) return u.ms.access;
  try {
    const j = await token({ grant_type: 'refresh_token', refresh_token: u.ms.refresh });
    u.ms = { ...u.ms, access: j.access_token, refresh: j.refresh_token || u.ms.refresh, expires: Date.now() + j.expires_in * 1000 };
    return j.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant') { u.ms = { account: u.ms.account, expired: true }; throw new Error('Microsoft sign-in expired. Connect mail again.'); }
    throw e;
  }
}

export async function graph(accessToken, path) {
  const res = await fetch('https://graph.microsoft.com/v1.0' + path, { headers: { Authorization: `Bearer ${accessToken}` } });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error?.message || `Microsoft Graph error ${res.status}`);
  return j;
}

const SELECT = '$select=id,subject,from,receivedDateTime,bodyPreview,isRead,webLink';

export async function inbox(accessToken, { top = 40, since } = {}) {
  const filter = since ? `&$filter=receivedDateTime gt ${new Date(since).toISOString()}` : '';
  const j = await graph(accessToken, `/me/mailFolders/inbox/messages?$top=${top}&$orderby=receivedDateTime desc&${SELECT}${filter}`);
  return j.value.map(toItem);
}
