// Service Worker — ระบบบำรุงรักษาหม้อแปลง (PWA)
// cache "app shell" (ไฟล์หน้าตา/สคริปต์) เพื่อให้เปิดแอปได้เร็วและใช้งานต่อได้แม้เน็ตหลุดชั่วคราว
// *ไม่* cache ข้อมูล Firestore — ข้อมูลจริงยังต้องออนไลน์เสมอเพื่อความถูกต้อง/sync ข้ามอุปกรณ์

const CACHE_NAME = 'pea-maintenance-shell-v56';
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
  './costsign.js',
  './mobile-form.js',
  './letters.css',
  './meeting.js',
  './storage.js',
  './photos.js',
  './roles.js',
  './jobs.js',
  './meeting.css',
  './pea-logo-wide.png',
  './pea-logo-wide-light.png',
  './pea-logo.png',
  './fonts/THSarabunPSK-Regular.woff2',
  './fonts/THSarabunPSK-Bold.woff2',
  './firebase-config.js',
  './manifest.json',
  './icon-192.png'
];

const CDN_HOSTS = [
  'https://www.gstatic.com/firebasejs/',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/',
  'https://cdn.jsdelivr.net/npm/xlsx@'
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

  // ไลบรารีจาก CDN (Firebase SDK, กราฟ, Excel) — เก็บไว้ด้วยเพื่อให้เปิดแอปได้ตอนออฟไลน์
  const cdn = CDN_HOSTS.some((h) => req.url.startsWith(h));

  // เน็ตก่อน (ได้เวอร์ชันล่าสุดทันทีที่อัปเดตแอป) — ถ้าออฟไลน์ค่อยใช้ของที่เก็บไว้
  // ไฟล์ของแอปเอง: ถามเซิร์ฟเวอร์ทุกครั้ง (ไม่ใช้ไฟล์เก่าใน cache ของเบราว์เซอร์ — กันได้ JS ใหม่แต่ CSS เก่า)
  const own = new URL(req.url).origin === self.location.origin;
  event.respondWith(
    fetch(own ? new Request(req, { cache: 'no-cache' }) : req).then((networkRes) => {
      if (networkRes && ((networkRes.status === 200 && networkRes.type === 'basic') ||
          (cdn && (networkRes.ok || networkRes.type === 'opaque')))) {
        const resClone = networkRes.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
      }
      return networkRes;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
