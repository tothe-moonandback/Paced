// Where the server lives. The app can be opened from Netlify itself (same origin)
// or from GitHub Pages, which has no server, so it talks to the Netlify one.
export const API = globalThis.location?.hostname?.endsWith('github.io') ? 'https://paced-ukbh.netlify.app' : '';
