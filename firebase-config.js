// =====================================================================
// ตั้งค่า Firebase ของคุณ
// =====================================================================

const firebaseConfig = {
  apiKey: "AIzaSyCSnVboMaDlW90oU0PVX1iSjFDnkmsV2bs",
  authDomain: "pea-transformer.firebaseapp.com",
  projectId: "pea-transformer",
  storageBucket: "pea-transformer.firebasestorage.app",
  messagingSenderId: "964466534616",
  appId: "1:964466534616:web:1a0a55aecace235a84fad",
  measurementId: "G-QNV1608SYW"
};

// =====================================================================
// เปิดใช้งาน Firebase App + Firestore
// (ต้องโหลด firebase-app-compat.js และ firebase-firestore-compat.js ก่อนไฟล์นี้)
// =====================================================================
if (typeof firebase !== "undefined" && !firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

// ตัวแปร db ใช้เชื่อมกับ Firestore เพื่อให้ประวัติ sync ข้ามอุปกรณ์
const db = (typeof firebase !== "undefined" && firebase.firestore)
  ? firebase.firestore()
  : null;

// =====================================================================
// รอให้ Firebase กู้สถานะล็อกอินเสร็จก่อนอ่าน Firestore
// (กฎ Firestore บังคับให้ต้องล็อกอิน — ถ้าอ่านก่อนสถานะมาจะโดนปฏิเสธ)
// =====================================================================
let __authWait = null;
function waitAuth() {
  if (typeof firebase === "undefined" || typeof firebase.auth !== "function") return Promise.resolve(null);
  if (!__authWait) {
    __authWait = new Promise((resolve) => {
      const stop = firebase.auth().onAuthStateChanged((u) => { stop(); resolve(u); });
    });
  }
  return __authWait;
}

// =====================================================================
// แคชประวัติการบำรุงรักษา (transformer_history) ใช้ร่วมกันทั้งแอป
// หน้าแรก / หน้าประวัติ / ใบปะหน้า อ่านชุดเดียวกัน ไม่ต้องดึงทั้ง collection ซ้ำทุกครั้ง
// → ประหยัดโควต้าอ่านของ Firestore; ล้างแคชทุกครั้งที่บันทึก/ลบ/แก้ประวัติ
// =====================================================================
const HistoryStore = (() => {
  let list = null, at = 0, pending = null;
  async function all(opts) {
    const maxAge = (opts && opts.maxAge != null) ? opts.maxAge : 5 * 60 * 1000;
    if (!db) return [];
    if (list && Date.now() - at < maxAge) return list;
    if (pending) return pending;
    pending = (async () => {
      await waitAuth();
      const snap = await db.collection("transformer_history").get();
      list = snap.docs.map((d) => d.data()).filter((r) => r && !r.deleted);
      at = Date.now();
      return list;
    })();
    try { return await pending; } finally { pending = null; }
  }
  function invalidate() { list = null; at = 0; }
  return { all, invalidate };
})();
window.waitAuth = waitAuth;
window.HistoryStore = HistoryStore;
