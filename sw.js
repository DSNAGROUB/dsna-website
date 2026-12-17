// DSNA — Service Worker
// يخلي الموقع يتثبت كتطبيق ويفتح بسرعة، ويشتغل حتى لو النت ضعيف.
// عند أي تحديث كبير للموقع غيّر رقم النسخة هنا حتى تنمسح النسخ القديمة.
const CACHE = 'dsna-v18';

const CORE = [
  './',
  'index.html',
  'design.html',
  'quote.html',
  'manifest.webmanifest',
  'assets/img/dsna-mark.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // الخطوط وواتساب وغيرها تمر عادي

  // الصفحات: من النت أولًا عشان التعديلات توصل فورًا، ومن الحفظ لو ما فيه نت
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
    );
    return;
  }

  // الصور والملفات: من الحفظ فورًا، ونحدّثها بالخلفية
  event.respondWith(
    caches.open(CACHE).then(async (c) => {
      const cached = await c.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) c.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
