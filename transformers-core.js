// =====================================================================
// ทะเบียนหม้อแปลง — ส่วนตรรกะล้วน (ไม่แตะหน้าจอ/Firestore)
// - แปลงไฟล์ Excel ที่ดาวน์โหลดจาก Google Sheets "งานบำรุงรักษาหม้อแปลง"
//   ให้เป็นรายการหม้อแปลงที่สะอาด (1 รายการ = หม้อแปลง 1 ลูก)
// - คำนวณวาระบำรุงรักษา (รอบ 1 ปี) และสถานะ
// ใช้ได้ทั้งในเบราว์เซอร์ (window.TRCore) และใน Node (สำหรับทดสอบ)
// =====================================================================
(function (root) {
    'use strict';

    const MAINTENANCE_INTERVAL_MONTHS = 12;   // รอบบำรุงรักษา 1 ปี
    const DUE_SOON_DAYS = 30;                 // "ใกล้วาระ" = ครบกำหนดภายใน 30 วัน

    const GROUPS = {
        customer: 'ผู้ใช้ไฟ (ลูกค้า)',
        highway: 'แขวงทางหลวง'
    };

    const THAI_MONTHS = {
        'ม.ค.': 1, 'ก.พ.': 2, 'มี.ค.': 3, 'เม.ย.': 4, 'พ.ค.': 5, 'มิ.ย.': 6,
        'ก.ค.': 7, 'ส.ค.': 8, 'ก.ย.': 9, 'ต.ค.': 10, 'พ.ย.': 11, 'ธ.ค.': 12,
        'มกราคม': 1, 'กุมภาพันธ์': 2, 'มีนาคม': 3, 'เมษายน': 4, 'พฤษภาคม': 5, 'มิถุนายน': 6,
        'กรกฎาคม': 7, 'สิงหาคม': 8, 'กันยายน': 9, 'ตุลาคม': 10, 'พฤศจิกายน': 11, 'ธันวาคม': 12
    };

    // ---------- ตัวช่วยทั่วไป ----------
    function str(v) {
        if (v === null || v === undefined) return '';
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        return String(v).replace(/\r/g, '').trim();
    }
    function oneLine(v) { return str(v).replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim(); }
    function pad(n) { return String(n).padStart(2, '0'); }
    function isoOf(y, m, d) {
        if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCMonth() !== m - 1) return null;
        return `${y}-${pad(m)}-${pad(d)}`;
    }
    function toAD(y) {
        y = Number(y);
        if (!y) return null;
        if (y > 2400) return y - 543;          // พ.ศ. → ค.ศ.
        if (y < 100) {                          // ปี 2 หลัก
            return y >= 60 ? 2500 + y - 543 : 2000 + y;
        }
        return y;
    }
    function todayISO(now) {
        const d = now || new Date();
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    // แปลงวันที่หลายรูปแบบในชีต → 'YYYY-MM-DD' (ค.ศ.) หรือ null
    //  "3 ก.ค. 2025", "3 ก.ค. 2568", "28.08.2010", "27/05/2024", "27/05/67", Date object
    function parseDate(v) {
        if (v === null || v === undefined || v === '') return null;
        if (v instanceof Date) {
            if (isNaN(v)) return null;
            const y = v.getFullYear();
            if (y < 1950) return null;          // ตัวเลขอายุที่ถูกจัดรูปแบบเป็นวันที่ (เช่น 27 ม.ค. 1900)
            return isoOf(y, v.getMonth() + 1, v.getDate());
        }
        const s = oneLine(v);
        let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return isoOf(+m[1], +m[2], +m[3]);
        m = s.match(/^(\d{1,2})\s*([ก-๙.]+?)\s*(\d{2,4})$/);
        if (m && THAI_MONTHS[m[2]]) {
            const y = toAD(m[3]);
            return y && y >= 1950 ? isoOf(y, THAI_MONTHS[m[2]], +m[1]) : null;
        }
        m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
        if (m) {
            const y = toAD(m[3]);
            return y && y >= 1950 ? isoOf(y, +m[2], +m[1]) : null;
        }
        return null;
    }

    function addMonths(iso, months) {
        const [y, m, d] = iso.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1 + months, 1));
        const lastDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
        return isoOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, Math.min(d, lastDay));
    }
    function daysBetween(fromIso, toIso) {
        const a = Date.parse(fromIso + 'T00:00:00Z');
        const b = Date.parse(toIso + 'T00:00:00Z');
        return Math.round((b - a) / 86400000);
    }
    function maxIso(a, b) { if (!a) return b || null; if (!b) return a; return a > b ? a : b; }

    // เลข PEA หม้อแปลง → รูปแบบมาตรฐาน "48-007047"
    function normalizePea(v) {
        const s = oneLine(v);
        if (!s || s === '0') return '';
        let m = s.match(/(\d{2})\s*-\s*(\d{4,7})/);
        if (m) return `${m[1]}-${m[2]}`;
        m = s.match(/^(\d{2})(\d{6})$/);
        if (m) return `${m[1]}-${m[2]}`;
        return '';
    }
    function isStandardPea(p) { return /^\d{2}-\d{6}$/.test(p); }

    function toNumber(v) {
        const s = str(v).replace(/,/g, '');
        if (!s) return null;
        const n = Number(s);
        return isFinite(n) ? n : null;
    }

    // แยกช่อง PEA ที่มีหลายลูกในช่องเดียว
    //  "59-100642(400)\n53-117729(160)", "500 > 65-109581", "31-110589 (1000)\n53-112339 (ไม่ได้ใช้งาน)"
    function splitPeaCell(peaCell, kvaCell) {
        const lines = str(peaCell).split('\n').map(s => s.trim()).filter(Boolean);
        const kvaLines = str(kvaCell).split('\n').map(s => toNumber(s.trim())).filter(n => n !== null && n > 0);
        const items = [];
        lines.forEach(line => {
            const re = /(?:(\d{2,4})\s*>\s*)?(\d{2}\s*-\s*\d{4,7}|\b\d{8}\b)\s*(?:\(([^)]*)\))?/g;
            let m;
            while ((m = re.exec(line)) !== null) {
                const pea = normalizePea(m[2]);
                if (!pea) continue;
                let kva = m[1] ? Number(m[1]) : null;
                let note = '';
                if (m[3] !== undefined) {
                    const inner = m[3].trim();
                    if (/^\d+$/.test(inner)) kva = Number(inner);
                    else if (inner) note = inner;
                }
                items.push({ pea, kva, note });
            }
        });
        if (items.length === 0) return [];
        if (items.length === 1) {
            if (items[0].kva === null && kvaLines.length === 1) items[0].kva = kvaLines[0];
        } else if (kvaLines.length === items.length) {
            items.forEach((it, i) => { if (it.kva === null) it.kva = kvaLines[i]; });
        }
        return items;
    }

    function emptyTransformer() {
        return {
            id: '', peaNo: '', ca: '', name: '', phone: '', location: '', branch: '',
            kva: null, businessType: '', installYear: null, installDate: null, trType: '',
            meterNo: '', group: 'customer', subGroup: '', customerStatus: '', notes: '',
            lastMaintenance: null, active: true, needsReview: false, reviewReasons: [],
            relatedCAs: [], source: ''
        };
    }
    function flag(t, reason) {
        t.needsReview = true;
        if (!t.reviewReasons.includes(reason)) t.reviewReasons.push(reason);
    }

    // ---------- ชีต DATA (ลูกค้า) ----------
    // คอลัมน์: 0 ที่ | 1 CA | 2 ชื่อ | 3 เบอร์ | 4 PEA NO. | 5 จำนวน | 6 kVA | 7 ประเภทกิจการ
    //          8 (ตอนที่ 1: จำนวนปี/วันที่) (ตอนที่ 2: วันที่บำรุงล่าสุด) | 9 (ปีติดตั้ง พ.ศ. 2 หลัก / สถานะครบกำหนด)
    //          10 ชนิด | 11 สถานะอัพเดต | 12 วันที่บำรุงรักษา | 13 จำนวนที่ทำ | 14 สถานะการบำรุงรักษา | 15 หมายเหตุ
    function parseCustomerSheet(rows, sheetName) {
        const out = [];
        let section = 0;           // 0 = ยังไม่เจอหัวตาราง
        let col8IsLastMaint = false;
        let prev = null;
        rows.forEach((row, idx) => {
            row = row || [];
            const c = i => str(row[i]);
            if (c(1) === 'CA') {
                section++;
                col8IsLastMaint = /บำรุง/.test(c(8));
                prev = null;
                return;
            }
            if (!section) return;
            if (/แท็บ/.test(c(1)) || /แท็บ/.test(c(4))) return;     // แถวอ้างอิงไปแท็บอื่น
            const hasAny = [1, 2, 4, 6].some(i => c(i));
            if (!hasAny) return;

            const peaItems = splitPeaCell(row[4], row[6]);
            const kvaRaw = toNumber(oneLine(row[6]));

            // แถว CA ย่อยที่ใช้หม้อแปลงร่วมกับแถวก่อนหน้า (ไม่มีเลขที่/PEA/kVA)
            if (!c(0) && !peaItems.length && !kvaRaw && prev) {
                prev.forEach(t => {
                    if (c(1)) t.relatedCAs.push({ ca: oneLine(row[1]), name: oneLine(row[2]) });
                });
                return;
            }

            const base = emptyTransformer();
            base.group = 'customer';
            base.subGroup = section === 1 ? 'รายใหม่/ยังไม่เคยบำรุง' : 'เคยบำรุงรักษา';
            base.ca = oneLine(row[1]).split(' ')[0];
            base.name = oneLine(row[2]) || (prev && prev[0] ? prev[0].name : '');
            base.phone = oneLine(row[3]);
            base.businessType = oneLine(row[7]);
            base.trType = oneLine(row[10]);
            base.customerStatus = oneLine(row[11]);
            base.source = `${sheetName} แถว ${idx + 1}`;
            const notes = [oneLine(row[14]), oneLine(row[15])].filter(Boolean);

            const col8 = row[8];
            const col8Date = parseDate(col8);
            const col9 = c(9);
            if (/^\d{2}$/.test(col9)) base.installYear = 2500 + Number(col9) - 543;   // ปี พ.ศ. 2 หลัก เช่น 37 = 2537
            const maintDate = parseDate(row[12]);
            let last = maintDate;
            if (col8Date) {
                if (col8IsLastMaint) last = maxIso(last, col8Date);
                else if (/ติดตั้งใหม่|ประกัน/.test(base.customerStatus)) base.installDate = col8Date;
                else last = maxIso(last, col8Date);
            }
            base.lastMaintenance = last;
            if (/ยกเลิก/.test(base.customerStatus)) base.active = false;
            if (notes.length) base.notes = notes.join(' / ');

            const built = [];
            if (peaItems.length) {
                peaItems.forEach(it => {
                    const t = JSON.parse(JSON.stringify(base));
                    t.peaNo = it.pea;
                    t.kva = it.kva !== null ? it.kva : (peaItems.length === 1 ? kvaRaw : null);
                    if (it.note) {
                        if (/ไม่ได้ใช้งาน|ยกเลิก/.test(it.note)) t.active = false;
                        t.notes = [t.notes, it.note].filter(Boolean).join(' / ');
                    }
                    if (!isStandardPea(t.peaNo)) flag(t, 'เลข PEA รูปแบบไม่ปกติ');
                    if (peaItems.length > 1 && t.kva === null) flag(t, 'ไม่ทราบขนาด kVA ของลูกนี้ (ช่องเดิมมีหลายลูก)');
                    built.push(t);
                });
            } else {
                const t = base;
                t.kva = kvaRaw;
                flag(t, 'ไม่มีเลข PEA');
                built.push(t);
            }
            built.forEach(t => {
                if (!t.lastMaintenance && !t.installDate && !t.installYear) flag(t, 'ไม่มีข้อมูลวันที่ (ไม่ทราบวาระ)');
                if (!t.kva) flag(t, 'ไม่มีขนาด kVA');
                out.push(t);
            });
            prev = built;
        });
        return out;
    }

    // ---------- ชีต แขวงทางหลวง ----------
    // คอลัมน์: 0 ที่ | 1 CA | 2 ชื่อ | 3 TR (PEA) | 4 อายุ | 5 PEA METER | 6 ปีติดตั้ง (ค.ศ.) | 7 วันที่ติดตั้ง
    //          8 ขนาด | 9 สถานที่ | 10 พื้นที่รับผิดชอบ | 11 ปี พ.ศ. | 12-14 ราคา | 15 วันที่บำรุงล่าสุด/หมายเหตุ | 16 หมายเหตุ
    function parseHighwaySheet(rows, sheetName, now) {
        const out = [];
        const today = todayISO(now);
        let subGroup = '';
        let inTable = false;
        rows.forEach((row, idx) => {
            row = row || [];
            const c = i => str(row[i]);
            if (/^รายละเอียดหม้อแปลง/.test(c(0))) {
                subGroup = c(0).replace(/^รายละเอียดหม้อแปลง(ไฟ)?\s*/, '').trim();
                inTable = false;
                return;
            }
            if (c(1) === 'CA') { inTable = true; return; }
            if (!inTable) return;
            if (row.some(v => /ราคารวม/.test(str(v)))) { inTable = false; return; }
            if (![1, 3, 5, 9].some(i => c(i))) return;

            const t = emptyTransformer();
            t.group = 'highway';
            t.subGroup = subGroup;
            t.ca = oneLine(row[1]);
            t.name = oneLine(row[2]) || subGroup;
            t.peaNo = normalizePea(row[3]);
            t.meterNo = oneLine(row[5]);
            t.kva = toNumber(row[8]);
            t.location = oneLine(row[9]);
            t.branch = oneLine(row[10]);
            t.source = `${sheetName} แถว ${idx + 1}`;
            const y = toNumber(row[6]);
            if (y && y > 1950) t.installYear = y;
            const inst = parseDate(row[7]);
            if (inst && inst <= today) t.installDate = inst;
            else if (inst) flag(t, 'วันที่ติดตั้งอยู่ในอนาคต (น่าจะพิมพ์ผิด)');
            const notes = [];
            const c15 = parseDate(row[15]);
            if (c15) t.lastMaintenance = c15; else if (c(15)) notes.push(oneLine(row[15]));
            if (c(16)) notes.push(oneLine(row[16]));
            t.notes = notes.join(' / ');
            if (!t.peaNo) flag(t, 'ไม่มีเลข PEA');
            else if (!isStandardPea(t.peaNo)) flag(t, 'เลข PEA รูปแบบไม่ปกติ');
            if (!t.lastMaintenance && !t.installDate && !t.installYear) flag(t, 'ไม่มีข้อมูลวันที่ (ไม่ทราบวาระ)');
            out.push(t);
        });
        return out;
    }

    // ---------- รวม + กำหนด id ----------
    function mergeInto(a, b) {
        Object.keys(b).forEach(k => {
            if (k === 'lastMaintenance') a[k] = maxIso(a[k], b[k]);
            else if (k === 'reviewReasons') b[k].forEach(r => { if (!a[k].includes(r)) a[k].push(r); });
            else if (k === 'relatedCAs') a[k] = a[k].concat(b[k]);
            else if (k === 'source') a[k] = a[k] + '; ' + b[k];
            else if (k === 'needsReview') a[k] = a[k] || b[k];
            else if (k === 'active') a[k] = a[k] && b[k];
            else if ((a[k] === '' || a[k] === null || a[k] === undefined) && b[k] !== '' && b[k] !== null) a[k] = b[k];
        });
    }

    function assignIds(list) {
        const byId = new Map();
        const counters = {};
        list.forEach(t => {
            let id = t.peaNo;
            if (!id) {
                const key = (t.ca || 'NOCA').replace(/[^\w-]/g, '');
                counters[key] = (counters[key] || 0) + 1;
                id = `X-${key}-${counters[key]}`;
            }
            t.id = id.replace(/\//g, '-');
            if (byId.has(t.id)) {
                const ex = byId.get(t.id);
                mergeInto(ex, t);
            } else {
                byId.set(t.id, t);
            }
        });
        return Array.from(byId.values());
    }

    // sheets = { 'ชื่อแท็บ': [[...แถว], ...] }
    function parseWorkbook(sheets, now) {
        let list = [];
        const used = [];
        Object.keys(sheets).forEach(name => {
            const rows = sheets[name] || [];
            if (/^DATA$/i.test(name.trim())) {
                list = list.concat(parseCustomerSheet(rows, name)); used.push(name);
            } else if (/ทางหลวง/.test(name)) {
                list = list.concat(parseHighwaySheet(rows, name, now)); used.push(name);
            }
        });
        const transformers = assignIds(list);
        transformers.forEach(t => {
            if (t.relatedCAs.length === 0) delete t.relatedCAs;
        });
        return { transformers, sheetsUsed: used };
    }

    // ---------- วาระและสถานะ ----------
    // คืนค่า { nextDue, basis, status, daysLeft }
    // status: overdue | dueSoon | ok | unknown | inactive
    function computeDue(t, now) {
        const today = todayISO(now);
        if (t.active === false) return { nextDue: null, basis: '', status: 'inactive', daysLeft: null };
        let base = null, basis = '';
        if (t.lastMaintenance) { base = t.lastMaintenance; basis = 'บำรุงรักษาล่าสุด'; }
        else if (t.installDate) { base = t.installDate; basis = 'วันที่ติดตั้ง'; }
        else if (t.installYear) { base = `${t.installYear}-01-01`; basis = 'ปีที่ติดตั้ง (ยังไม่เคยบำรุงรักษา)'; }
        if (!base) return { nextDue: null, basis: 'ไม่มีข้อมูลวันที่', status: 'unknown', daysLeft: null };
        const nextDue = addMonths(base, MAINTENANCE_INTERVAL_MONTHS);
        const daysLeft = daysBetween(today, nextDue);
        let status = 'ok';
        if (daysLeft < 0) status = 'overdue';
        else if (daysLeft <= DUE_SOON_DAYS) status = 'dueSoon';
        return { nextDue, basis, status, daysLeft };
    }

    function isThisMonth(iso, now) {
        if (!iso) return false;
        return iso.slice(0, 7) === todayISO(now).slice(0, 7);
    }

    function summarize(list, now) {
        const s = { total: 0, active: 0, overdue: 0, dueSoon: 0, ok: 0, unknown: 0, inactive: 0, doneThisMonth: 0, needsReview: 0, byGroup: {} };
        list.forEach(t => {
            const d = computeDue(t, now);
            s.total++;
            s[d.status]++;
            if (d.status !== 'inactive') s.active++;
            if (isThisMonth(t.lastMaintenance, now)) s.doneThisMonth++;
            if (t.needsReview) s.needsReview++;
            s.byGroup[t.group] = (s.byGroup[t.group] || 0) + 1;
        });
        return s;
    }

    const api = {
        MAINTENANCE_INTERVAL_MONTHS, DUE_SOON_DAYS, GROUPS,
        parseDate, normalizePea, splitPeaCell, parseWorkbook, computeDue, summarize,
        addMonths, todayISO, isThisMonth, daysBetween, maxIso
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.TRCore = api;
})(typeof window !== 'undefined' ? window : this);
