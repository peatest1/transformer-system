// รูปถ่ายประกอบการบำรุงรักษา (ก่อนทำ / หลังทำ) — เก็บใน Google Drive ผ่าน Google Apps Script
// ในบันทึก (Firestore) เก็บแค่รหัสไฟล์ ในช่องซ่อน #photos-json → ไปกับลูปบันทึก/โหลด/ล้างฟอร์มเดิมของ script.js
(function () {
    'use strict';
    const CONFIG_ID = '_config_photos';
    const MAX = 10;
    const MAX_SIDE = 1600, QUALITY = 0.78;          // ย่อรูปเหลือ ~150–300 KB
    const G = { b: 'ก่อนดำเนินการ', a: 'หลังดำเนินการ' };
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    let cfg = null, cfgLoaded = false;
    const cache = new Map();                         // fileId → dataURL
    const loading = new Map();                       // fileId → Promise
    let items = { b: [], a: [] };                    // { id, status: ok|uploading|fail|loading|missing, url, data }
    let removed = [];                                // รหัสไฟล์ที่กดลบในฟอร์ม → ลบจริงหลังบันทึก

    // ===== ตั้งค่า =====
    async function loadCfg(force) {
        if (cfgLoaded && !force) return cfg;
        try {
            const doc = window.TRUI && TRUI.getConfig ? await TRUI.getConfig(CONFIG_ID) : null;
            cfg = doc && doc.url ? { url: doc.url, keep: doc.keep || '1' } : null;
            cfgLoaded = true;
        } catch (e) { /* ออฟไลน์ */ }
        return cfg;
    }
    const ready = () => !!(cfg && cfg.url);

    async function call(action, payload, url) {
        const u = url || (cfg && cfg.url);
        if (!u) throw new Error('ยังไม่ได้ตั้งค่าที่เก็บรูป');
        const user = window.firebase && firebase.auth && firebase.auth().currentUser;
        if (!user) throw new Error('ยังไม่ได้ล็อกอิน');
        const token = await user.getIdToken();
        // text/plain = simple request (ไม่มี preflight) ที่ Apps Script รับได้
        const res = await fetch(u, { method: 'POST', body: JSON.stringify(Object.assign({ action, token }, payload || {})) });
        const out = await res.json();
        if (!out.ok) throw new Error(out.error || 'ไม่สำเร็จ');
        return out;
    }

    // ===== ย่อรูป =====
    function compress(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
                const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
                const c = document.createElement('canvas');
                c.width = w; c.height = h;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                URL.revokeObjectURL(url);
                resolve(c.toDataURL('image/jpeg', QUALITY));
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดไฟล์รูปไม่ได้')); };
            img.src = url;
        });
    }

    // ===== สถานะในฟอร์ม =====
    const total = () => items.b.length + items.a.length;
    const busy = () => items.b.concat(items.a).some(x => x.status === 'uploading');
    const failed = () => items.b.concat(items.a).filter(x => x.status === 'fail').length;

    function readInput() {
        try { const v = JSON.parse(($('photos-json') || {}).value || '{}'); return { b: v.b || [], a: v.a || [] }; }
        catch (e) { return { b: [], a: [] }; }
    }
    function writeInput() {
        const el = $('photos-json');
        if (!el) return;
        const ids = g => items[g].filter(x => x.id).map(x => x.id);
        el.value = (ids('b').length || ids('a').length) ? JSON.stringify({ b: ids('b'), a: ids('a') }) : '';
    }

    // เรียกหลังโหลดบันทึกลงฟอร์ม / ล้างฟอร์ม
    function fromInput() {
        const v = readInput();
        removed = [];
        ['b', 'a'].forEach(g => {
            items[g] = v[g].map(id => ({ id, status: cache.has(id) ? 'ok' : 'loading', url: cache.get(id) || '' }));
        });
        render();
        if (total()) loadCfg(!ready()).then(() => fetchMissing().then(render));
    }

    function fetchOne(id) {
        if (cache.has(id)) return Promise.resolve(cache.get(id));
        if (loading.has(id)) return loading.get(id);
        const p = call('get', { ids: [id] }).then(out => {
            const url = out.files && out.files[id];
            if (url) cache.set(id, url);
            return url || null;
        }).catch(() => null).finally(() => loading.delete(id));
        loading.set(id, p);
        return p;
    }
    async function fetchMissing() {
        const list = items.b.concat(items.a).filter(x => x.id && !cache.has(x.id));
        if (!list.length) return;
        if (!ready()) { list.forEach(x => { x.status = 'missing'; }); return; }
        // ทีละ 3 รูปพร้อมกัน
        let i = 0;
        const worker = async () => {
            while (i < list.length) {
                const x = list[i++];
                const url = await fetchOne(x.id);
                x.url = url || ''; x.status = url ? 'ok' : 'missing';
                render();
            }
        };
        await Promise.all([worker(), worker(), worker()]);
    }
    // ให้แน่ใจว่ารูปของบันทึกที่อยู่ในฟอร์มโหลดครบก่อนสร้างหน้าพิมพ์ (รอไม่เกิน 20 วินาที)
    async function ensure() {
        const v = readInput();
        if (!v.b.length && !v.a.length) return;
        await loadCfg(!ready());
        await Promise.race([
            Promise.all(v.b.concat(v.a).map(id => ready() ? fetchOne(id) : null)),
            new Promise(r => setTimeout(r, 20000))
        ]);
    }

    async function add(g, files) {
        await loadCfg(!ready());
        if (!ready()) { alert('ยังไม่ได้ตั้งค่าที่เก็บรูป (Google Drive)\nไปที่ ตั้งค่า → รูปถ่าย (Google Drive)'); return; }
        const list = Array.from(files || []).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|heic|webp)$/i.test(f.name));
        const room = MAX - total();
        if (list.length > room) alert(`ใส่รูปได้รวมไม่เกิน ${MAX} รูป — จะเพิ่มให้ ${Math.max(0, room)} รูปแรก`);
        for (const f of list.slice(0, Math.max(0, room))) {
            const it = { status: 'uploading', url: '' };
            items[g].push(it);
            render();
            try { it.data = await compress(f); it.url = it.data; }
            catch (e) { items[g].splice(items[g].indexOf(it), 1); render(); alert(e.message); continue; }
            render();
            upload(it, g);
        }
    }
    async function upload(it, g) {
        it.status = 'uploading'; render();
        try {
            const pea = (($('trans-id') || {}).value || '').trim();
            const date = (($('sign-date') || {}).value || '') || new Date().toISOString().slice(0, 10);
            const year = String(Number(date.slice(0, 4)) + 543);
            const n = items[g].indexOf(it) + 1;
            const out = await call('upload', {
                data: it.data.split(',')[1], mime: 'image/jpeg', pea, year,
                name: `${pea || 'PEA'}_${date}_${g === 'b' ? 'ก่อน' : 'หลัง'}${n}_${Date.now() % 100000}.jpg`
            });
            it.id = out.id; it.status = 'ok';
            cache.set(out.id, it.data);
            delete it.data;
            writeInput();
        } catch (e) {
            console.warn('อัปโหลดรูปไม่สำเร็จ:', e);
            it.status = 'fail';
        }
        render();
    }
    function removeAt(g, i) {
        const it = items[g][i];
        if (!it || it.status === 'uploading') return;
        if (it.id) removed.push(it.id);
        items[g].splice(i, 1);
        writeInput(); render();
    }
    function retry(g, i) { const it = items[g][i]; if (it && it.status === 'fail' && it.data) upload(it, g); }

    // ===== แสดงในฟอร์ม =====
    function render() {
        const box = $('photo-section');
        if (!box) return;
        ['b', 'a'].forEach(g => {
            const grid = box.querySelector(`.ph-grid[data-g="${g}"]`);
            if (!grid) return;
            grid.innerHTML = items[g].map((x, i) => `
                <div class="ph-thumb ph-${x.status}" data-g="${g}" data-i="${i}">
                    ${x.url ? `<img src="${x.url}" alt="">` : ''}
                    <span class="ph-state">${{ uploading: 'กำลังอัปโหลด...', fail: 'อัปโหลดไม่สำเร็จ<br>แตะเพื่อลองใหม่', loading: 'กำลังโหลด...', missing: 'ไม่พบรูป' }[x.status] || ''}</span>
                    ${x.status !== 'uploading' ? `<button type="button" class="ph-x" aria-label="ลบรูป" data-g="${g}" data-i="${i}">&times;</button>` : ''}
                </div>`).join('');
        });
        const full = total() >= MAX;
        box.querySelectorAll('.ph-add').forEach(b => { b.disabled = full; });
        const cnt = box.querySelector('.ph-count');
        if (cnt) cnt.textContent = `${total()}/${MAX} รูป`;
        const note = box.querySelector('.ph-setup');
        if (note) note.hidden = !cfgLoaded || ready();
    }

    function wireForm() {
        const box = $('photo-section');
        if (!box || box.dataset.wired) return;
        box.dataset.wired = '1';
        box.addEventListener('click', e => {
            const x = e.target.closest('.ph-x');
            if (x) { e.preventDefault(); if (confirm('ลบรูปนี้?')) removeAt(x.dataset.g, Number(x.dataset.i)); return; }
            const t = e.target.closest('.ph-thumb.ph-fail');
            if (t) { retry(t.dataset.g, Number(t.dataset.i)); return; }
            const a = e.target.closest('.ph-add');
            if (a) { e.preventDefault(); box.querySelector(`.ph-file[data-g="${a.dataset.g}"]`).click(); return; }
            const s = e.target.closest('.ph-setup-btn');
            if (s) { e.preventDefault(); openSettings(); }
        });
        box.querySelectorAll('.ph-file').forEach(inp => inp.addEventListener('change', () => {
            const files = inp.files; add(inp.dataset.g, files).finally(() => { inp.value = ''; });
        }));
        // กันบันทึก/พิมพ์ขณะรูปยังอัปโหลดไม่เสร็จ
        ['btn-save-only', 'btn-print-bottom'].forEach(id => {
            const btn = $(id);
            if (!btn) return;
            btn.addEventListener('click', e => {
                if (busy()) { e.preventDefault(); e.stopImmediatePropagation(); alert('กำลังอัปโหลดรูป รอสักครู่แล้วกดใหม่อีกครั้ง'); return; }
                const n = failed();
                if (n) {
                    if (!confirm(`มีรูป ${n} รูปที่อัปโหลดไม่สำเร็จ (อาจไม่มีสัญญาณ)\n\nกด ตกลง = บันทึกโดยไม่มีรูปเหล่านี้\nกด ยกเลิก = กลับไปแตะรูปเพื่ออัปโหลดใหม่`)) {
                        e.preventDefault(); e.stopImmediatePropagation(); return;
                    }
                    ['b', 'a'].forEach(g => { items[g] = items[g].filter(x => x.status !== 'fail'); });
                    writeInput(); render();
                }
            }, true);
        });
        loadCfg().then(render);
    }

    // ===== หน้าพิมพ์ "ภาพถ่ายประกอบ" (ต่อจากแบบบันทึกผล) =====
    function thDate(iso) {
        if (!iso) return '';
        const M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
        const [y, m, d] = iso.split('-').map(Number);
        return y ? `${d} ${M[m - 1]} ${y + 543}` : '';
    }
    function printHtml(logo) {
        const v = readInput();
        const n = v.b.length + v.a.length;
        if (!n) return '';
        const cols = n <= 4 ? 2 : 3;
        const val = id => (($(id) || {}).value || '').trim();
        const group = g => v[g].length ? `
            <div class="pp-group">
                <div class="pp-gtitle">${G[g]} <span>(${v[g].length} รูป)</span></div>
                <div class="pp-grid pp-c${cols}">
                    ${v[g].map((id, i) => `<figure class="pp-cell">
                        <div class="pp-img">${cache.get(id) ? `<img src="${cache.get(id)}" alt="">` : '<span>โหลดรูปไม่สำเร็จ</span>'}</div>
                        <figcaption>${g === 'b' ? 'ก่อน' : 'หลัง'} ${i + 1}</figcaption></figure>`).join('')}
                </div></div>` : '';
        return `
            <div class="print-page pp-page">
                <div class="p-header-row">
                    <div class="p-logo-left">${logo ? `<img src="${logo}" alt="PEA Logo" />` : ''}</div>
                    <div class="p-header-center">
                        <div class="p-subtitle">ภาพถ่ายประกอบการบำรุงรักษาหม้อแปลง</div>
                        <div class="p-header-sub">PEA Transformer Maintenance Photos</div>
                    </div>
                    <div class="p-logo-right"></div>
                </div>
                <div class="pp-meta">
                    <span>หมายเลข PEA <b>${esc(val('trans-id')) || '-'}</b></span>
                    <span>สถานที่ <b>${esc(val('location')) || '-'}</b></span>
                    <span>วันที่ <b>${esc(thDate(val('sign-date'))) || '-'}</b></span>
                </div>
                ${group('b')}${group('a')}
            </div>`;
    }

    // ===== หลังบันทึก: ลบรูปที่กดลบ + เก็บรูปย้อนหลังตามที่ตั้งไว้ =====
    async function afterSave(record) {
        try {
            await loadCfg(!ready());
            if (!ready()) return;
            if (removed.length) { const ids = removed.slice(); removed = []; await call('delete', { ids }).catch(() => {}); }
            const keep = Number(cfg.keep || 1);
            if (!keep || cfg.keep === 'all') return;
            const mine = (() => { try { const v = JSON.parse((record.data || {})['photos-json'] || '{}'); return (v.b || []).length + (v.a || []).length; } catch (e) { return 0; } })();
            if (!mine || !record.peaId || !window.HistoryStore) return;
            const recs = (await HistoryStore.all({ maxAge: 0 })).filter(r => r && r.peaId === record.peaId && String(r.id) !== String(record.id));
            const withPhotos = recs.map(r => {
                let v = {}; try { v = JSON.parse((r.data || {})['photos-json'] || '{}'); } catch (e) { /* ignore */ }
                return { r, ids: (v.b || []).concat(v.a || []), date: (r.data && r.data['sign-date']) || new Date(Number(r.timestamp) || 0).toISOString().slice(0, 10) };
            }).filter(x => x.ids.length).sort((a, b) => b.date.localeCompare(a.date));
            const recDate = (record.data && record.data['sign-date']) || '9999';
            // นับรอบที่บันทึกนี้เป็นรอบที่ 1 → เก็บรอบเก่าไว้อีก keep-1 รอบ (เฉพาะรอบที่เก่ากว่าบันทึกนี้)
            const older = withPhotos.filter(x => x.date <= recDate);
            const drop = older.slice(Math.max(0, keep - 1));
            for (const x of drop) {
                await call('delete', { ids: x.ids }).catch(() => {});
                await db.collection('transformer_history').doc(String(x.r.id))
                    .set({ data: { 'photos-json': '', 'photos-removed': new Date().toISOString().slice(0, 10) } }, { merge: true });
            }
            if (drop.length && HistoryStore.invalidate) HistoryStore.invalidate();
        } catch (e) { console.warn('จัดการรูปเก่าไม่สำเร็จ:', e); }
    }
    // ลบบันทึกทั้งรายการ → ลบรูปของบันทึกนั้นด้วย
    async function onRecordDeleted(id) {
        try {
            await loadCfg();
            if (!ready()) return;
            const snap = await db.collection('transformer_history').doc(String(id)).get();
            if (!snap.exists) return;
            const v = JSON.parse(((snap.data() || {}).data || {})['photos-json'] || '{}');
            const ids = (v.b || []).concat(v.a || []);
            if (ids.length) await call('delete', { ids });
        } catch (e) { /* ไม่มีรูป */ }
    }

    // ===== หน้าตั้งค่า =====
    function openSettings() {
        let m = $('ph-settings-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'ph-settings-modal';
            m.className = 'tr-modal';
            m.setAttribute('role', 'dialog');
            m.setAttribute('aria-modal', 'true');
            m.innerHTML = `<div class="tr-modal-box ph-set-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">รูปถ่าย (Google Drive)</h3>
                    <button type="button" class="tr-modal-x" aria-label="ปิด">&times;</button></div>
                <div class="tr-modal-body">
                    <ol class="ph-steps">
                        <li>ใช้ Gmail ที่จะเก็บรูป เปิด <b>script.google.com</b> → New project</li>
                        <li>กด <button type="button" class="tr-btn tr-btn-sm ph-copy">คัดลอกโค้ด</button> แล้ววางแทนโค้ดเดิมทั้งหมด → Save</li>
                        <li>Deploy → New deployment → ชนิด <b>Web app</b> · Execute as: <b>Me</b> · Who has access: <b>Anyone</b> → Deploy → อนุญาตสิทธิ์</li>
                        <li>คัดลอก <b>Web app URL</b> (ลงท้ายด้วย /exec) มาวางด้านล่าง แล้วกดทดสอบ</li>
                    </ol>
                    <label class="ph-lbl">Web app URL<input type="url" class="ph-url" placeholder="https://script.google.com/macros/s/.../exec"></label>
                    <label class="ph-lbl">เก็บรูปย้อนหลังของหม้อแปลงแต่ละลูก
                        <select class="ph-keep">
                            <option value="1">เฉพาะรอบล่าสุด (ลบรูปรอบก่อนเมื่อมีรูปรอบใหม่)</option>
                            <option value="2">2 รอบล่าสุด</option>
                            <option value="3">3 รอบล่าสุด</option>
                            <option value="all">เก็บทั้งหมด (ไม่ลบอัตโนมัติ)</option>
                        </select></label>
                    <p class="ph-msg tr-muted"></p>
                </div>
                <div class="tr-modal-foot">
                    <button type="button" class="tr-btn tr-btn-ghost ph-test">ทดสอบการเชื่อมต่อ</button>
                    <button type="button" class="tr-btn tr-btn-primary ph-save">บันทึก</button>
                </div></div>`;
            const hide = () => m.classList.remove('show');
            m.addEventListener('click', e => { if (e.target === m) hide(); });
            m.querySelector('.tr-modal-x').onclick = hide;
            const msg = t => { m.querySelector('.ph-msg').innerHTML = t; };
            m.querySelector('.ph-copy').onclick = async () => {
                try {
                    const code = await (await fetch('apps-script/photos.gs', { cache: 'no-cache' })).text();
                    await navigator.clipboard.writeText(code);
                    msg('คัดลอกโค้ดแล้ว ✓ ไปวางใน script.google.com ได้เลย');
                } catch (e) { msg('คัดลอกไม่สำเร็จ — เปิดไฟล์ <a href="apps-script/photos.gs" target="_blank">apps-script/photos.gs</a> แล้วคัดลอกเอง'); }
            };
            m.querySelector('.ph-test').onclick = async () => {
                const url = m.querySelector('.ph-url').value.trim();
                if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { msg('URL ต้องขึ้นต้นด้วย https://script.google.com/ และลงท้ายด้วย /exec'); return; }
                msg('กำลังทดสอบ...');
                try {
                    const out = await call('ping', {}, url);
                    msg(`เชื่อมต่อสำเร็จ ✓ รูปจะเก็บในโฟลเดอร์ <a href="${esc(out.folder)}" target="_blank" rel="noopener">รูปบำรุงรักษาหม้อแปลง</a>`);
                } catch (e) { msg('เชื่อมต่อไม่สำเร็จ: ' + esc(e.message) + ' — ตรวจว่า Deploy เป็น Web app และ Who has access เป็น Anyone'); }
            };
            m.querySelector('.ph-save').onclick = async () => {
                const url = m.querySelector('.ph-url').value.trim();
                if (url && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { msg('URL ไม่ถูกต้อง'); return; }
                try {
                    await TRUI.setConfig(CONFIG_ID, { url, keep: m.querySelector('.ph-keep').value });
                    await loadCfg(true); render(); hide();
                    if (TRUI.toast) TRUI.toast('บันทึกการตั้งค่ารูปถ่ายแล้ว');
                } catch (e) { msg('บันทึกไม่สำเร็จ: ' + esc(e.message)); }
            };
            document.body.appendChild(m);
        }
        m.querySelector('.ph-msg').textContent = '';
        loadCfg(true).then(c => {
            m.querySelector('.ph-url').value = (c && c.url) || '';
            m.querySelector('.ph-keep').value = (c && c.keep) || '1';
        });
        m.classList.add('show');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireForm);
    else wireForm();

    window.TRPhotos = { fromInput, ensure, printHtml, afterSave, onRecordDeleted, openSettings, busy, failed, _cache: cache };
})();
