// Service Worker — ระบบบำรุงรักษาหม้อแปลง (PWA)
// cache "app shell" (ไฟล์หน้าตา/สคริปต์) เพื่อให้เปิดแอปได้เร็วและใช้งานต่อได้แม้เน็ตหลุดชั่วคราว
// *ไม่* cache ข้อมูล Firestore — ข้อมูลจริงยังต้องออนไลน์เสมอเพื่อความถูกต้อง/sync ข้ามอุปกรณ์

const CACHE_NAME = 'pea-maintenance-shell-v7';
const APP_SHELL = [
  './',
  './index.html',
  './login.html',
  './register.html',
  './styles.css',
  './script.js',
  './transformers-core.js',
  './transformers-ui.js',
  './transformers.css',
  './letters.js',
  './letters.css',
  './pea-logo.png',
  './fonts/THSarabunPSK-Regular.woff2',
  './fonts/THSarabunPSK-Bold.woff2',
  './firebase-config.js',
  './manifest.json',
  './icon-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // อย่า cache คำขอไปยัง Firestore/Firebase/Google API ใด ๆ — ให้วิ่งออกเน็ตตามปกติเสมอ
  if (req.method !== 'GET' || req.url.includes('firestore.googleapis.com') ||
      req.url.includes('googleapis.com') || req.url.includes('firebaseio.com')) {
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req).then((networkRes) => {
        if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
          const resClone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
        }
        return networkRes;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
