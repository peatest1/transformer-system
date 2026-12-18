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
    // ช่องที่ตั้ง "ยกเว้นดัชนี" ใน Firebase แล้ว (map ทั้งก้อนและช่องย่อย) ไม่นับดัชนี
    const EXEMPT = { transformer_history: 'data', transformers: 'specs' };
    const EXEMPT_KEY = 'pea_index_exempt';
    const exemptOn = () => localStorage.getItem(EXEMPT_KEY) === '1';
    function indexSize(obj, nameSize, collSize, prefix, skip) {
        let total = 0;
        Object.keys(obj || {}).forEach(k => {
            const v = obj[k];
            const path = prefix ? prefix + '.' + k : k;
            if (skip && path === skip) return;
            const entry = nameSize + collSize + strSize(path) + valueSize(v) + 32;
            if (Array.isArray(v)) total += v.length * (nameSize + collSize + strSize(path) + 32 + 8);
            else total += entry * 2;
            if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.toDate !== 'function')
                total += indexSize(v, nameSize, collSize, path, skip);
        });
        return total;
    }
    function measure(coll, docs) {
        const collSize = strSize(coll);
        let data = 0, index = 0;
        docs.forEach(({ id, d }) => {
            const nameSize = collSize + strSize(id) + 16;
            data += nameSize + valueSize(d) + 32;
            index += indexSize(d, nameSize, collSize, '', exemptOn() ? EXEMPT[coll] : null);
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
        if (window.TRUI && TRUI.load) { try { await TRUI.load(); } catch (e) { /* ignore */ } }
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
            <label class="st-storage-exempt"><input type="checkbox" ${exemptOn() ? 'checked' : ''}>
                ตั้ง "ยกเว้นดัชนี" ช่อง data (ประวัติ) และ specs (ทะเบียน) ใน Firebase แล้ว — คำนวณใหม่ตามนั้น</label>
            <p class="st-storage-note tr-muted">ตัวเลขนี้คำนวณในแอปตามสูตรของ Firestore (ข้อมูล + ดัชนี) จึงเป็นค่าประมาณ
                · หนังสือที่พิมพ์ไม่ได้เก็บเป็นไฟล์ จึงไม่ใช้พื้นที่</p>
            ${archiveHtml(docs[0])}`;
        body.querySelector('.st-storage-exempt input').onchange = e => {
            localStorage.setItem(EXEMPT_KEY, e.target.checked ? '1' : '0'); open();
        };
        wireArchive(body, docs[0]);
    }

    // ===== ย้ายประวัติเก่าออกไปเก็บ: ดาวน์โหลด Excel ก่อน แล้วค่อยลบออกจากฐานข้อมูล =====
    const recDate = d => {
        const sd = d.data && d.data['sign-date'];
        if (sd && /^\d{4}-\d{2}-\d{2}/.test(sd)) return sd.slice(0, 10);
        const ts = Number(d.timestamp);
        return ts ? new Date(ts).toISOString().slice(0, 10) : '';
    };
    function oldRecords(hist, years) {
        const cut = new Date(); cut.setFullYear(cut.getFullYear() - years);
        const cutIso = cut.toISOString().slice(0, 10);
        // ไม่ลบบันทึกที่เป็น "ครั้งล่าสุด" ของหม้อแปลงลูกใด (ยังใช้ออกหนังสือ/อ้างอิงอยู่)
        const keep = new Set(((window.TRUI && TRUI.data && TRUI.data()) || []).map(t => String(t.lastRecordId || '')).filter(Boolean));
        return (hist || []).filter(x => { const dt = recDate(x.d); return dt && dt < cutIso && !keep.has(String(x.id)); });
    }
    function archiveHtml(hist) {
        if (!hist) return '';
        return `<div class="st-archive">
            <h4>ย้ายประวัติเก่าออกไปเก็บ</h4>
            <p class="tr-muted">ดาวน์โหลดประวัติเก่าเป็นไฟล์ Excel ก่อน แล้วจึงลบออกจากระบบเพื่อคืนพื้นที่
                (บันทึกครั้งล่าสุดของหม้อแปลงแต่ละลูกจะไม่ถูกลบ) — ใช้เมื่อพื้นที่ใกล้เต็มเท่านั้น</p>
            <div class="st-archive-row">
                <label>ประวัติที่เก่ากว่า <select class="st-archive-years">
                    ${[3, 5, 7, 10].map(y => `<option value="${y}" ${y === 5 ? 'selected' : ''}>${y} ปี</option>`).join('')}
                </select></label>
                <span class="st-archive-count"></span>
            </div>
            <button type="button" class="tr-btn tr-btn-danger st-archive-go" disabled>ดาวน์โหลด Excel แล้วลบออกจากระบบ</button>
        </div>`;
    }
    function wireArchive(body, hist) {
        const box = body.querySelector('.st-archive');
        if (!box) return;
        const sel = box.querySelector('.st-archive-years'), cnt = box.querySelector('.st-archive-count'), go = box.querySelector('.st-archive-go');
        const refresh = () => {
            const list = oldRecords(hist, Number(sel.value));
            const size = list.length ? measure('transformer_history', list).total : 0;
            cnt.textContent = list.length ? `มี ${list.length.toLocaleString()} รายการ (≈ ${fmt(size)})` : 'ไม่มีรายการที่เก่าขนาดนั้น';
            go.disabled = !list.length;
        };
        sel.onchange = refresh; refresh();
        go.onclick = async () => {
            const years = Number(sel.value);
            const list = oldRecords(hist, years);
            if (!list.length) return;
            if (!confirm(`จะดาวน์โหลดประวัติที่เก่ากว่า ${years} ปี จำนวน ${list.length.toLocaleString()} รายการเป็นไฟล์ Excel\nจากนั้นจะถามยืนยันอีกครั้งก่อนลบ`)) return;
            go.disabled = true;
            const recs = list.map(x => Object.assign({ id: x.id }, x.d));
            const name = `ประวัติเก่ากว่า${years}ปี_สำรองเมื่อ_${new Date().toISOString().slice(0, 10)}.xlsx`;
            const ok = window.TRUI && TRUI.exportHistoryExcel ? await TRUI.exportHistoryExcel(recs, name) : false;
            if (!ok) { alert('ดาวน์โหลดไฟล์ไม่สำเร็จ จึงยังไม่ลบข้อมูล'); go.disabled = false; return; }
            await new Promise(r => setTimeout(r, 800));
            if (!confirm(`ดาวน์โหลดไฟล์ "${name}" แล้ว\nเปิดดูว่าไฟล์ครบแล้วใช่ไหม?\n\nกด ตกลง เพื่อลบ ${list.length.toLocaleString()} รายการออกจากระบบ (กู้คืนในแอปไม่ได้)`)) {
                go.disabled = false; return;
            }
            try {
                for (let i = 0; i < list.length; i += 400) {
                    const batch = db.batch();
                    list.slice(i, i + 400).forEach(x => batch.delete(db.collection('transformer_history').doc(String(x.id))));
                    await (window.settleWrite ? settleWrite(batch.commit()) : batch.commit());
                }
                if (window.HistoryStore && HistoryStore.invalidate) HistoryStore.invalidate();
                if (window.TRUI && TRUI.toast) TRUI.toast(`ลบประวัติเก่า ${list.length.toLocaleString()} รายการแล้ว`);
                open();
            } catch (e) {
                console.error(e);
                alert('ลบไม่สำเร็จ: ' + e.message);
                go.disabled = false;
            }
        };
    }

    window.TRStorage = { open, measure };
})();
