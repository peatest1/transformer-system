/**
 * ที่เก็บรูปถ่ายประกอบการบำรุงรักษาหม้อแปลง (Google Drive)
 * ------------------------------------------------------------
 * วิธีติดตั้ง (ทำครั้งเดียว ด้วย Gmail ที่ใช้เก็บรูป):
 *   1. เปิด https://script.google.com → New project → ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดนี้ → กด Save
 *   2. กด Deploy → New deployment → เลือกชนิด (รูปเฟือง) "Web app"
 *        Execute as: Me   ·   Who has access: Anyone
 *   3. กด Deploy → Authorize access → เลือกบัญชี → Advanced → Go to ... (unsafe) → Allow
 *   4. คัดลอก "Web app URL" (ลงท้ายด้วย /exec) ไปวางในแอป: ตั้งค่า → รูปถ่าย (Google Drive)
 *
 * ความปลอดภัย: รับเฉพาะคำขอจากผู้ที่ล็อกอินแอป (ตรวจ Firebase ID token ทุกครั้ง)
 * และเข้าถึงได้เฉพาะไฟล์ในโฟลเดอร์ "รูปบำรุงรักษาหม้อแปลง" เท่านั้น
 * รูปเก็บแบบส่วนตัว (ไม่แชร์ลิงก์สาธารณะ)
 */

// Firebase Web API key ของโปรเจกต์ pea-transformer (ค่าเดียวกับใน firebase-config.js — ไม่ใช่ความลับ)
const FIREBASE_API_KEY = 'AIzaSyCSnVboMaDlW90oU0PVX1iSjFDnkmsV2bs';
const ROOT_FOLDER_NAME = 'รูปบำรุงรักษาหม้อแปลง';
const MAX_BYTES = 4 * 1024 * 1024;   // ไม่รับไฟล์ใหญ่กว่า 4 MB (แอปย่อรูปเหลือ ~200 KB อยู่แล้ว)

function doGet() {
  return json_({ ok: true, app: 'pea-photos', version: 1 });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const uid = verifyToken_(req.token);
    if (!uid) return json_({ ok: false, error: 'unauthorized' });
    switch (req.action) {
      case 'ping':   return json_({ ok: true, folder: rootFolder_().getUrl() });
      case 'upload': return json_(upload_(req, uid));
      case 'get':    return json_(getFiles_(req.ids));
      case 'delete': return json_(deleteFiles_(req.ids));
      default:       return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ตรวจว่า token มาจากผู้ใช้ที่ล็อกอินแอปของโปรเจกต์นี้จริง (จำผลไว้ 10 นาที)
function verifyToken_(token) {
  if (!token || typeof token !== 'string') return null;
  const cache = CacheService.getScriptCache();
  const key = 'tk_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  const hit = cache.get(key);
  if (hit) return hit;
  const res = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true
    });
  if (res.getResponseCode() !== 200) return null;
  const users = JSON.parse(res.getContentText()).users || [];
  if (!users.length || !users[0].localId) return null;
  cache.put(key, users[0].localId, 600);
  return users[0].localId;
}

function rootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ROOT_ID');
  if (id) {
    try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* สร้างใหม่ */ }
  }
  const it = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
  props.setProperty('ROOT_ID', folder.getId());
  return folder;
}

function subFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

const safeName_ = s => String(s || '').replace(/[\\/:*?"<>|]/g, '-').slice(0, 80);

function upload_(req, uid) {
  if (!req.data) return { ok: false, error: 'no data' };
  const bytes = Utilities.base64Decode(req.data);
  if (bytes.length > MAX_BYTES) return { ok: false, error: 'file too large' };
  const mime = /^image\/(jpeg|png|webp)$/.test(req.mime || '') ? req.mime : 'image/jpeg';
  const folder = subFolder_(subFolder_(rootFolder_(), safeName_(req.year) || 'ไม่ระบุปี'), safeName_(req.pea) || 'ไม่ระบุ PEA');
  const file = folder.createFile(Utilities.newBlob(bytes, mime, safeName_(req.name) || 'photo.jpg'));
  file.setDescription('อัปโหลดจากแอปบำรุงรักษาหม้อแปลง · ' + uid);
  return { ok: true, id: file.getId() };
}

// อนุญาตเฉพาะไฟล์ที่อยู่ใต้โฟลเดอร์รูปของแอป (ไม่เกิน 3 ชั้น)
function inRoot_(file) {
  const rootId = rootFolder_().getId();
  let level = [file];
  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    for (const item of level) {
      const ps = item.getParents();
      while (ps.hasNext()) {
        const p = ps.next();
        if (p.getId() === rootId) return true;
        next.push(p);
      }
    }
    if (!next.length) return false;
    level = next;
  }
  return false;
}

function getFiles_(ids) {
  const files = {};
  (Array.isArray(ids) ? ids : []).slice(0, 12).forEach(id => {
    try {
      const f = DriveApp.getFileById(String(id));
      if (f.isTrashed() || !inRoot_(f)) return;
      const b = f.getBlob();
      files[id] = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
    } catch (e) { /* ไม่พบไฟล์ */ }
  });
  return { ok: true, files: files };
}

// ย้ายไปถังขยะของ Drive (Drive ลบถาวรเองหลัง 30 วัน — กู้คืนได้ภายในช่วงนั้น)
function deleteFiles_(ids) {
  let n = 0;
  (Array.isArray(ids) ? ids : []).slice(0, 200).forEach(id => {
    try {
      const f = DriveApp.getFileById(String(id));
      if (inRoot_(f)) { f.setTrashed(true); n++; }
    } catch (e) { /* ไม่พบไฟล์ */ }
  });
  return { ok: true, deleted: n };
}
