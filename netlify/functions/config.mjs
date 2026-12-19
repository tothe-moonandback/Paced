import { json } from './lib/server.mjs';

// Public, non-secret settings the web app needs at start.
export default async () => json({
  publicKey: process.env.VAPID_PUBLIC_KEY || null,
  msClientId: process.env.MS_CLIENT_ID || null,
});

export const config = { path: '/api/config' };
