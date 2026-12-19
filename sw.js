const CACHE = 'paced-v4';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/api.js',
  'js/app.js',
  'js/chat.js',
  'js/chatreq.js',
  'js/motion.js',
  'js/courses.js',
  'js/ctx.js',
  'js/demo.js',
  'js/exams.js',
  'js/focus.js',
  'js/ics.js',
  'js/life.js',
  'js/mail.js',
  'js/mailfilter.js',
  'js/md.js',
  'js/planner.js',
  'js/preset-exams.js',
  'js/store.js',
  'js/ui.js',
  'js/util.js',
  'js/xlsx.js',
  'icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// App files: network first so updates land quickly, cache when offline.
// API calls always go to the network.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))),
  );
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { data = { title: 'Paced', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(data.title || 'Paced', {
    body: data.body || '', tag: data.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: data.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  // The server sends paths like /#deadlines; resolve them inside wherever the app is hosted.
  const target = new URL(String(e.notification.data?.url || './').replace(/^\//, ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(target).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
