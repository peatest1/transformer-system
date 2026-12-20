// ระดับสมาชิก: ผู้ดูแลระบบ (admin) / สมาชิก (member)
// - roles/{uid}  { role: 'admin' }      ไม่มีเอกสาร = สมาชิกทั่วไป
// - meta/adminLock                      มีแล้ว = ตั้งผู้ดูแลคนแรกไปแล้ว (ปุ่ม "ตั้งฉันเป็นผู้ดูแล" จะหายไป)
// เมนูที่มี class="admin-only" เห็นเฉพาะผู้ดูแล (กฎ Firestore บังคับซ้ำอีกชั้น)
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const LABEL = { admin: 'ผู้ดูแลระบบ', member: 'สมาชิก' };
    // แผนก: ผบส. = บริการและลูกค้าสัมพันธ์ · ผมต. = มิเตอร์และหม้อแปลง
    // เลือกตอนสมัคร (users/{uid}.dept) · ผู้ดูแลเปลี่ยนให้ได้ (roles/{uid}.dept มาก่อน)
    const DEPT = { pbs: 'ผบส.', pmt: 'ผมต.' };
    const DEPT_FULL = { pbs: 'ผบส. · บริการและลูกค้าสัมพันธ์', pmt: 'ผมต. · มิเตอร์และหม้อแปลง' };

    // state.mode: 'admin' | 'member' | 'legacy' (กฎ Firestore ยังไม่อัปเดต → เปิดทุกเมนูเหมือนเดิม)
    const state = { uid: null, mode: null, locked: null, dept: null };

    function me() { try { return JSON.parse(localStorage.getItem('pea_current_user') || '{}'); } catch (e) { return {}; } }
    function apply() {
        const admin = state.mode === 'admin' || state.mode === 'legacy';
        document.documentElement.classList.toggle('is-admin', admin);
        renderProfile();
    }
    // ใช้ค่าที่จำไว้ก่อน กันเมนูกะพริบตอนเปิดแอป
    (function fromCache() {
        const u = me();
        const c = u.uid && localStorage.getItem('pea_role_' + u.uid);
        if (c) { state.uid = u.uid; state.mode = c; document.documentElement.classList.toggle('is-admin', c === 'admin' || c === 'legacy'); }
        const d = u.uid && localStorage.getItem('pea_dept_' + u.uid);
        if (d) state.dept = d;
    })();

    async function refresh() {
        if (window.waitAuth) { try { await waitAuth(); } catch (e) { /* ignore */ } }
        const user = window.firebase && firebase.auth && firebase.auth().currentUser;
        const uid = (user && user.uid) || me().uid;
        if (!uid || typeof db === 'undefined' || !db) return state.mode;
        state.uid = uid;
        try {
            const [r, lock, u] = await Promise.all([
                db.collection('roles').doc(uid).get(),
                db.collection('meta').doc('adminLock').get(),
                db.collection('users').doc(uid).get().catch(() => null)
            ]);
            const rd = (r.exists && r.data()) || {};
            state.mode = rd.role === 'admin' ? 'admin' : 'member';
            state.locked = lock.exists;
            const ud = (u && u.exists && u.data()) || {};
            state.dept = DEPT[rd.dept] ? rd.dept : (DEPT[ud.dept] ? ud.dept : null);
        } catch (e) {
            if (e && /permission/i.test(e.code || e.message || '')) { state.mode = 'legacy'; state.locked = null; }
            else if (!state.mode) state.mode = 'member';      // ออฟไลน์: ใช้ค่าที่จำไว้
        }
        localStorage.setItem('pea_role_' + uid, state.mode);
        if (state.dept) localStorage.setItem('pea_dept_' + uid, state.dept); else localStorage.removeItem('pea_dept_' + uid);
        apply();
        window.dispatchEvent(new Event('tr-role-ready'));
        return state.mode;
    }
    const isAdmin = () => state.mode === 'admin' || state.mode === 'legacy';
    const dept = () => state.dept;
    // ทำขั้นของแผนกนี้ได้ไหม (ผู้ดูแลทำแทนได้ทุกแผนก)
    const canAct = owner => isAdmin() || (!!state.dept && state.dept === owner);

    function guard(fn) {
        return function () {
            if (!isAdmin()) { alert('เมนูนี้สำหรับผู้ดูแลระบบเท่านั้น'); return; }
            return fn.apply(this, arguments);
        };
    }

    // ===== แสดงบทบาทในการ์ดผู้ใช้ (หน้าตั้งค่า) =====
    function renderProfile() {
        const box = $('role-box');
        if (!box) return;
        if (!state.mode) { box.innerHTML = ''; return; }
        let html = `<span class="role-pill role-${state.mode === 'legacy' ? 'admin' : state.mode}">${state.mode === 'member' ? LABEL.member : LABEL.admin}</span>` +
            (state.dept ? `<span class="role-pill role-dept">${DEPT_FULL[state.dept]}</span>` : '');
        if (!state.dept && state.mode === 'member') html += `<p class="role-note">ยังไม่ได้กำหนดแผนก แจ้งผู้ดูแลระบบให้กำหนดให้</p>`;
        if (state.mode === 'legacy') {
            html += `<p class="role-note">ยังไม่ได้อัปเดต Firestore Rules</p>`;
        } else if (state.mode === 'member' && state.locked === false) {
            html += `<button type="button" class="hs-btn-sm hs-btn-sm-primary role-claim">ตั้งฉันเป็นผู้ดูแลระบบ</button>`;
        }
        box.innerHTML = html;
        const c = box.querySelector('.role-claim');
        if (c) c.onclick = claim;
    }

    async function claim() {
        if (!confirm('ตั้งบัญชีนี้เป็นผู้ดูแลระบบ?\n\nผู้ดูแลจะเห็นเมนูตั้งค่าพิเศษ (พื้นที่เก็บข้อมูล, รูปถ่าย Google Drive, สมาชิก)\nและแต่งตั้งคนอื่นเป็นผู้ดูแลได้ภายหลัง')) return;
        try {
            const u = me();
            const now = Date.now();
            const batch = db.batch();
            batch.set(db.collection('roles').doc(state.uid), { role: 'admin', name: u.name || '', at: now });
            batch.set(db.collection('meta').doc('adminLock'), { uid: state.uid, at: now });
            await batch.commit();
            await refresh();
            if (window.TRUI && TRUI.toast) TRUI.toast('คุณเป็นผู้ดูแลระบบแล้ว');
        } catch (e) {
            console.error(e);
            alert('ตั้งไม่สำเร็จ (อาจมีผู้ดูแลอยู่แล้ว หรือยังไม่ได้อัปเดตกฎ Firestore): ' + e.message);
            refresh();
        }
    }

    // ===== จัดการสมาชิก (เฉพาะผู้ดูแล) =====
    async function openMembers() {
        let m = $('role-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'role-modal';
            m.className = 'tr-modal';
            m.setAttribute('role', 'dialog');
            m.setAttribute('aria-modal', 'true');
            m.innerHTML = `<div class="tr-modal-box role-box-modal">
                <div class="tr-modal-head"><h3 class="tr-modal-title">สมาชิกและสิทธิ์</h3>
                    <button type="button" class="tr-modal-x" aria-label="ปิด">&times;</button></div>
                <div class="tr-modal-body role-body"></div>
                <div class="tr-modal-foot"><button type="button" class="tr-btn tr-btn-ghost role-close">ปิด</button></div></div>`;
            const hide = () => m.classList.remove('show');
            m.addEventListener('click', e => { if (e.target === m) hide(); });
            m.querySelector('.tr-modal-x').onclick = hide;
            m.querySelector('.role-close').onclick = hide;
            document.body.appendChild(m);
        }
        const body = m.querySelector('.role-body');
        body.innerHTML = '<p class="tr-muted">กำลังโหลด...</p>';
        m.classList.add('show');
        try {
            const [us, rs] = await Promise.all([db.collection('users').get(), db.collection('roles').get()]);
            const roles = {}, rdept = {};
            rs.docs.forEach(d => { const x = d.data() || {}; roles[d.id] = x.role; rdept[d.id] = x.dept; });
            const deptOf = u => DEPT[rdept[u.uid]] ? rdept[u.uid] : (DEPT[u.dept] ? u.dept : '');
            const list = us.docs.map(d => Object.assign({ uid: d.id }, d.data()))
                .sort((a, b) => ((roles[b.uid] === 'admin') - (roles[a.uid] === 'admin')) || String(a.name || '').localeCompare(String(b.name || ''), 'th'));
            body.innerHTML = `<div class="role-list">${list.map(u => `
                    <div class="role-row">
                        <div class="role-who"><strong>${esc(u.name || 'ไม่ระบุชื่อ')}${u.uid === state.uid ? ' <em>(คุณ)</em>' : ''}</strong>
                            <span>${esc([u.position, u.email].filter(Boolean).join(' · '))}</span></div>
                        <select data-dept="${esc(u.uid)}" aria-label="แผนก" class="${deptOf(u) ? '' : 'role-missing'}">
                            <option value="" ${deptOf(u) ? '' : 'selected'} disabled>เลือกแผนก</option>
                            <option value="pbs" ${deptOf(u) === 'pbs' ? 'selected' : ''}>${DEPT.pbs}</option>
                            <option value="pmt" ${deptOf(u) === 'pmt' ? 'selected' : ''}>${DEPT.pmt}</option>
                        </select>
                        <select data-uid="${esc(u.uid)}" aria-label="สิทธิ์" ${u.uid === state.uid ? 'disabled title="เปลี่ยนสิทธิ์ตัวเองไม่ได้ (กันไม่ให้ระบบไม่มีผู้ดูแล)"' : ''}>
                            <option value="member" ${roles[u.uid] === 'admin' ? '' : 'selected'}>${LABEL.member}</option>
                            <option value="admin" ${roles[u.uid] === 'admin' ? 'selected' : ''}>${LABEL.admin}</option>
                        </select>
                    </div>`).join('')}</div>`;
            body.querySelectorAll('select[data-uid]').forEach(sel => sel.onchange = async () => {
                const uid = sel.dataset.uid, role = sel.value;
                const name = sel.closest('.role-row').querySelector('strong').textContent;
                if (!confirm(`เปลี่ยน "${name}" เป็น${LABEL[role]}?`)) { sel.value = role === 'admin' ? 'member' : 'admin'; return; }
                try {
                    const ref = db.collection('roles').doc(uid);
                    // ใช้ merge เพื่อไม่ให้แผนกที่ผู้ดูแลกำหนดไว้หายไป
                    await ref.set({ role, by: state.uid, at: Date.now() }, { merge: true });
                    if (window.TRUI && TRUI.toast) TRUI.toast('บันทึกสิทธิ์แล้ว');
                } catch (e) {
                    alert('บันทึกไม่สำเร็จ: ' + e.message);
                    sel.value = role === 'admin' ? 'member' : 'admin';
                }
            });
            body.querySelectorAll('select[data-dept]').forEach(sel => {
                let prev = sel.value;
                sel.onchange = async () => {
                    const uid = sel.dataset.dept, d = sel.value;
                    try {
                        // ของตัวเอง: เก็บในโปรไฟล์ (กฎไม่ให้ผู้ดูแลแก้เอกสารสิทธิ์ของตัวเอง)
                        if (uid === state.uid) await db.collection('users').doc(uid).set({ dept: d }, { merge: true });
                        else await db.collection('roles').doc(uid).set({ dept: d, by: state.uid, at: Date.now() }, { merge: true });
                        prev = d;
                        sel.classList.remove('role-missing');
                        if (uid === state.uid) refresh();
                        if (window.TRUI && TRUI.toast) TRUI.toast('บันทึกแผนกแล้ว');
                    } catch (e) {
                        alert('บันทึกไม่สำเร็จ: ' + e.message);
                        sel.value = prev;
                    }
                };
            });
        } catch (e) {
            body.innerHTML = `<p class="role-note">โหลดรายชื่อไม่ได้: ${esc(e.message)}<br>ตรวจว่าได้วางกฎ Firestore ใหม่แล้ว</p>`;
        }
    }

    function init() {
        renderProfile();
        refresh();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.TRRoles = { refresh, isAdmin, dept, canAct, DEPT, DEPT_FULL, openMembers: guard(openMembers), guard, state };
})();

// เมนูผู้ดูแล: กันเปิดผ่านทางอื่นด้วย (นอกจากซ่อนปุ่ม)
(function () {
    if (!window.TRRoles) return;
    if (window.TRStorage && TRStorage.open) TRStorage.open = TRRoles.guard(TRStorage.open);
    if (window.TRPhotos && TRPhotos.openSettings) TRPhotos.openSettings = TRRoles.guard(TRPhotos.openSettings);
})();
