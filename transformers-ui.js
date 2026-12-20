// =====================================================================
// ทะเบียนหม้อแปลง + แดชบอร์ดแผนบำรุงรักษา (หน้าจอ + Firestore)
// ต้องโหลดหลัง firebase-config.js, transformers-core.js และ script.js
// ข้อมูลอยู่ใน Firestore collection "transformers" (doc id = เลข PEA)
// =====================================================================
(function () {
    'use strict';

    const COLLECTION = 'transformers';
    const SHEETJS_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    const C = window.TRCore;

    const STATUS = {
        overdue:  { label: 'เกินวาระ',     cls: 'tr-st-overdue' },
        dueSoon:  { label: 'ใกล้วาระ',      cls: 'tr-st-soon' },
        ok:       { label: 'ยังไม่ถึงวาระ', cls: 'tr-st-ok' },
        unknown:  { label: 'ไม่ทราบวาระ',  cls: 'tr-st-unknown' },
        inactive: { label: 'เลิกใช้งาน',    cls: 'tr-st-inactive' }
    };

    // สถานะการติดต่อผู้ใช้ไฟ (ค่าเดียวกับคอลัมน์ "สถานะอัพเดต" ใน Google Sheet)
    const CONTACT = [
        { v: 'รอการตอบรับ',                 cls: 'tr-ct-wait' },
        { v: 'บำรุงรักษาแล้วเสร็จ',          cls: 'tr-ct-done' },
        { v: 'ตอบรับแล้ว',                  cls: 'tr-ct-yes' },
        { v: 'ไม่ประสงค์ดำเนินการ',          cls: 'tr-ct-no' },
        { v: 'บำรุงรักษาฟรี (อยู่ในประกัน)', cls: 'tr-ct-free' },
        { v: 'ติดตั้งใหม่',                  cls: 'tr-ct-new' },
        { v: 'ยกเลิกการใช้งาน',              cls: 'tr-ct-cancel' }
    ];
    function contactOf(t) {
        const raw = String((t && t.customerStatus) || '').trim();
        if (!raw) return null;
        const norm = raw.replace(/\s+/g, '');
        const by = v => CONTACT.find(c => c.v === v);
        if (/รอ.*ตอบรับ/.test(norm)) return by('รอการตอบรับ');
        if (/แล้วเสร็จ|บำรุงรักษาแล้ว/.test(norm)) return by('บำรุงรักษาแล้วเสร็จ');
        if (/ไม่ประสงค์|ไม่ตอบรับ/.test(norm)) return by('ไม่ประสงค์ดำเนินการ');
        if (/ตอบรับ/.test(norm)) return by('ตอบรับแล้ว');
        if (/ประกัน|ฟรี/.test(norm)) return by('บำรุงรักษาฟรี (อยู่ในประกัน)');
        if (/ติดตั้งใหม่/.test(norm)) return by('ติดตั้งใหม่');
        if (/ยกเลิก/.test(norm)) return by('ยกเลิกการใช้งาน');
        return { v: raw, cls: 'tr-ct-other' };
    }
    // อยู่ในประกัน: เก็บแยกจากสถานะการติดต่อ — บำรุงรักษาเสร็จแล้วก็ยังขึ้นว่าอยู่ในประกัน
    const FREE = 'บำรุงรักษาฟรี (อยู่ในประกัน)';
    function isWarranty(t) {
        if (!t) return false;
        if (t.warranty === true) return true;
        const c = contactOf(t);
        return t.warranty !== false && !!c && c.v === FREE;
    }
    function contactBadge(t) {
        const c = contactOf(t);
        return (c ? `<span class="tr-badge ${c.cls}">${esc(c.v)}</span>` : '') +
            (isWarranty(t) && !(c && c.v === FREE) ? '<span class="tr-badge tr-ct-free">อยู่ในประกัน</span>' : '');
    }

    const state = {
        list: [],            // หม้อแปลงทั้งหมด (พร้อม _due)
        loaded: false,
        loading: null,
        filter: 'all',       // all | overdue | dueSoon | ok | unknown | inactive | doneThisMonth | review
        sort: { key: 'due', dir: 1 },   // เรียงตาม: status | pea | name | kva | last | due (dir 1 = น้อยไปมาก)
        group: 'all',
        contact: 'all',      // all | none | ค่าใน CONTACT
        query: '',
        pendingImport: null,
        currentId: null      // หม้อแปลงที่กำลังกรอกฟอร์มบำรุงรักษา
    };

    // ---------- ตัวช่วย ----------
    const $ = id => document.getElementById(id);
    function esc(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    function thDate(iso) {
        if (!iso) return '-';
        const [y, m, d] = iso.split('-').map(Number);
        return `${d} ${TH_MON[m - 1]} ${y + 543}`;
    }
    function dueText(d) {
        if (d.daysLeft === null || d.daysLeft === undefined) return '';
        if (d.daysLeft < 0) return `เกิน ${-d.daysLeft} วัน`;
        if (d.daysLeft === 0) return 'ครบวันนี้';
        return `อีก ${d.daysLeft} วัน`;
    }
    function withDue(t) { t._due = C.computeDue(t); return t; }
    function toast(msg, action) {
        let el = $('tr-toast');
        if (!el) { el = document.createElement('div'); el.id = 'tr-toast'; document.body.appendChild(el); }
        el.textContent = msg;
        el.classList.toggle('has-action', !!action);
        if (action) {
            const b = document.createElement('button');
            b.type = 'button'; b.textContent = action.label;
            b.onclick = () => { el.classList.remove('show'); action.run(); };
            el.appendChild(b);
        }
        el.classList.add('show');
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove('show'), action ? 9000 : 3000);
    }
    function stripPrivate(t) {
        const o = {};
        Object.keys(t).forEach(k => { if (k[0] !== '_') o[k] = t[k]; });
        return o;
    }

    // ---------- Firestore ----------
    // รอให้ Firebase Auth กู้สถานะล็อกอินก่อน เพื่อให้คำขอไป Firestore แนบสิทธิ์ผู้ใช้ไปด้วย
    // (กฎ Firestore ของ collection transformers อนุญาตเฉพาะผู้ที่ล็อกอิน)
    let authPromise = null;
    function authReady() {
        if (!window.firebase || typeof firebase.auth !== 'function') return Promise.resolve(null);
        if (!authPromise) {
            authPromise = new Promise(resolve => {
                const stop = firebase.auth().onAuthStateChanged(u => { stop(); resolve(u); });
            });
        }
        return authPromise;
    }
    function permissionHelp(e) {
        if (!e || !/permission/i.test(e.code || e.message || '')) return '';
        return firebase && firebase.auth && !firebase.auth().currentUser
            ? '\n\nเซสชันล็อกอินหมดอายุ — กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่'
            : '\n\nFirestore Rules ยังไม่อนุญาต collection "transformers" — ต้องเพิ่มกฎใน Firebase Console';
    }
    async function loadTransformers(force) {
        if (state.loaded && !force) return state.list;
        if (state.loading && !force) return state.loading;
        state.loading = (async () => {
            if (typeof db === 'undefined' || !db) throw new Error('Firestore ยังไม่พร้อมใช้งาน');
            await authReady();
            const snap = await db.collection(COLLECTION).get();
            let all = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
            // เอกสารตั้งค่าที่ใช้ร่วมกันทั้งสำนักงาน (ราคา/ข้อความหนังสือ) เก็บใน collection เดียวกัน
            state.config = {};
            all.filter(t => t.kind === 'config').forEach(t => { state.config[t.id] = t; });
            all = all.filter(t => t.kind !== 'config');
            // หม้อแปลงที่ลบด้วยวิธีเก่า (ทำเครื่องหมาย deleted) ยังซ่อนไว้ · นำเข้าจากชีตจะเพิ่มกลับมาได้
            state.deletedIds = new Set(all.filter(t => t.deleted).map(t => t.id));
            state.list = all.filter(t => !t.deleted).map(withDue);
            state.loaded = true;
            return state.list;
        })();
        try { return await state.loading; } finally { state.loading = null; }
    }
    async function getConfig(id) {
        try { await loadTransformers(); } catch (e) { /* ออฟไลน์ */ }
        return (state.config && state.config[id]) || null;
    }
    async function setConfig(id, data) {
        const doc = Object.assign({}, data, { kind: 'config', updatedAt: Date.now() });
        await settleWrite(db.collection(COLLECTION).doc(id).set(doc));
        state.config = state.config || {};
        state.config[id] = Object.assign({ id }, doc);
    }

    function findById(id) { return state.list.find(t => t.id === id); }

    async function saveTransformer(t) {
        const data = stripPrivate(t);
        data.updatedAt = Date.now();
        data.deleted = false;   // เพิ่มกลับเข้าทะเบียนได้ (เลข PEA เดิมที่เคยลบ)
        await settleWrite(db.collection(COLLECTION).doc(t.id).set(data, { merge: true }));
        if (state.deletedIds) state.deletedIds.delete(t.id);
        const i = state.list.findIndex(x => x.id === t.id);
        withDue(t);
        if (i >= 0) state.list[i] = t; else state.list.push(t);
    }

    // =================================================================
    // 🏠 แดชบอร์ดหน้าแรก
    // =================================================================
    const DASH_LIMIT = 5;
    let dashTab = null;

    function renderGreeting() {
        const u = JSON.parse(localStorage.getItem('pea_current_user') || '{}');
        const h = new Date().getHours();
        const hi = h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
        const el = $('db-hello'); if (el) el.textContent = u.name ? `${hi}, ${u.name}` : hi;
        const d = $('db-today');
        if (d) d.textContent = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }

    async function renderDashboard() {
        try { await renderDashboardInner(); }
        finally { window.dispatchEvent(new Event('tr-dashboard-ready')); }   // ปิดหน้า intro (index.html)
    }
    async function renderDashboardInner() {
        const box = $('tr-dashboard');
        if (!box) return;
        renderGreeting();
        try {
            await loadTransformers();
        } catch (e) {
            console.error(e);
            box.querySelector('.tr-dash-body').innerHTML =
                `<p class="tr-empty">โหลดทะเบียนหม้อแปลงไม่สำเร็จ: ${esc(e.message + permissionHelp(e))}</p>`;
            return;
        }
        const s = C.summarize(state.list);
        const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
        set('tr-kpi-total', s.active.toLocaleString());
        set('tr-kpi-done', s.doneThisMonth.toLocaleString());
        set('tr-kpi-soon', s.dueSoon.toLocaleString());
        set('tr-kpi-overdue', s.overdue.toLocaleString());
        set('tr-kpi-sub', `ลูกค้า ${s.byGroup.customer || 0} · แขวงทางหลวง ${s.byGroup.highway || 0} · รอบทุก 1 ปี`);
        const known = s.ok + s.dueSoon + s.overdue;
        const pct = known ? Math.round((s.ok + s.dueSoon) * 100 / known) : 0;
        const ring = $('db-ring'); if (ring) ring.style.setProperty('--p', pct);
        set('db-ring-pct', known ? pct + '%' : '-');

        const body = box.querySelector('.tr-dash-body');
        if (!state.list.length) {
            body.innerHTML = `<div class="tr-empty">
                ยังไม่มีข้อมูลหม้อแปลงในระบบ<br>
                <button type="button" class="tr-btn tr-btn-primary" onclick="TRUI.openImport()">นำเข้าข้อมูลจาก Google Sheets</button>
            </div>`;
            return;
        }
        // ใกล้วาระ: ใกล้สุดก่อน / เกินวาระ: เพิ่งเกินก่อน / ทำแล้ว: ล่าสุดก่อน
        const panes = [
            // ตัวที่ยังไม่ได้แจ้งขึ้นก่อน ตัวที่แจ้งแล้ว (รอดำเนินการ) ไปท้ายรายการ
            { key: 'dueSoon', title: 'ใกล้วาระ', cls: 'tr-st-soon', empty: 'ไม่มีหม้อแปลงที่ใกล้วาระ', notice: true,
              items: state.list.filter(t => t._due.status === 'dueSoon')
                  .sort((a, b) => noticePending(a) - noticePending(b) || a._due.daysLeft - b._due.daysLeft) },
            { key: 'overdue', title: 'เกินวาระ', cls: 'tr-st-overdue', empty: 'ไม่มีหม้อแปลงที่เกินวาระ', notice: true,
              items: state.list.filter(t => t._due.status === 'overdue')
                  .sort((a, b) => noticePending(a) - noticePending(b) || b._due.daysLeft - a._due.daysLeft) },
            { key: 'doneThisMonth', title: 'ทำแล้วเดือนนี้', cls: 'tr-st-ok', empty: 'เดือนนี้ยังไม่มีการบำรุงรักษา', done: true,
              items: state.list.filter(t => C.isThisMonth(t.lastMaintenance)).sort((a, b) => (b.lastMaintenance || '').localeCompare(a.lastMaintenance || '')) }
        ];
        if (!dashTab) dashTab = (panes.find(p => p.items.length) || panes[0]).key;
        body.innerHTML = `
            <div class="db-tabs" role="tablist">
                ${panes.map(p => `<button type="button" role="tab" class="db-tab ${p.key === dashTab ? 'active' : ''}"
                    onclick="TRUI.dashTab('${p.key}')">${p.title} <span class="db-tab-n ${p.cls}">${p.items.length}</span></button>`).join('')}
            </div>
            <div class="db-panes">
                ${panes.map(p => `<div class="db-pane ${p.key === dashTab ? 'active' : ''}" data-pane="${p.key}">
                    <div class="db-pane-head">${p.title} <span class="db-tab-n ${p.cls}">${p.items.length}</span>${p.notice ? notifiedNote(p.items) : ''}</div>
                    ${miniList(p.items.slice(0, DASH_LIMIT), p.empty, p.done)}
                    ${p.items.length ? `<button type="button" class="db-more" onclick="TRUI.openRegistry('${p.key}')">
                        ดูทั้งหมด ${p.items.length.toLocaleString()} รายการ ›</button>` : ''}
                </div>`).join('')}
            </div>`;
        renderFollow();
        renderPlan();
    }

    // ---- งานที่ต้องติดตาม: (1) ทำเสร็จแล้วแต่ยังไม่ออกใบปะหน้า (2) แจ้งวาระแล้วแต่ยังไม่ได้ทำ ----
    // ใช้ข้อมูลทะเบียนที่โหลดไว้แล้ว — ไม่อ่าน Firestore เพิ่ม
    const COVER_WINDOW_DAYS = 90;
    // แจ้งวาระแล้ว และยังรอดำเนินการ (ยังไม่ได้บำรุงรักษาหลังวันแจ้ง / สถานะการติดต่อยังไม่จบ)
    function noticePending(t) {
        if (!t.noticeSentAt || (t._due && t._due.status === 'inactive')) return false;
        if (t.lastMaintenance && t.lastMaintenance >= t.noticeSentAt) return false;
        const c = contactOf(t);
        return !!c && !['ไม่ประสงค์ดำเนินการ', 'ยกเลิกการใช้งาน', 'บำรุงรักษาแล้วเสร็จ'].includes(c.v);
    }
    function followLists(list) {
        const today = C.todayISO();
        const cover = list.filter(t => t.lastRecordId && t.lastMaintenance &&
                C.daysBetween(t.lastMaintenance, today) <= COVER_WINDOW_DAYS &&
                !(t.completionLetterAt && t.completionLetterAt >= t.lastMaintenance) &&
                !isWarranty(t) &&                       // อยู่ในประกัน = บำรุงรักษาฟรี ไม่มีค่าใช้จ่ายให้แจ้ง
                !['ไม่ประสงค์ดำเนินการ', 'ยกเลิกการใช้งาน'].includes((contactOf(t) || {}).v))
            .sort((a, b) => (a.lastMaintenance || '').localeCompare(b.lastMaintenance || ''));
        // แจ้งวาระแล้ว รอดำเนินการ: ไม่นับถ้าสถานะการติดต่อบอกว่าจบเรื่องแล้ว (ยังไม่ได้แจ้ง/ไม่ประสงค์/ยกเลิก/เสร็จแล้ว)
        const notice = list.filter(noticePending)
            .sort((a, b) => (a.noticeSentAt || '').localeCompare(b.noticeSentAt || ''));
        return { cover, notice, today };
    }
    function renderFollow() {
        const box = $('tr-follow');
        if (!box) return;
        if (window.TRJobs) { TRJobs.renderHome(); return; }   // งานของฉัน (jobs.js)
        const { cover, notice, today } = followLists(state.list);
        const li = (t, pill, cls, action) => `<li class="${action ? 'has-act' : ''}" onclick="TRUI.openDetail('${esc(t.id)}')">
                <div class="tr-mini-main"><strong>${esc(t.name || t.location || 'ไม่ระบุชื่อ')}</strong>
                <span>PEA ${esc(t.peaNo || '—')}${t.kva ? ' · ' + esc(t.kva) + ' kVA' : ''}${action ? '<em class="db-sub-pill"> · ' + pill + '</em>' : ''}</span></div>
                <div class="tr-mini-side"><span class="tr-pill ${cls}">${pill}</span>${action || ''}</div></li>`;
        const listHtml = (items, empty, fn) => items.length
            ? '<ul class="tr-mini">' + items.slice(0, DASH_LIMIT).map(fn).join('') + '</ul>' +
              (items.length > DASH_LIMIT ? `<p class="db-note">และอีก ${items.length - DASH_LIMIT} รายการ</p>` : '')
            : `<p class="db-empty">${empty}</p>`;
        box.querySelector('.tr-follow-body').innerHTML = `<div class="db-follow">
            <div class="db-pane-col">
                <div class="db-pane-head">รอออกใบปะหน้าค่าใช้จ่าย <span class="db-tab-n tr-st-soon">${cover.length}</span></div>
                ${listHtml(cover, 'ไม่มีงานค้างออกใบปะหน้า', t => li(t, 'ทำเมื่อ ' + thDate(t.lastMaintenance), 'tr-st-ok',
                    `<button type="button" class="tr-btn tr-btn-sm tr-btn-primary" onclick="event.stopPropagation();TRLetters.openCompletion(${Number(t.lastRecordId)}, '${esc(t.id)}')">ออกใบปะหน้า</button>`))}
            </div>
            <div class="db-pane-col">
                <div class="db-pane-head">แจ้งวาระแล้ว รอดำเนินการ <span class="db-tab-n tr-st-sent">${notice.length}</span></div>
                ${listHtml(notice, 'ไม่มีหนังสือแจ้งที่รอดำเนินการ', t => {
                    const d = C.daysBetween(t.noticeSentAt, today);
                    return li(t, d <= 0 ? 'แจ้งวันนี้' : 'แจ้งแล้ว ' + d + ' วัน', d > 30 ? 'tr-st-overdue' : 'tr-st-sent');
                })}
            </div></div>`;
    }
    // ---- แผนงาน: จำนวนที่ครบวาระในเดือนนี้ + 2 เดือนถัดไป (ยังไม่ได้ทำ) ----
    function renderPlan() {
        const box = $('tr-plan');
        if (!box) return;
        const now = new Date();
        const months = [0, 1, 2].map(i => {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            const items = state.list.filter(t => t._due.status !== 'overdue' && t._due.nextDue && t._due.nextDue.slice(0, 7) === key);
            return { label: TH_MON[d.getMonth()] + ' ' + (d.getFullYear() + 543), items,
                     kva: items.reduce((a, t) => a + (parseFloat(t.kva) || 0), 0) };
        });
        const overdue = state.list.filter(t => t._due.status === 'overdue').length;
        const max = Math.max(1, overdue, ...months.map(m => m.items.length));
        const bar = (label, n, sub, cls, onclick) => `<button type="button" class="db-plan-row" ${onclick ? `onclick="${onclick}"` : 'disabled'}>
                <span class="db-plan-lbl">${label}</span>
                <span class="db-plan-bar"><i class="${cls}" style="width:${Math.round(n * 100 / max)}%"></i></span>
                <span class="db-plan-n">${n.toLocaleString()} ลูก${sub ? `<small>${sub}</small>` : ''}</span></button>`;
        box.querySelector('.tr-plan-body').innerHTML =
            bar('เกินวาระแล้ว', overdue, '', 'tr-st-overdue', overdue ? "TRUI.openRegistry('overdue')" : '') +
            months.map((m, i) => bar(m.label + (i === 0 ? ' (เดือนนี้)' : ''), m.items.length,
                m.kva ? m.kva.toLocaleString() + ' kVA' : '', i === 0 ? 'tr-st-soon' : 'tr-st-ok', '')).join('');
    }

    function setDashTab(key) {
        dashTab = key;
        document.querySelectorAll('#tr-dashboard .db-tab').forEach((b, i) => b.classList.toggle('active', b.getAttribute('onclick').includes(`'${key}'`)));
        document.querySelectorAll('#tr-dashboard .db-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === key));
    }

    function notifiedNote(items) {
        const sent = items.filter(noticePending).length;
        return sent ? `<span class="db-head-sub">ยังไม่แจ้ง ${(items.length - sent).toLocaleString()} · แจ้งแล้ว ${sent.toLocaleString()}</span>` : '';
    }
    function miniList(items, emptyText, showDone) {
        if (!items.length) return `<p class="db-empty">${emptyText}</p>`;
        return '<ul class="tr-mini">' + items.map(t => `
            <li onclick="TRUI.openDetail('${esc(t.id)}')">
                <div class="tr-mini-main">
                    <strong>${esc(t.name || t.location || 'ไม่ระบุชื่อ')}</strong>
                    <span>${!showDone && noticePending(t) ? `<em class="db-sent">แจ้ง ${thDate(t.noticeSentAt)} · ${Math.max(0, C.daysBetween(t.noticeSentAt, C.todayISO()))} วัน</em>` : ''}PEA ${esc(t.peaNo || '—')}${t.kva ? ' · ' + esc(t.kva) + ' kVA' : ''}${t.location && t.location !== t.name ? ' · ' + esc(t.location) : ''}</span>
                </div>
                <div class="tr-pill ${showDone ? 'tr-st-ok' : STATUS[t._due.status].cls}">
                    ${showDone ? thDate(t.lastMaintenance) : esc(dueText(t._due))}
                </div>
            </li>`).join('') + '</ul>';
    }

    // =================================================================
    // 📋 หน้าทะเบียนหม้อแปลง
    // =================================================================
    let currentPage = 'home-page', prevPage = 'home-page';
    function showPage(which) {
        // ปิดหน้าต่าง (modal) ที่ค้างอยู่ทุกครั้งที่เปลี่ยนหน้า
        document.querySelectorAll('.tr-modal.show').forEach(m => m.classList.remove('show'));
        if (which !== currentPage) { prevPage = currentPage; currentPage = which; }
        ['home-page', 'form-page', 'registry-page', 'letter-page', 'settings-page', 'jobs-page'].forEach(id => {
            const el = $(id);
            if (el) el.style.display = id === which ? 'block' : 'none';
        });
        window.scrollTo(0, 0);
    }

    async function openRegistry(filter) {
        if (filter) state.filter = filter;
        showPage('registry-page');
        syncFilterUI();
        $('tr-reg-list').innerHTML = '<p class="tr-empty">กำลังโหลด...</p>';
        try {
            await loadTransformers();
            renderRegistry();
        } catch (e) {
            $('tr-reg-list').innerHTML = `<p class="tr-empty">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message)}</p>`;
        }
    }

    function syncFilterUI() {
        document.querySelectorAll('#registry-page .tr-chip').forEach(b => {
            b.classList.toggle('active', b.dataset.filter === state.filter);
        });
        const g = $('tr-reg-group'); if (g) g.value = state.group;
        const ct = $('tr-reg-contact'); if (ct) ct.value = state.contact;
        const q = $('tr-reg-search'); if (q && q.value !== state.query) q.value = state.query;
    }

    function filtered() {
        const q = state.query.trim().toLowerCase();
        return state.list.filter(t => {
            if (state.group !== 'all' && t.group !== state.group) return false;
            if (state.contact !== 'all') {
                const c = contactOf(t);
                if (state.contact === FREE) { if (!isWarranty(t)) return false; }
                else if (state.contact === 'none' ? !!c : (!c || c.v !== state.contact)) return false;
            }
            const st = t._due.status;
            switch (state.filter) {
                case 'all': if (st === 'inactive') return false; break;
                case 'doneThisMonth': if (!C.isThisMonth(t.lastMaintenance)) return false; break;
                case 'review': if (!t.needsReview) return false; break;
                default: if (st !== state.filter) return false;
            }
            if (!q) return true;
            return [t.peaNo, t.ca, t.name, t.location, t.meterNo, t.phone, t.businessType, t.subGroup, t.customerStatus]
                .some(v => v && String(v).toLowerCase().includes(q));
        }).sort(compareBy(state.sort));
    }

    // ---- เรียงลำดับตารางทะเบียน (กดหัวคอลัมน์) ----
    const STATUS_ORDER = { overdue: 0, dueSoon: 1, ok: 2, unknown: 3, inactive: 4 };
    const SORTS = {
        status: { label: 'สถานะ', get: t => [STATUS_ORDER[t._due.status] ?? 9, t._due.daysLeft ?? 1e9] },
        pea: { label: 'PEA', get: t => [t.peaNo || '\uffff'] },
        name: { label: 'ชื่อผู้ใช้ไฟ', get: t => [t.name || t.location || '\uffff'] },
        kva: { label: 'ขนาด kVA', get: t => [parseFloat(t.kva) || 0] },
        last: { label: 'บำรุงรักษาล่าสุด', get: t => [t.lastMaintenance || '0000'] },
        due: { label: 'วาระถัดไป', get: t => [t._due.nextDue || '9999'] }
    };
    function cmpVal(a, b) {
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        return String(a).localeCompare(String(b), 'th');
    }
    function compareBy(sort) {
        const def = SORTS[sort.key] || SORTS.due;
        return (a, b) => {
            const ka = def.get(a), kb = def.get(b);
            for (let i = 0; i < ka.length; i++) { const c = cmpVal(ka[i], kb[i]); if (c) return c * sort.dir; }
            return (a.peaNo || '').localeCompare(b.peaNo || '');
        };
    }
    function setSort(key, dir) {
        if (!SORTS[key]) return;
        if (dir) state.sort = { key, dir };
        else state.sort = state.sort.key === key ? { key, dir: -state.sort.dir } : { key, dir: 1 };
        const sel = $('tr-reg-sort'); if (sel) sel.value = state.sort.key + ':' + state.sort.dir;
        renderRegistry();
    }
    function sortTh(key, label) {
        const on = state.sort.key === key;
        const arrow = on ? (state.sort.dir > 0 ? '▲' : '▼') : '';
        return `<th class="tr-sortable${on ? ' on' : ''}" onclick="TRUI.sortBy('${key}')" aria-sort="${on ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"
            title="กดเพื่อเรียงตาม${SORTS[key].label}">${label}<span class="tr-sort-ic">${arrow}</span></th>`;
    }

    function renderRegistry() {
        const items = filtered();
        state.caCount = new Map();
        state.list.forEach(t => { if (t.ca && t.active !== false) state.caCount.set(t.ca, (state.caCount.get(t.ca) || 0) + 1); });
        const counts = C.summarize(state.list);
        const setCount = (f, n) => {
            const el = document.querySelector(`#registry-page .tr-chip[data-filter="${f}"] .tr-chip-n`);
            if (el) el.textContent = n;
        };
        setCount('all', counts.active); setCount('overdue', counts.overdue); setCount('dueSoon', counts.dueSoon);
        setCount('ok', counts.ok); setCount('unknown', counts.unknown); setCount('doneThisMonth', counts.doneThisMonth);
        setCount('review', counts.needsReview); setCount('inactive', counts.inactive);
        $('tr-reg-count').textContent = `แสดง ${items.length.toLocaleString()} จาก ${state.list.length.toLocaleString()} ลูก`;

        const list = $('tr-reg-list');
        if (!state.list.length) {
            list.innerHTML = `<div class="tr-empty">ยังไม่มีข้อมูลหม้อแปลง —
                <button type="button" class="tr-btn tr-btn-primary" onclick="TRUI.openImport()">นำเข้าข้อมูล</button></div>`;
            return;
        }
        if (!items.length) { list.innerHTML = '<p class="tr-empty">ไม่พบรายการที่ตรงกับเงื่อนไข</p>'; return; }
        const LIMIT = 300;
        list.innerHTML = `
            <table class="tr-table">
                <thead><tr>
                    ${sortTh('status', 'สถานะ')}${sortTh('pea', 'PEA / CA')}${sortTh('name', 'ผู้ใช้ไฟ / สถานที่')}${sortTh('kva', 'kVA')}
                    ${sortTh('last', 'บำรุงรักษาล่าสุด')}${sortTh('due', 'วาระถัดไป')}<th></th>
                </tr></thead>
                <tbody>${items.slice(0, LIMIT).map(rowHtml).join('')}</tbody>
            </table>
            ${items.length > LIMIT ? `<p class="tr-empty-sm">แสดง ${LIMIT} รายการแรก — พิมพ์ค้นหาเพื่อกรองเพิ่ม</p>` : ''}`;
    }

    function rowHtml(t) {
        const st = STATUS[t._due.status];
        const sub = [t.location && t.location !== t.name ? t.location : '', t.businessType, t.subGroup]
            .filter(Boolean).join(' · ');
        return `<tr>
            <td data-label="สถานะ"><span class="tr-badge ${st.cls}">${st.label}</span>
                ${t.needsReview ? '<span class="tr-badge tr-st-review" title="' + esc((t.reviewReasons || []).join(', ')) + '">ต้องตรวจสอบ</span>' : ''}
                ${contactBadge(t)}
                ${t.noticeSentAt && (!t.lastMaintenance || t.noticeSentAt > t.lastMaintenance) ? '<span class="tr-badge tr-st-sent">แจ้งแล้ว ' + thDate(t.noticeSentAt) + '</span>' : ''}</td>
            <td data-label="PEA / CA"><strong>${esc(t.peaNo || '—')}</strong><div class="tr-muted">${esc(t.ca)}</div>
                ${t.ca && state.caCount && state.caCount.get(t.ca) > 1 ? `<div class="tr-ca-multi" title="CA เดียวกันมีหม้อแปลงหลายลูก — แจ้งวาระรวมในหนังสือฉบับเดียวได้">CA นี้มี ${state.caCount.get(t.ca)} ลูก</div>` : ''}</td>
            <td data-label="ผู้ใช้ไฟ"><div class="tr-name">${esc(t.name || '-')}</div><div class="tr-muted">${esc(sub)}</div></td>
            <td data-label="kVA">${esc(t.kva || '-')}</td>
            <td data-label="บำรุงล่าสุด">${thDate(t.lastMaintenance)}</td>
            <td data-label="วาระถัดไป">${thDate(t._due.nextDue)}<div class="tr-muted">${esc(dueText(t._due))}</div></td>
            <td class="tr-actions">
                <button type="button" class="tr-btn tr-btn-primary tr-btn-sm only-pmt" onclick="TRUI.startMaintenance('${esc(t.id)}')">บำรุงรักษา</button>
                <button type="button" class="tr-btn tr-btn-sm only-pbs" onclick="TRLetters.openNotice('${esc(t.id)}')" title="ออกหนังสือแจ้งถึงวาระ">แจ้งวาระ</button>
                <button type="button" class="tr-btn tr-btn-sm" onclick="TRUI.openDetail('${esc(t.id)}')">รายละเอียด</button>
            </td>
        </tr>`;
    }

    // =================================================================
    // 🔍 รายละเอียด / แก้ไขหม้อแปลง
    // =================================================================
    const EDIT_FIELDS = [
        ['peaNo', 'เลข PEA หม้อแปลง'], ['ca', 'CA'], ['phone', 'เบอร์โทร / ผู้ติดต่อ'], ['name', 'ชื่อผู้ใช้ไฟ'],
        ['location', 'สถานที่ติดตั้ง'], ['branch', 'กฟฟ.'], ['kva', 'ขนาด (kVA)', 'number'],
        ['businessType', 'ประเภทกิจการ'], ['trType', 'ชนิดหม้อแปลง'], ['meterNo', 'PEA METER'],
        ['installYear', 'ปีที่ติดตั้ง (พ.ศ.)', 'beYear'], ['installDate', 'วันที่ติดตั้ง', 'date'],
        ['lastMaintenance', 'บำรุงรักษาล่าสุด', 'date'], ['customerStatus', 'สถานะการติดต่อ', 'contact'], ['notes', 'หมายเหตุ']
    ];

    function contactOptions(cur) {
        const c = contactOf({ customerStatus: cur });
        const opts = [['', '— ยังไม่ได้แจ้ง —']].concat(CONTACT.map(x => [x.v, x.v]));
        if (c && !CONTACT.includes(c)) opts.push([c.v, c.v]);
        return opts.map(([v, l]) => `<option value="${esc(v)}" ${(c ? c.v : '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
    }

    async function openDetail(id) {
        await loadTransformers();
        const isNew = !id;
        const t = isNew ? { id: '', group: 'customer', active: true } : findById(id);
        if (!t) return;
        const d = isNew ? { status: 'unknown' } : t._due;
        document.querySelectorAll('.tr-modal.show').forEach(x => x.classList.remove('show'));
        const m = $('tr-detail-modal');
        m.querySelector('.tr-modal-title').textContent = isNew ? 'เพิ่มหม้อแปลง' : `หม้อแปลง ${t.peaNo || t.id}`;
        m.querySelector('.tr-modal-body').innerHTML = `
            ${isNew ? '' : `<div class="tr-detail-status">
                <span class="tr-badge ${STATUS[d.status].cls}">${STATUS[d.status].label}</span>
                <span>วาระถัดไป: <strong>${thDate(d.nextDue)}</strong> ${esc(dueText(d))}</span>
                <span class="tr-muted">(คิดจาก${esc(d.basis)})</span>
                ${contactBadge(t)}
                ${t.noticeSentAt ? `<span class="tr-muted">แจ้งวาระล่าสุด ${thDate(t.noticeSentAt)}${t.noticeNo ? ' (' + esc(t.noticeNo) + ')' : ''}</span>` : ''}
            </div>`}
            ${t.needsReview ? `<div class="tr-warn">ข้อมูลจากชีตต้องตรวจสอบ: ${esc((t.reviewReasons || []).join(', '))}</div>` : ''}
            <form id="tr-edit-form" class="tr-edit-grid">
                <label>กลุ่ม
                    <select name="group">${Object.keys(C.GROUPS).map(g =>
                        `<option value="${g}" ${t.group === g ? 'selected' : ''}>${C.GROUPS[g]}</option>`).join('')}</select>
                </label>
                ${EDIT_FIELDS.map(([k, label, type]) => type === 'contact' ? `
                    <label>${label}
                        <select name="${k}">${contactOptions(t[k])}</select>
                    </label>` : `
                    <label class="${k === 'name' || k === 'location' || k === 'notes' ? 'span-2' : ''}">${label}
                        <input name="${k}" type="${type === 'beYear' ? 'number' : (type || 'text')}" value="${esc(
                            t[k] === null || t[k] === undefined || t[k] === '' ? '' : (type === 'beYear' ? Number(t[k]) + 543 : t[k]))}">
                    </label>`).join('')}
                <label class="tr-check span-2"><input type="checkbox" name="warranty" ${isWarranty(t) ? 'checked' : ''}> อยู่ในประกัน (บำรุงรักษาฟรี)</label>
                <label class="tr-check span-2"><input type="checkbox" name="active" ${t.active !== false ? 'checked' : ''}> ใช้งานอยู่ (นำไปคิดวาระ)</label>
                ${t.needsReview ? '<label class="tr-check span-2"><input type="checkbox" name="reviewed"> ตรวจสอบข้อมูลแล้ว</label>' : ''}
            </form>
            ${t.relatedCAs && t.relatedCAs.length ? `<div class="tr-muted">CA ที่ใช้หม้อแปลงร่วม: ${t.relatedCAs.map(r => esc(r.ca + ' ' + r.name)).join(', ')}</div>` : ''}
            ${t.specs && Object.keys(SPEC_LABELS).some(k => t.specs[k]) ? `<div class="tr-muted tr-specs">ข้อมูลจากการบันทึกล่าสุด: ${
                Object.keys(SPEC_LABELS).filter(k => t.specs[k]).map(k => esc(SPEC_LABELS[k] + ' ' + t.specs[k])).join(' · ')}</div>` : ''}
            <div id="tr-detail-history" class="tr-detail-history"></div>`;
        m.querySelector('.tr-modal-foot').innerHTML = `
            ${isNew ? '' : `<button type="button" class="tr-btn tr-btn-primary only-pmt" onclick="TRUI.startMaintenance('${esc(t.id)}')">บันทึกการบำรุงรักษา</button>
                <button type="button" class="tr-btn only-pbs" onclick="TRLetters.openNotice('${esc(t.id)}')">ออกหนังสือแจ้งวาระ</button>`}
            <button type="button" class="tr-btn" onclick="TRUI.saveDetail('${esc(t.id)}')">บันทึกข้อมูล</button>
            ${isNew ? '' : `<button type="button" class="tr-btn tr-btn-danger" onclick="TRUI.remove('${esc(t.id)}')">ลบออกจากทะเบียน</button>`}
            <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('tr-detail-modal')">ปิด</button>`;
        m.classList.add('show');
        m.dataset.id = isNew ? '' : t.id;
        if (!isNew && window.TRJobs) TRJobs.decorateDetail(t);
        if (!isNew && t.peaNo) loadRecordHistory(t.peaNo);
    }

    async function loadRecordHistory(peaNo) {
        const box = $('tr-detail-history');
        if (!box || typeof db === 'undefined' || !db) return;
        box.innerHTML = '<div class="tr-muted">กำลังโหลดประวัติการบำรุงรักษา...</div>';
        try {
            await authReady();
            const snap = await db.collection('transformer_history').where('peaId', '==', peaNo).get();
            const recs = snap.docs.map(d => d.data()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            box.innerHTML = '<h4>ประวัติที่บันทึกในแอป</h4>' + (recs.length
                ? '<ul class="tr-mini">' + recs.map(r => `<li onclick="TRUI.openRecord(${Number(r.id)})">
                    <div class="tr-mini-main"><strong>${esc((r.data && r.data['sign-date']) ? thDate(r.data['sign-date']) : r.date)}</strong>
                    <span>${esc(r.location || '')}${r.completionLetterAt ? ' · ออกหนังสือแล้ว ' + thDate(r.completionLetterAt) : ''}</span></div>
                    <button type="button" class="tr-btn tr-btn-sm only-pmt" onclick="event.stopPropagation();TRLetters.openCompletion(${Number(r.id)}, '${esc(peaNo)}')">หนังสือแจ้งค่าใช้จ่าย</button></li>`).join('') + '</ul>'
                : '<p class="tr-empty-sm">ยังไม่มีบันทึกในแอป</p>');
        } catch (e) {
            box.innerHTML = '';
        }
    }

    function openRecord(id) {
        document.querySelectorAll('.tr-modal.show').forEach(m => m.classList.remove('show'));
        if (typeof window.loadHistoryRecord === 'function') window.loadHistoryRecord(id);
        else if (typeof loadHistoryRecord === 'function') loadHistoryRecord(id); // eslint-disable-line no-undef
    }

    async function saveDetail(id) {
        const form = $('tr-edit-form');
        const fd = new FormData(form);
        const isNew = !id;
        const t = isNew ? { group: 'customer', reviewReasons: [], needsReview: false } : Object.assign({}, findById(id));
        EDIT_FIELDS.forEach(([k, , type]) => {
            let v = (fd.get(k) || '').toString().trim();
            if (type === 'number') v = v === '' ? null : Number(v);
            if (type === 'beYear') v = v === '' ? null : (Number(v) > 2400 ? Number(v) - 543 : Number(v));
            if (type === 'date') v = v || null;
            t[k] = v;
        });
        t.group = fd.get('group');
        t.active = !!fd.get('active');
        t.warranty = !!fd.get('warranty') || t.customerStatus === FREE;
        // เปลี่ยนสถานะกลับเป็น "ยังไม่ได้แจ้ง" = ยกเลิกการแจ้งวาระ → เอาออกจาก "แจ้งวาระแล้ว รอดำเนินการ"
        if (!isNew && !t.customerStatus && t.noticeSentAt) { t.noticeSentAt = null; t.noticeNo = null; }
        if (fd.get('reviewed')) { t.needsReview = false; t.reviewReasons = []; t.reviewedAt = Date.now(); }
        const pea = C.normalizePea(t.peaNo);
        if (t.peaNo && pea) t.peaNo = pea;
        // เติมข้อมูลที่ขาดแล้ว → เอาเหตุผล "ต้องตรวจสอบ" ข้อนั้นออกเอง (ไม่ต้องติ๊ก "ตรวจสอบข้อมูลแล้ว")
        if (t.needsReview && Array.isArray(t.reviewReasons)) {
            const fixed = r =>
                (/kVA/.test(r) && Number(t.kva) > 0) ||
                (r === 'ไม่มีเลข PEA' && !!t.peaNo) ||
                (r === 'เลข PEA รูปแบบไม่ปกติ' && /^\d{2}-\d{6}$/.test(t.peaNo || '')) ||
                (/ไม่มีข้อมูลวันที่/.test(r) && !!(t.lastMaintenance || t.installDate || t.installYear));
            t.reviewReasons = t.reviewReasons.filter(r => !fixed(r));
            if (!t.reviewReasons.length) { t.needsReview = false; t.reviewedAt = Date.now(); }
        }
        if (isNew) {
            if (!t.peaNo) { alert('กรุณากรอกเลข PEA หม้อแปลง'); return; }
            if (findById(t.peaNo)) { alert('มีหม้อแปลงเลข PEA นี้อยู่แล้ว'); return; }
            t.id = t.peaNo;
            t.source = 'เพิ่มในแอป';
            t.createdAt = Date.now();
        }
        try {
            await saveTransformer(t);
            toast('บันทึกข้อมูลหม้อแปลงแล้ว');
            closeModal('tr-detail-modal');
            refreshViews();
        } catch (e) {
            alert('บันทึกไม่สำเร็จ: ' + e.message);
        }
    }

    // ป๊อปอัพยืนยันการลบ (แทน confirm ของเบราว์เซอร์)
    function confirmDelete(t) {
        return new Promise(resolve => {
            let m = $('tr-del-modal');
            if (!m) {
                m = document.createElement('div');
                m.id = 'tr-del-modal';
                m.className = 'tr-modal';
                m.setAttribute('role', 'alertdialog');
                m.setAttribute('aria-modal', 'true');
                m.setAttribute('aria-labelledby', 'tr-del-title');
                document.body.appendChild(m);
            }
            m.innerHTML = `<div class="tr-modal-box tr-del-box">
                <div class="tr-del-ic" aria-hidden="true">!</div>
                <h3 id="tr-del-title">ลบหม้อแปลงออกจากทะเบียน?</h3>
                <div class="tr-del-who"><b>${esc(t.name || t.location || 'ไม่ระบุชื่อ')}</b>
                    <span>PEA ${esc(t.peaNo || t.id)}${t.kva ? ' · ' + esc(t.kva) + ' kVA' : ''}</span></div>
                <ul class="tr-del-notes">
                    <li class="tr-del-warn">ข้อมูลหม้อแปลงลูกนี้จะถูกลบถาวร กู้คืนไม่ได้</li>
                    <li>ประวัติการบำรุงรักษาที่เคยบันทึกยังอยู่ในหน้าประวัติบันทึก</li>
                    <li>ถ้าในชีตยังมีลูกนี้ นำเข้าจาก Google Sheet ครั้งหน้าจะกลับมาใหม่</li>
                </ul>
                <div class="tr-del-foot">
                    <button type="button" class="tr-btn tr-btn-ghost tr-del-no">ยกเลิก</button>
                    <button type="button" class="tr-btn tr-del-yes">ลบออกจากทะเบียน</button>
                </div></div>`;
            const done = v => { m.classList.remove('show'); document.removeEventListener('keydown', key); resolve(v); };
            const key = e => { if (e.key === 'Escape') done(false); };
            m.onclick = e => { if (e.target === m) done(false); };
            m.querySelector('.tr-del-no').onclick = () => done(false);
            m.querySelector('.tr-del-yes').onclick = () => done(true);
            document.addEventListener('keydown', key);
            m.classList.add('show');
            setTimeout(() => m.querySelector('.tr-del-no').focus(), 30);   // ปุ่มที่โฟกัสก่อน = ยกเลิก กันกด Enter พลาด
        });
    }

    // ลบหม้อแปลงออกจากทะเบียนถาวร — ประวัติการบำรุงรักษา (transformer_history) ยังอยู่ครบ
    async function removeTransformer(id) {
        const t = findById(id);
        if (!t) return;
        const label = `${t.peaNo || t.id} ${t.name || t.location || ''}`.trim();
        if (!(await confirmDelete(t))) return;
        try {
            await settleWrite(db.collection(COLLECTION).doc(id).delete());
            state.list = state.list.filter(x => x.id !== id);
            closeModal('tr-detail-modal');
            toast(`ลบ ${label} ออกจากทะเบียนแล้ว`);
            refreshViews();
        } catch (e) {
            console.error(e);
            alert('ลบไม่สำเร็จ: ' + e.message + permissionHelp(e));
        }
    }

    function closeModal(id) { const m = $(id); if (m) m.classList.remove('show'); }

    function refreshViews() {
        if ($('registry-page') && $('registry-page').style.display === 'block') renderRegistry();
        renderDashboard();
    }

    // =================================================================
    // 🔧 เชื่อมกับฟอร์มบันทึกการบำรุงรักษาเดิม
    // =================================================================
    function setField(id, value) {
        const el = $(id);
        if (el && value !== null && value !== undefined && value !== '') el.value = value;
    }

    async function startMaintenance(id) {
        await loadTransformers();
        const t = findById(id);
        if (!t) return;
        closeModal('tr-detail-modal');
        if (typeof window.newRecordClick === 'function') window.newRecordClick();
        const reg = $('registry-page'); if (reg) reg.style.display = 'none';
        fillFormFrom(t);
    }

    // ข้อมูลหม้อแปลงในฟอร์ม ข้อ 1 ที่ไม่ค่อยเปลี่ยน — จำไว้ในทะเบียน (t.specs) รอบหน้าเติมให้เอง
    const SPEC_FIELDS = ['pea-branch', 'ser-no', 'manufacturer', 'year-mfg', 'size-kva', 'system-kv',
        'vector-group', 'tap-position', 'hv-amp', 'lv-amp'];
    const SPEC_LABELS = { 'ser-no': 'SER.NO', manufacturer: 'ผู้ผลิต', 'year-mfg': 'ปีที่ผลิต', 'system-kv': 'ระบบ',
        'vector-group': 'เวคเตอร์กรุ๊ป', 'tap-position': 'แท็ปแรงสูง', 'hv-amp': 'พิกัดแรงสูง', 'lv-amp': 'พิกัดแรงต่ำ' };
    function specsFromRecord(data) {
        const out = {};
        SPEC_FIELDS.forEach(k => { const v = String(data[k] || '').trim(); if (v) out[k] = v; });
        return out;
    }
    // หน้า 5 (รายละเอียดการคิดค่าใช้จ่าย): ชื่อผู้ใช้ไฟ + หมายเลขผู้ใช้ไฟ (CA) จากทะเบียน
    function fillCostOwner(t, force) {
        const o = $('cost-owner'), n = $('cost-owner-no');
        const name = t.name || t.location || '';
        if (o && name && (force || !o.value.trim())) o.value = name;
        if (n && t.ca && (force || !n.value.trim())) n.value = t.ca;
    }

    function fillFormFrom(t) {
        state.currentId = t.id;
        const sp = t.specs || {};
        SPEC_FIELDS.forEach(k => setField(k, sp[k]));
        fillCostOwner(t, true);
        setField('location', t.location && t.name && !t.location.includes(t.name) ? `${t.name} (${t.location})` : (t.location || t.name));
        setField('trans-id', t.peaNo);
        setField('pea-branch', t.branch);
        setField('size-kva', t.kva);
        setField('last-maintenance', t.lastMaintenance);
        const sd = $('sign-date'); if (sd && !sd.value) sd.value = C.todayISO();
        toast(`เติมข้อมูลหม้อแปลง ${t.peaNo || t.name} ให้แล้ว`);
    }

    // ---------- ค้นหาหม้อแปลงขณะพิมพ์ในฟอร์ม (ช่อง PEA และ สถานที่) ----------
    function searchTransformers(q, byName) {
        q = String(q || '').trim().toLowerCase();
        const digits = q.replace(/\D/g, '');
        if (byName ? q.length < 2 : digits.length < 2) return [];
        const hits = [];
        for (const t of state.list) {
            const pea = String(t.peaNo || '').replace(/\D/g, '');
            let score = -1;
            if (!byName && pea) {
                if (pea.startsWith(digits)) score = 0;
                else if (pea.slice(2).startsWith(digits)) score = 1;   // พิมพ์ไม่ใส่ 2 หลักหน้า
                else if (pea.includes(digits)) score = 2;
            }
            if (byName) {
                const hay = `${t.name || ''} ${t.location || ''} ${t.ca || ''}`.toLowerCase();
                const i = hay.indexOf(q);
                if (i === 0) score = 0; else if (i > 0) score = 1;
            }
            if (score >= 0) hits.push([score, t]);
        }
        return hits.sort((a, b) => a[0] - b[0] || String(a[1].peaNo).localeCompare(String(b[1].peaNo)))
            .slice(0, 8).map(h => h[1]);
    }

    function attachSuggest(inputId, byName) {
        const input = $(inputId);
        if (!input || input.dataset.trSuggest) return;
        input.dataset.trSuggest = '1';
        input.setAttribute('autocomplete', 'off');
        const wrap = input.parentElement;
        wrap.classList.add('tr-sg-wrap');
        const box = document.createElement('ul');
        box.className = 'tr-sg';
        box.hidden = true;
        wrap.appendChild(box);
        let items = [], active = -1;
        const hide = () => { box.hidden = true; active = -1; };
        const pick = t => { hide(); fillFormFrom(t); };
        const render = () => {
            if (!items.length) { hide(); return; }
            box.innerHTML = items.map((t, i) => {
                const d = t._due || {};
                return `<li data-i="${i}" class="${i === active ? 'on' : ''}">
                    <div><strong>${esc(t.peaNo || '—')}</strong> · ${esc(t.kva ? t.kva + ' kVA' : '')}
                        ${d.status && STATUS[d.status] ? `<span class="tr-badge ${STATUS[d.status].cls}">${STATUS[d.status].label}</span>` : ''}</div>
                    <span>${esc(t.name || '')}${t.location && t.location !== t.name ? ' · ' + esc(t.location) : ''}</span></li>`;
            }).join('');
            box.hidden = false;
        };
        const update = async () => {
            try { await loadTransformers(); } catch (e) { return; }
            items = searchTransformers(input.value, byName);
            active = -1;
            render();
        };
        input.addEventListener('input', update);
        input.addEventListener('focus', () => { if (input.value) update(); else loadTransformers().catch(() => {}); });
        input.addEventListener('blur', () => setTimeout(hide, 150));
        input.addEventListener('keydown', e => {
            if (box.hidden) return;
            if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); render(); e.preventDefault(); }
            else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); render(); e.preventDefault(); }
            else if (e.key === 'Enter' && active >= 0) { pick(items[active]); e.preventDefault(); }
            else if (e.key === 'Escape') hide();
        });
        // pointerdown: เลือกก่อน input เสีย focus (สำคัญบน iPhone)
        box.addEventListener('pointerdown', e => {
            const li = e.target.closest('li');
            if (!li) return;
            e.preventDefault();
            pick(items[Number(li.dataset.i)]);
        });
    }

    // เรียกจาก saveToHistory() ใน script.js หลังบันทึกขึ้น Firestore สำเร็จ
    async function onMaintenanceSaved(record) {
        try {
            const data = record.data || {};
            const pea = C.normalizePea(record.peaId || data['trans-id']);
            await loadTransformers();
            let cur = state.currentId && findById(state.currentId);
            if (cur && cur.peaNo && pea && cur.peaNo !== pea) cur = null;   // แก้เลข PEA เป็นลูกอื่นภายหลัง
            let t = cur || (pea && findById(pea));
            state.currentId = null;
            if (!t) return;    // หม้อแปลงไม่อยู่ในทะเบียน — ไม่ต้องทำอะไร
            const doneDate = data['sign-date'] || C.todayISO();
            const specs = Object.assign({}, t.specs || {}, specsFromRecord(data));
            const updated = Object.assign({}, t, {
                specs,
                kva: specs['size-kva'] && !isNaN(Number(specs['size-kva'])) ? Number(specs['size-kva']) : t.kva,
                branch: specs['pea-branch'] || t.branch,
                lastMaintenance: C.maxIso(t.lastMaintenance, doneDate),
                lastRecordId: record.id,
                // บันทึกบำรุงรักษาแล้ว → สถานะการติดต่ออัปเดตเอง (รอบหน้าพอแจ้งวาระจะกลับเป็น "รอการตอบรับ")
                customerStatus: 'บำรุงรักษาแล้วเสร็จ',
                warranty: isWarranty(t)          // อยู่ในประกันก็ยังคงไว้
            });
            await saveTransformer(updated);
            toast(`อัปเดตวาระหม้อแปลง ${t.peaNo}: ครั้งถัดไป ${thDate(updated._due.nextDue)}`,
                { label: 'ออกหนังสือแจ้งค่าใช้จ่าย', run: () => window.TRLetters && TRLetters.openCompletion(record.id, t.id) });
        } catch (e) {
            console.error('อัปเดตทะเบียนหม้อแปลงไม่สำเร็จ:', e);
        }
    }

    // =================================================================
    // 📥 นำเข้าจาก Excel (ดาวน์โหลดจาก Google Sheets)
    // =================================================================
    function loadSheetJS() {
        if (window.XLSX) return Promise.resolve(window.XLSX);
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = SHEETJS_URL;
            s.onload = () => resolve(window.XLSX);
            s.onerror = () => reject(new Error('โหลดตัวอ่านไฟล์ Excel ไม่สำเร็จ (ตรวจสอบอินเทอร์เน็ต)'));
            document.head.appendChild(s);
        });
    }

    function openImport() {
        state.pendingImport = null;
        const m = $('tr-import-modal');
        m.querySelector('.tr-modal-body').innerHTML = `
            <ol class="tr-steps">
                <li>เปิด Google Sheets <strong>"งานบำรุงรักษาหม้อแปลง"</strong></li>
                <li>เมนู <strong>ไฟล์ → ดาวน์โหลด → Microsoft Excel (.xlsx)</strong></li>
                <li>เลือกไฟล์ที่ดาวน์โหลดมาด้านล่าง ระบบจะอ่านแท็บ <strong>DATA</strong> และ <strong>แขวงทางหลวง</strong></li>
            </ol>
            <input type="file" id="tr-import-file" accept=".xlsx,.xls">
            <div id="tr-import-preview"></div>`;
        m.querySelector('.tr-modal-foot').innerHTML = `
            <button type="button" class="tr-btn tr-btn-primary" id="tr-import-go" disabled onclick="TRUI.commitImport()">นำเข้า</button>
            <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('tr-import-modal')">ยกเลิก</button>`;
        $('tr-import-file').addEventListener('change', e => previewImport(e.target.files[0]));
        m.classList.add('show');
    }

    async function previewImport(file) {
        const box = $('tr-import-preview');
        if (!file) return;
        box.innerHTML = '<p class="tr-muted">กำลังอ่านไฟล์...</p>';
        try {
            const XLSX = await loadSheetJS();
            const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
            const sheets = {};
            wb.SheetNames.forEach(n => {
                sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true });
            });
            const parsed = C.parseWorkbook(sheets);
            if (!parsed.transformers.length) throw new Error('ไม่พบข้อมูลหม้อแปลง — ต้องมีแท็บชื่อ DATA หรือ แขวงทางหลวง');
            await loadTransformers().catch(() => []);
            const existing = new Map(state.list.map(t => [t.id, t]));
            let added = 0, updated = 0;
            parsed.transformers.forEach(t => { if (existing.has(t.id)) updated++; else added++; });
            const review = parsed.transformers.filter(t => t.needsReview);
            const s = C.summarize(parsed.transformers);
            state.pendingImport = parsed.transformers;
            box.innerHTML = `
                <div class="tr-import-sum">
                    <div><strong>${parsed.transformers.length}</strong> ลูก</div>
                    <div>ลูกค้า <strong>${s.byGroup.customer || 0}</strong></div>
                    <div>แขวงทางหลวง <strong>${s.byGroup.highway || 0}</strong></div>
                    <div>ใหม่ <strong>${added}</strong> · อัปเดต <strong>${updated}</strong></div>
                </div>
                <p class="tr-muted">อ่านจากแท็บ: ${esc(parsed.sheetsUsed.join(', '))}.
                    หม้อแปลงที่มีในแอปแล้ว: ข้อมูลที่แก้ไขในแอปจะไม่ถูกทับ ชีตเติมให้เฉพาะช่องที่ว่าง และใช้วันบำรุงรักษาล่าสุดที่ใหม่กว่า</p>
                ${review.length ? `<details class="tr-review"><summary>${review.length} รายการต้องตรวจสอบภายหลัง (นำเข้าได้ แล้วแก้ในแอป)</summary>
                    <table class="tr-table tr-table-compact"><tbody>${review.map(t => `<tr>
                        <td>${esc(t.peaNo || '—')}</td><td>${esc(t.name)}</td>
                        <td class="tr-muted">${esc(t.reviewReasons.join(', '))}</td><td class="tr-muted">${esc(t.source)}</td></tr>`).join('')}
                    </tbody></table></details>` : ''}`;
            const go = $('tr-import-go');
            go.disabled = false;
            go.textContent = `นำเข้า ${parsed.transformers.length} รายการ`;
        } catch (e) {
            console.error(e);
            box.innerHTML = `<p class="tr-warn">อ่านไฟล์ไม่สำเร็จ: ${esc(e.message)}</p>`;
        }
    }

    async function commitImport() {
        const items = state.pendingImport;
        if (!items || !items.length) return;
        const go = $('tr-import-go');
        go.disabled = true;
        const existing = new Map(state.list.map(t => [t.id, t]));
        const now = Date.now();
        try {
            for (let i = 0; i < items.length; i += 400) {
                const batch = db.batch();
                items.slice(i, i + 400).forEach(t => {
                    const ex = existing.get(t.id);
                    const data = Object.assign({}, t, { importedAt: now, updatedAt: now, deleted: false });
                    if (ex) {
                        // ข้อมูลในแอปคือตัวจริง: ชีตเติมได้เฉพาะช่องที่ในแอปยังว่าง
                        Object.keys(ex).forEach(k => {
                            if (k[0] === '_' || k === 'needsReview' || k === 'reviewReasons') return;
                            const v = ex[k];
                            if (v !== '' && v !== null && v !== undefined) data[k] = v;
                        });
                        data.lastMaintenance = C.maxIso(ex.lastMaintenance, t.lastMaintenance);
                        data.importedAt = now; data.updatedAt = now;
                        // เคยกด "ตรวจสอบข้อมูลแล้ว" ในแอป → ไม่ต้องขึ้น ⚠️ อีก
                        if (ex.reviewedAt) { data.needsReview = false; data.reviewReasons = []; }
                    }
                    batch.set(db.collection(COLLECTION).doc(t.id), data, { merge: true });
                });
                go.textContent = `กำลังบันทึก... ${Math.min(i + 400, items.length)}/${items.length}`;
                await batch.commit();
            }
            state.pendingImport = null;
            await loadTransformers(true);
            closeModal('tr-import-modal');
            toast(`นำเข้าข้อมูลหม้อแปลง ${items.length} รายการเรียบร้อย`);
            refreshViews();
            // ต่อด้วยการดึงวันบำรุงรักษาจากประวัติที่เคยบันทึกในแอป
            await syncFromHistory({ quiet: true });
        } catch (e) {
            console.error(e);
            alert('นำเข้าไม่สำเร็จ: ' + e.message + permissionHelp(e));
            go.disabled = false;
            go.textContent = 'ลองอีกครั้ง';
        }
    }

    // =================================================================
    // 📤 ส่งออกทะเบียนเป็น Excel (ทะเบียนที่จัดรูปแล้ว)
    // =================================================================
    // ดาวน์โหลดไฟล์ Excel โดยตั้งชื่อไฟล์เอง (ชื่อภาษาไทยติดมาครบทุกเบราว์เซอร์)
    function downloadWorkbook(XLSX, wb, name) {
        const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = document.createElement('a');
        a.href = url; a.download = name; a.style.display = 'none';
        document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    }

    // ---- ส่งออกประวัติการบำรุงรักษาทั้งหมด (ใช้สำรองข้อมูล) ----
    // ชีต 1: สรุปอ่านง่าย / ชีต 2: รายการค่าใช้จ่าย / ชีต 3: ข้อมูลดิบทุกช่องในฟอร์ม (ไว้กู้คืน)
    // subset: ส่งออกเฉพาะรายการที่ให้มา (ใช้ตอนย้ายประวัติเก่าออก) · คืนค่า true เมื่อดาวน์โหลดสำเร็จ
    async function exportHistoryExcel(subset, fileName) {
        if (!Array.isArray(subset)) { subset = null; fileName = null; }   // เรียกจากปุ่ม (onclick) ไม่มีพารามิเตอร์
        try {
            toast('กำลังเตรียมไฟล์ประวัติ...');
            const [recs, XLSX] = await Promise.all([subset || HistoryStore.all({ maxAge: 0 }), loadSheetJS()]);
            await loadTransformers().catch(() => {});
            if (!recs.length) { alert('ยังไม่มีประวัติการบำรุงรักษา'); return; }
            const sorted = recs.slice().sort((a, b) => (recordDate(a) || '').localeCompare(recordDate(b) || ''));
            const costRows = r => {
                const out = [];
                [1, 2, 3].forEach(sec => {
                    const raw = r.data && r.data['cost-section-' + sec];
                    try { const rows = typeof raw === 'string' ? JSON.parse(raw) : raw;
                        (Array.isArray(rows) ? rows : []).forEach(x => { if (x && (x.item || x.qty || x.price)) out.push(Object.assign({ sec }, x)); });
                    } catch (e) {}
                });
                return out;
            };
            const summary = [], costs = [], raw = [];
            sorted.forEach(r => {
                const d = r.data || {};
                const pea = C.normalizePea(r.peaId || d['trans-id']) || r.peaId || '';
                const tr = pea ? find(pea) : null;
                const items = costRows(r);
                const sub = items.reduce((a, x) => a + (parseFloat(x.qty) || 0) * (parseFloat(x.price) || 0), 0);
                const date = recordDate(r);
                summary.push({
                    'วันที่ทำงาน': date ? thDate(date) : (r.date || ''), 'เลข PEA': pea,
                    'CA': d['cost-owner-no'] || (tr && tr.ca) || '', 'ผู้ใช้ไฟ': d['cost-owner'] || (tr && tr.name) || '',
                    'สถานที่': r.location || d.location || '', 'kVA': d['size-kva'] || (tr && tr.kva) || '',
                    'ผู้ตรวจสอบ': d['sign-name'] || '', 'เริ่ม': d['time-start'] || '', 'ถึง': d['time-end'] || '',
                    'ค่าใช้จ่าย (ก่อน VAT)': Math.round(sub * 100) / 100, 'VAT 7%': Math.round(sub * 7) / 100,
                    'รวมทั้งสิ้น': Math.round(sub * 107) / 100,
                    'ออกใบปะหน้าแล้ว': r.completionLetterAt ? thDate(r.completionLetterAt) : '',
                    'เลขหนังสือ': r.completionLetterNo || '', 'หมายเหตุ': d['general-remarks'] || '', 'รหัสบันทึก': String(r.id || '')
                });
                items.forEach(x => costs.push({
                    'รหัสบันทึก': String(r.id || ''), 'วันที่ทำงาน': date ? thDate(date) : '', 'เลข PEA': pea,
                    'หมวด': x.sec, 'รายการ': x.item || '', 'จำนวน': parseFloat(x.qty) || x.qty || '',
                    'ราคาต่อหน่วย': parseFloat(x.price) || x.price || '',
                    'เป็นเงิน': Math.round((parseFloat(x.qty) || 0) * (parseFloat(x.price) || 0) * 100) / 100
                }));
                const flat = { 'รหัสบันทึก': String(r.id || ''), 'บันทึกเมื่อ': r.date || '' };
                Object.keys(d).sort().forEach(k => { if (!/^cost-section-/.test(k)) flat[k] = d[k]; });
                [1, 2, 3].forEach(sec => { flat['cost-section-' + sec] = (d['cost-section-' + sec] || '').slice(0, 30000); });
                raw.push(flat);
            });
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'สรุปประวัติ');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(costs.length ? costs : [{ 'รายการ': 'ไม่มีรายการค่าใช้จ่าย' }]), 'รายการค่าใช้จ่าย');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(raw), 'ข้อมูลดิบ');
            downloadWorkbook(XLSX, wb, fileName || `ประวัติบำรุงรักษา_${C.todayISO()}.xlsx`);
            toast(`ส่งออกประวัติ ${recs.length.toLocaleString()} รายการแล้ว`);
            return true;
        } catch (e) {
            console.error(e);
            alert('ส่งออกประวัติไม่สำเร็จ: ' + e.message);
            return false;
        }
    }

    async function exportExcel() {
        try {
            await loadTransformers();
            const XLSX = await loadSheetJS();
            const rows = filtered().map(t => ({
                'สถานะ': STATUS[t._due.status].label,
                'เลข PEA': t.peaNo, 'CA': t.ca, 'ชื่อผู้ใช้ไฟ': t.name, 'เบอร์โทร': t.phone,
                'สถานที่': t.location, 'กลุ่ม': C.GROUPS[t.group] || t.group, 'กลุ่มย่อย': t.subGroup,
                'kVA': t.kva, 'ประเภทกิจการ': t.businessType, 'ชนิด': t.trType, 'PEA METER': t.meterNo,
                'ปีติดตั้ง (พ.ศ.)': t.installYear ? t.installYear + 543 : '',
                'วันที่ติดตั้ง': thDate(t.installDate).replace('-', ''),
                'บำรุงรักษาล่าสุด': thDate(t.lastMaintenance).replace('-', ''),
                'วาระถัดไป': thDate(t._due.nextDue).replace('-', ''),
                'สถานะการติดต่อ': t.customerStatus, 'อยู่ในประกัน': isWarranty(t) ? 'ใช่' : '', 'หมายเหตุ': t.notes,
                'ต้องตรวจสอบ': t.needsReview ? (t.reviewReasons || []).join(', ') : ''
            }));
            const ws = XLSX.utils.json_to_sheet(rows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'ทะเบียนหม้อแปลง');
            downloadWorkbook(XLSX, wb, `ทะเบียนหม้อแปลง_${C.todayISO()}.xlsx`);
        } catch (e) {
            alert('ส่งออกไม่สำเร็จ: ' + e.message);
        }
    }

    // =================================================================
    // 🕘 ดึงวันบำรุงรักษาจากประวัติที่เคยบันทึกในแอป (transformer_history)
    // =================================================================
    function recordDate(r) {
        const d = r.data || {};
        if (d['sign-date']) return d['sign-date'];
        if (r.timestamp) {
            const t = new Date(r.timestamp);
            return C.todayISO(t);
        }
        return null;
    }

    async function syncFromHistory(opts) {
        const quiet = opts && opts.quiet;
        const m = $('tr-sync-modal');
        m.querySelector('.tr-modal-body').innerHTML = '<p class="tr-muted">กำลังอ่านประวัติการบำรุงรักษาในแอป...</p>';
        m.querySelector('.tr-modal-foot').innerHTML = `<button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('tr-sync-modal')">ปิด</button>`;
        m.classList.add('show');
        try {
            await loadTransformers();
            const recs = await HistoryStore.all({ maxAge: 0 });
            if (quiet && !recs.length) { closeModal('tr-sync-modal'); return; }
            // หาบันทึกล่าสุดของหม้อแปลงแต่ละลูก
            const latest = new Map();
            const unmatched = new Map();
            recs.forEach(r => {
                const d = r.data || {};
                const pea = C.normalizePea(r.peaId || d['trans-id']);
                const date = recordDate(r);
                if (!date) return;
                if (pea && findById(pea)) {
                    const cur = latest.get(pea);
                    if (!cur || date > cur.date) latest.set(pea, { date, rec: r });
                } else {
                    const key = pea || ('?' + (r.location || r.id));
                    const cur = unmatched.get(key);
                    if (!cur || date > cur.date) unmatched.set(key, { pea, date, rec: r });
                }
            });
            const updates = [];
            latest.forEach(({ date, rec }, pea) => {
                const t = findById(pea);
                if (!t.lastMaintenance || date > t.lastMaintenance) {
                    updates.push(Object.assign({}, t, { lastMaintenance: date, lastRecordId: rec.id }));
                }
            });
            for (const t of updates) await saveTransformer(t);
            state.unmatchedHistory = Array.from(unmatched.values());
            refreshViews();
            const um = state.unmatchedHistory;
            m.querySelector('.tr-modal-body').innerHTML = `
                <div class="tr-import-sum">
                    <div>ประวัติในแอป <strong>${recs.length}</strong> รายการ</div>
                    <div>ตรงกับทะเบียน <strong>${latest.size}</strong> ลูก</div>
                    <div>อัปเดตวันบำรุงรักษา <strong>${updates.length}</strong> ลูก</div>
                </div>
                ${updates.length ? `<ul class="tr-mini">${updates.map(t => `<li onclick="TRUI.openDetail('${esc(t.id)}')">
                    <div class="tr-mini-main"><strong>${esc(t.peaNo)}</strong><span>${esc(t.name || t.location)}</span></div>
                    <div class="tr-mini-side tr-st-ok">${thDate(t.lastMaintenance)}</div></li>`).join('')}</ul>` : ''}
                ${um.length ? `<h4 style="margin:1rem 0 .3rem;color:var(--primary-color)">${um.length} หม้อแปลงในประวัติที่ไม่มีในทะเบียน</h4>
                    <p class="tr-muted">กดรายการเพื่อเปิดบันทึก หรือ "เพิ่มเข้าทะเบียน"</p>
                    <ul class="tr-mini">${um.map(u => `<li onclick="TRUI.openRecord(${Number(u.rec.id)})">
                        <div class="tr-mini-main"><strong>${esc(u.pea || 'ไม่มีเลข PEA')}</strong><span>${esc(u.rec.location || '')}</span></div>
                        <div class="tr-mini-side">${thDate(u.date)}</div></li>`).join('')}</ul>` : ''}`;
            m.querySelector('.tr-modal-foot').innerHTML = `
                ${um.some(u => u.pea) ? `<button type="button" class="tr-btn tr-btn-primary" onclick="TRUI.addUnmatched()">＋ เพิ่มเข้าทะเบียน (${um.filter(u => u.pea).length})</button>` : ''}
                <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('tr-sync-modal')">ปิด</button>`;
        } catch (e) {
            console.error(e);
            m.querySelector('.tr-modal-body').innerHTML = `<p class="tr-warn">อ่านประวัติไม่สำเร็จ: ${esc(e.message)}</p>`;
        }
    }

    // สร้างหม้อแปลงในทะเบียนจากบันทึกเดิมที่มีเลข PEA แต่ไม่อยู่ในทะเบียน
    async function addUnmatched() {
        const list = (state.unmatchedHistory || []).filter(u => u.pea && !findById(u.pea));
        try {
            for (const u of list) {
                const d = u.rec.data || {};
                await saveTransformer({
                    id: u.pea, peaNo: u.pea, ca: '', name: u.rec.location || d['location'] || '',
                    phone: '', location: d['location'] || u.rec.location || '', branch: d['pea-branch'] || '',
                    kva: Number(d['size-kva']) || null, businessType: '', installYear: null, installDate: null,
                    trType: '', meterNo: '', group: 'customer', subGroup: '', customerStatus: '', notes: '',
                    lastMaintenance: u.date, lastRecordId: u.rec.id, active: true,
                    needsReview: true, reviewReasons: ['เพิ่มจากประวัติในแอป — เติมข้อมูลลูกค้าให้ครบ'],
                    source: 'ประวัติการบันทึกในแอป', createdAt: Date.now()
                });
            }
            closeModal('tr-sync-modal');
            toast(`เพิ่มหม้อแปลง ${list.length} ลูกเข้าทะเบียนแล้ว`);
            refreshViews();
        } catch (e) {
            alert('เพิ่มไม่สำเร็จ: ' + e.message);
        }
    }

    // ---------- กันบีบนิ้วซูมทั้งหน้า (Safari iOS ไม่สน user-scalable=no) ----------
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev =>
        document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
    document.addEventListener('touchmove', e => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    let lastTouchEnd = 0;
    document.addEventListener('touchend', e => {           // กันแตะสองครั้งแล้วซูม
        const now = Date.now();
        if (now - lastTouchEnd < 300 && !(e.target.closest && e.target.closest('input,textarea,select'))) e.preventDefault();
        lastTouchEnd = now;
    }, { passive: false });

    // ---------- เมนูหลัก: หน้าแรก / งาน / หม้อแปลง / ตั้งค่า + บันทึกใหม่ (PC และมือถือเหมือนกัน) ----------
    const NAV_IC = {
        home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/>',
        jobs: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
        registry: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
        settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
        add: '<path d="M12 5v14M5 12h14"/>'
    };
    const NAV = [
        ['home', 'หน้าแรก', 'TRUI.backHome()'],
        ['jobs', 'งาน', 'TRJobs.open()'],
        ['registry', 'หม้อแปลง', "TRUI.openRegistry('all')"],
        ['settings', 'ตั้งค่า', 'TRUI.openSettings()']
    ];
    const navIc = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${NAV_IC[k]}</svg>`;
    function topLinks(a) {
        return NAV.map(([k, label, fn]) => `<button type="button" class="hs-tab ${a === k ? 'active' : ''}" ${a === k ? 'aria-current="page"' : ''}
                onclick="${a === k && k === 'home' ? "window.scrollTo({top:0,behavior:'smooth'})" : fn}">${navIc(k)} ${label}</button>`).join('') +
            `<button type="button" class="hs-navlink emph only-pmt" onclick="newRecordClick()">${navIc('add')} บันทึกใหม่</button>`;
    }
    function renderNavSlots() {
        const item = (key, label, onclick, active) => `<button type="button" class="hs-bn-item ${active === key ? 'active' : ''}" ${active === key ? 'aria-current="page"' : ''} onclick="${onclick}">
            <span class="hs-bn-ic">${navIc(key)}</span><span>${label}</span></button>`;
        document.querySelectorAll('.tr-nav-slot').forEach(slot => {
            const a = slot.dataset.active;
            slot.innerHTML = `<nav class="hs-bottomnav" aria-label="เมนูหลัก">
                ${item('home', 'หน้าแรก', a === 'home' ? "window.scrollTo({top:0,behavior:'smooth'})" : 'TRUI.backHome()', a)}
                ${item('jobs', 'งาน', 'TRJobs.open()', a)}
                <button type="button" class="hs-bn-item hs-bn-add only-pmt" onclick="newRecordClick()" aria-label="บันทึกข้อมูลใหม่">
                    <span class="hs-bn-ic">${navIc('add')}</span><span>บันทึกใหม่</span></button>
                ${item('registry', 'หม้อแปลง', "TRUI.openRegistry('all')", a)}
                ${item('settings', 'ตั้งค่า', 'TRUI.openSettings()', a)}
            </nav>`;
        });
        // หน้าแรก: เมนูในแถบหัว
        document.querySelectorAll('.tr-top-links').forEach(nav => { nav.innerHTML = topLinks(nav.dataset.active); });
        // หน้าอื่น (PC): แถบหัวแบบเดียวกับหน้าแรก
        const u = JSON.parse(localStorage.getItem('pea_current_user') || '{}');
        const logo = document.querySelector('#home-page .hs-logo');
        document.querySelectorAll('.tr-desk-top').forEach(el => {
            el.innerHTML = `<header class="hs-topbar">
                <div class="hs-brand" role="button" tabindex="0" title="หน้าแรก" onclick="TRUI.backHome()">${logo ? logo.outerHTML : ''}<div class="hs-brand-text"><strong>ระบบบำรุงรักษาหม้อแปลง</strong><span>PEA Transformer Maintenance System</span></div></div>
                <nav class="hs-navlinks" aria-label="เมนูหลัก">${topLinks(el.dataset.active)}</nav>
                <div class="hs-user" role="button" tabindex="0" title="ตั้งค่าผู้ใช้" onclick="TRUI.openSettings()">
                    <div class="hs-user-text"><div class="hs-user-name">${esc(u.name || '-')}</div><div class="hs-user-pos">${esc(u.position || '')}</div></div></div>
            </header>`;
        });
    }

    function openSettings() {
        showPage('settings-page');
        const u = JSON.parse(localStorage.getItem('pea_current_user') || '{}');
        if (typeof displayAvatar === 'function') { try { displayAvatar(u.avatar, u.name); } catch (e) { /* ignore */ } }
    }

    // แก้ชื่อผู้ใช้ (เหมือนปุ่มแก้ไขตำแหน่งของแอปเดิม: เก็บในเครื่อง + Firestore users)
    async function editName() {
        const u = JSON.parse(localStorage.getItem('pea_current_user') || '{}');
        const v = prompt('กรอกชื่อ-นามสกุล:', u.name || '');
        if (v === null) return;
        const name = v.trim();
        if (!name) { alert('กรุณากรอกชื่อ'); return; }
        u.name = name;
        localStorage.setItem('pea_current_user', JSON.stringify(u));
        if (typeof db !== 'undefined' && db && u.uid) {
            try { await db.collection('users').doc(u.uid).set({ name, position: u.position || '' }, { merge: true }); }
            catch (e) { console.error('บันทึกชื่อขึ้น Firestore ไม่สำเร็จ:', e); }
        }
        if (typeof renderLoggedInUI === 'function') renderLoggedInUI(u);
        toast('บันทึกชื่อแล้ว');
    }

    // ---------- ผูกเหตุการณ์ ----------
    // แถบแจ้งสถานะออฟไลน์ (บันทึกได้ตามปกติ ข้อมูลจะส่งขึ้นเมื่อกลับมาออนไลน์)
    function bindOfflineBadge() {
        let el = $('tr-offline');
        if (!el) {
            el = document.createElement('div');
            el.id = 'tr-offline';
            el.setAttribute('role', 'status');
            document.body.appendChild(el);
        }
        const update = (changed) => {
            const off = navigator.onLine === false;
            el.textContent = 'ออฟไลน์ — ดูข้อมูลที่เคยโหลดและบันทึกได้ จะส่งขึ้นระบบเมื่อมีสัญญาณ';
            el.classList.toggle('show', off);
            if (!off && changed) { toast('กลับมาออนไลน์แล้ว — กำลังส่งข้อมูลที่ค้างไว้'); if (window.HistoryStore) HistoryStore.invalidate(); }
        };
        window.addEventListener('online', () => update(true));
        window.addEventListener('offline', () => update(true));
        update(false);
    }

    function bind() {
        bindOfflineBadge();
        renderNavSlots();
        const q = $('tr-reg-search');
        if (q) q.addEventListener('input', () => { state.query = q.value; renderRegistry(); });
        const cts = $('tr-reg-contact');
        if (cts) {
            cts.innerHTML = '<option value="all">ทุกสถานะการติดต่อ</option><option value="none">ยังไม่ได้แจ้ง</option>' +
                CONTACT.map(x => `<option value="${esc(x.v)}">${esc(x.v)}</option>`).join('');
            cts.addEventListener('change', () => { state.contact = cts.value; renderRegistry(); });
        }
        const g = $('tr-reg-group');
        if (g) g.addEventListener('change', () => { state.group = g.value; renderRegistry(); });
        const so = $('tr-reg-sort');
        if (so) {
            so.innerHTML = Object.keys(SORTS).map(k => {
                const L = SORTS[k].label;
                const [up, down] = k === 'status' ? ['ด่วนก่อน', 'ด่วนหลัง'] : (k === 'kva' ? ['เล็ก → ใหญ่', 'ใหญ่ → เล็ก'] :
                    (k === 'last' || k === 'due') ? ['เก่า → ใหม่', 'ใหม่ → เก่า'] : ['ก → ฮ / 0 → 9', 'ฮ → ก / 9 → 0']);
                return `<option value="${k}:1">เรียง: ${L} (${up})</option><option value="${k}:-1">เรียง: ${L} (${down})</option>`;
            }).join('');
            so.value = state.sort.key + ':' + state.sort.dir;
            so.addEventListener('change', () => { const [k, d] = so.value.split(':'); setSort(k, Number(d)); });
        }
        document.querySelectorAll('#registry-page .tr-chip').forEach(b => {
            b.addEventListener('click', () => { state.filter = b.dataset.filter; syncFilterUI(); renderRegistry(); });
        });
        document.querySelectorAll('.tr-modal').forEach(m => {
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
        });
        attachSuggest('trans-id', false);
        const next = $('btn-next');
        if (next) next.addEventListener('click', () => {
            const pea = C.normalizePea(($('trans-id') || {}).value);
            const t = (state.currentId && findById(state.currentId)) || (pea && findById(pea));
            if (t && (!pea || t.peaNo === pea)) fillCostOwner(t, false);
        });
        attachSuggest('location', true);
        // หน้าแรกเปิดอยู่แล้วตอนโหลด → วาดแดชบอร์ด
        setTimeout(renderDashboard, 300);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();

    window.TRUI = {
        openRegistry, openDetail, saveDetail, closeModal, startMaintenance, openImport, commitImport,
        exportExcel, exportHistoryExcel, renderDashboard, sortBy: setSort, dashTab: setDashTab, openRecord, showPage, syncFromHistory, addUnmatched,
        addNew: () => openDetail(''), remove: removeTransformer,
        // ใช้โดย letters.js
        load: loadTransformers, find: findById, data: () => state.list, save: saveTransformer, visible: filtered,
        getConfig, setConfig, contactOf, isWarranty, toast, followLists,
        backLabel: () => prevPage === 'registry-page' ? 'หน้าทะเบียน' : prevPage === 'jobs-page' ? 'หน้างาน' : 'หน้าแรก',
        back: () => {
            if (prevPage === 'registry-page') openRegistry();
            else if (prevPage === 'jobs-page' && window.TRJobs) TRJobs.open(TRJobs.currentStage && TRJobs.currentStage());
            else if (typeof window.showHomePage === 'function') window.showHomePage(); else showPage('home-page');
        },
        openSettings, editName,
        backHome: () => { if (typeof window.showHomePage === 'function') window.showHomePage(); else showPage('home-page'); }
    };
    window.trOnMaintenanceSaved = onMaintenanceSaved;
})();
