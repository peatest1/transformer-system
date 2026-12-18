// พื้นที่เก็บข้อมูล Firestore — คำนวณโดยประมาณตามสูตรขนาดเอกสารของ Firestore
// (ขนาดข้อมูลจริง + ดัชนีอัตโนมัติของแต่ละช่อง) เทียบกับโควต้าฟรี 1 GiB
(function () {
    'use strict';
    const QUOTA = 1024 * 1024 * 1024;   // 1 GiB (แผน Spark)
    const $ = id => document.getElementById(id);
    const enc = new TextEncoder();
    const strSize = s => enc.encode(String(s)).length + 1;

    function valueSize(v) {
        if (v === null || v === undefined) return 1;
        if (typeof v === 'boolean') return 1;
        if (typeof v === 'number') return 8;
        if (typeof v === 'string') return strSize(v);
        if (v && typeof v.toDate === 'function') return 8;          // Timestamp
        if (Array.isArray(v)) return v.reduce((a, x) => a + valueSize(x), 0);
        if (typeof v === 'object') return Object.keys(v).reduce((a, k) => a + strSize(k) + valueSize(v[k]), 0);
        return 8;
    }
    // ดัชนีอัตโนมัติ: ทุกช่อง (รวมช่องย่อยใน map) มีดัชนีเรียงขึ้น + เรียงลง
    function indexSize(obj, nameSize, collSize, prefix) {
        let total = 0;
        Object.keys(obj || {}).forEach(k => {
            const v = obj[k];
            const path = prefix ? prefix + '.' + k : k;
            const entry = nameSize + collSize + strSize(path) + valueSize(v) + 32;
            if (Array.isArray(v)) total += v.length * (nameSize + collSize + strSize(path) + 32 + 8);
            else total += entry * 2;
            if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.toDate !== 'function')
                total += indexSize(v, nameSize, collSize, path);
        });
        return total;
    }
    function measure(coll, docs) {
        const collSize = strSize(coll);
        let data = 0, index = 0;
        docs.forEach(({ id, d }) => {
            const nameSize = collSize + strSize(id) + 16;
            data += nameSize + valueSize(d) + 32;
            index += indexSize(d, nameSize, collSize, '');
        });
        return { coll, n: docs.length, data, index, total: data + index };
    }

    const fmt = b => b >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : (b / 1024).toFixed(1) + ' KB';
    const pct = b => { const p = b / QUOTA * 100; return (p < 0.01 ? '< 0.01' : p.toFixed(2)) + '%'; };

    async function readColl(name) {
        try {
            const snap = await db.collection(name).get();
            return snap.docs.map(s => ({ id: s.id, d: s.data() }));
        } catch (e) { return null; }      // ไม่มีสิทธิ์อ่าน (เช่น users ของคนอื่น)
    }

    function modal() {
        let m = $('st-storage-modal');
        if (m) return m;
        m = document.createElement('div');
        m.id = 'st-storage-modal';
        m.className = 'tr-modal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="tr-modal-box st-storage-box">
            <div class="tr-modal-head"><h3 class="tr-modal-title">พื้นที่เก็บข้อมูล</h3>
                <button type="button" class="tr-modal-x" aria-label="ปิด">&times;</button></div>
            <div class="tr-modal-body st-storage-body"></div>
            <div class="tr-modal-foot"><button type="button" class="tr-btn tr-btn-ghost st-storage-close">ปิด</button></div></div>`;
        const hide = () => m.classList.remove('show');
        m.addEventListener('click', e => { if (e.target === m) hide(); });
        m.querySelector('.tr-modal-x').onclick = hide;
        m.querySelector('.st-storage-close').onclick = hide;
        document.body.appendChild(m);
        return m;
    }

    async function open() {
        const m = modal();
        const body = m.querySelector('.st-storage-body');
        body.innerHTML = '<p class="st-storage-wait">กำลังคำนวณ...</p>';
        m.classList.add('show');
        if (window.waitAuth) { try { await waitAuth(); } catch (e) { /* ignore */ } }
        const names = [['transformer_history', 'ประวัติการบำรุงรักษา'], ['transformers', 'ทะเบียนหม้อแปลง'], ['users', 'ผู้ใช้งาน']];
        const docs = await Promise.all(names.map(([n]) => readColl(n)));
        const rows = names.map(([n, label], i) => docs[i] ? Object.assign(measure(n, docs[i]), { label }) : { coll: n, label, missing: true });
        const ok = rows.filter(r => !r.missing);
        const total = ok.reduce((a, r) => a + r.total, 0);
        // อัตราเพิ่ม: จากจำนวนประวัติใน 12 เดือนล่าสุด
        const hist = rows[0];
        let growth = '';
        if (!hist.missing && hist.n) {
            const yearAgo = Date.now() - 365 * 864e5;
            const lastYear = docs[0].filter(x => Number(x.d.timestamp) >= yearAgo).length;
            const per = hist.total / hist.n;
            const perYear = per * lastYear;
            const years = perYear > 0 ? Math.floor((QUOTA - total) / perYear) : null;
            growth = `<p class="st-storage-note">บันทึกการบำรุงรักษา 1 ครั้ง ใช้พื้นที่ประมาณ <b>${fmt(per)}</b>
                · 12 เดือนที่ผ่านมามี ${lastYear.toLocaleString()} ครั้ง ≈ <b>${fmt(perYear)}/ปี</b>
                ${years !== null ? `<br>ถ้าใช้งานเท่านี้ไปเรื่อยๆ ใช้ได้อีกราว <b>${years > 1000 ? 'มากกว่า 1,000' : years.toLocaleString()} ปี</b> กว่าจะเต็ม` : ''}</p>`;
        }
        const barW = Math.max(0.5, Math.min(100, total / QUOTA * 100));
        body.innerHTML = `
            <div class="st-storage-sum"><strong>${fmt(total)}</strong> <span>จาก 1 GB (${pct(total)})</span></div>
            <div class="st-storage-bar"><i style="width:${barW}%"></i></div>
            <table class="st-storage-tbl"><thead><tr><th>ข้อมูล</th><th>จำนวน</th><th>ใช้พื้นที่</th></tr></thead><tbody>
            ${rows.map(r => r.missing
                ? `<tr><td>${r.label}</td><td colspan="2" class="tr-muted">อ่านไม่ได้</td></tr>`
                : `<tr><td>${r.label}</td><td>${r.n.toLocaleString()} รายการ</td><td>${fmt(r.total)}</td></tr>`).join('')}
            </tbody></table>
            ${growth}
            <p class="st-storage-note tr-muted">ตัวเลขนี้คำนวณในแอปตามสูตรของ Firestore (ข้อมูล + ดัชนี) จึงเป็นค่าประมาณ
                ตัวเลขทางการดูได้ที่ Firebase Console → Usage and billing (อัปเดตวันละครั้ง)
                · หนังสือที่พิมพ์ไม่ได้เก็บเป็นไฟล์ จึงไม่ใช้พื้นที่</p>`;
    }

    window.TRStorage = { open, measure };
})();
