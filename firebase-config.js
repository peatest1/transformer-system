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
// โหมดออฟไลน์: เก็บสำเนาข้อมูลไว้ในเครื่อง (IndexedDB)
// - สัญญาณหาย ยังเปิดดูทะเบียน/ประวัติที่เคยโหลดได้ และกรอกบันทึกได้
// - สิ่งที่บันทึกตอนออฟไลน์จะเข้าคิวในเครื่อง แล้วส่งขึ้นเองเมื่อกลับมาออนไลน์
// ต้องเรียกก่อนใช้งาน Firestore ครั้งแรก
// =====================================================================
if (db && typeof db.enablePersistence === "function") {
  db.enablePersistence({ synchronizeTabs: true }).catch((e) => {
    // เปิดหลายแท็บในเบราว์เซอร์เก่า / โหมดไม่ระบุตัวตน → ทำงานออนไลน์อย่างเดียวตามเดิม
    console.warn("เปิดโหมดออฟไลน์ไม่ได้:", e && e.code);
  });
}

// การเขียนตอนออฟไลน์: Firestore จะรอจนกว่าเซิร์ฟเวอร์ตอบรับ (อาจค้างนาน)
// ฟังก์ชันนี้คืนค่าทันทีเมื่อออฟไลน์/เน็ตช้า ให้แอปทำงานต่อได้ ข้อมูลอยู่ในคิวรอส่งแล้ว
// คืนค่า true = ขึ้นเซิร์ฟเวอร์แล้ว, 'queued' = อยู่ในคิวรอส่ง
function settleWrite(promise, ms) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    promise.catch((e) => console.error("ส่งข้อมูลที่ค้างในคิวไม่สำเร็จ:", e));
    return Promise.resolve("queued");
  }
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve("queued"), ms || 8000); });
  promise.catch((e) => console.error(e));
  return Promise.race([promise.then(() => true), timeout]).finally(() => clearTimeout(timer));
}
window.settleWrite = settleWrite;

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
