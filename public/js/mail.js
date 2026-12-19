// Read-only university mail through Microsoft Graph.
// Sign-in happens on Microsoft's own page (OAuth 2.0 + PKCE). The app never
// sees your password, and the only mail permission requested is Mail.Read,
// which cannot send, delete or move anything.

const AUTH = 'https://login.microsoftonline.com/organizations/oauth2/v2.0';
const SCOPES = 'openid profile offline_access User.Read Mail.Read';
const TOKENS = 'wa2ty:ms-tokens';
const PENDING = 'wa2ty:ms-pending';

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = (n = 48) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const redirectUri = () => location.origin + '/';

export const isSignedIn = () => !!localStorage.getItem(TOKENS);
export const account = () => JSON.parse(localStorage.getItem(TOKENS) || 'null')?.account || null;
export function signOut() { localStorage.removeItem(TOKENS); }

export async function signIn(clientId) {
  const verifier = randomString();
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = randomString(16);
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  const q = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query',
    scope: SCOPES, code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account',
  });
  location.assign(`${AUTH}/authorize?${q}`);
}

async function tokenRequest(clientId, params) {
  const res = await fetch(`${AUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, scope: SCOPES, ...params }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error_description?.split('\r\n')[0] || j.error || 'Sign-in failed');
  return j;
}

function saveTokens(j, accountInfo) {
  const prev = JSON.parse(localStorage.getItem(TOKENS) || '{}');
  localStorage.setItem(TOKENS, JSON.stringify({
    access: j.access_token, refresh: j.refresh_token || prev.refresh,
    expires: Date.now() + (j.expires_in - 120) * 1000, account: accountInfo || prev.account || null,
  }));
}

/** Call once on page load. Returns null, 'signed-in', or an error message. */
export async function handleRedirect(clientId) {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  if (q.has('error')) return q.get('error_description') || q.get('error');
  const pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null');
  sessionStorage.removeItem(PENDING);
  if (!pending || pending.state !== q.get('state')) return 'Sign-in was interrupted. Try again.';
  try {
    const j = await tokenRequest(clientId, { grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: pending.verifier });
    saveTokens(j);
    const me = await graph(clientId, '/me?$select=displayName,mail,userPrincipalName');
    saveTokens(j, { name: me.displayName, email: me.mail || me.userPrincipalName });
    return 'signed-in';
  } catch (e) {
    return e.message;
  }
}

async function accessToken(clientId) {
  const t = JSON.parse(localStorage.getItem(TOKENS) || 'null');
  if (!t) throw new Error('Not signed in');
  if (Date.now() < t.expires) return t.access;
  if (!t.refresh) { signOut(); throw new Error('Session expired. Sign in again.'); }
  try {
    const j = await tokenRequest(clientId, { grant_type: 'refresh_token', refresh_token: t.refresh });
    saveTokens(j);
    return j.access_token;
  } catch (e) {
    signOut();
    throw new Error('Session expired. Sign in again.');
  }
}

async function graph(clientId, path) {
  const res = await fetch('https://graph.microsoft.com/v1.0' + path, { headers: { Authorization: `Bearer ${await accessToken(clientId)}` } });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error?.message || `Graph error ${res.status}`);
  return j;
}

const SCHOOL_RE = /\b(assignment|deadline|due|quiz|exam|midterm|final|submit|submission|project|lab|report|presentation|grade|moodle|e-learning)\b|تسليم|امتحان|كويز|ميدترم|بروجكت|واجب/i;

export async function fetchInbox(clientId, top = 40) {
  const j = await graph(clientId, `/me/mailFolders/inbox/messages?$top=${top}&$orderby=receivedDateTime desc&$select=id,subject,from,receivedDateTime,bodyPreview,isRead,webLink,importance`);
  return j.value.map((m) => ({
    id: m.id,
    subject: m.subject || '(no subject)',
    from: m.from?.emailAddress?.name || m.from?.emailAddress?.address || '',
    received: new Date(m.receivedDateTime).getTime(),
    preview: m.bodyPreview || '',
    unread: !m.isRead,
    link: m.webLink,
    school: SCHOOL_RE.test(`${m.subject} ${m.bodyPreview}`),
  }));
}
