// =====================================================================
// งานบำรุงรักษาตามแผนก (ผบส. / ผมต.)
// ขั้นงานคิดจากข้อมูลในทะเบียนหม้อแปลงที่มีอยู่แล้ว (ไม่มี collection ใหม่ ไม่ต้องย้ายข้อมูล)
//   due       ถึงวาระ / เปิดงานตามคำขอ — ผบส. ออกหนังสือแจ้ง
//   notified  แจ้งแล้ว รอตอบรับ (ครบ 3 เดือนเตือนตามซ้ำ) — ผบส.
//   accepted  ตอบรับแล้ว รอนัดวัน — ผมต.
//   sched     นัดแล้ว รอบำรุงรักษา — ผมต.
//   bill      บำรุงรักษาแล้ว รอออกแจ้งค่าใช้จ่าย — ผมต. (ออกแล้ว = ปิดงาน)
//   unpaid    ยังไม่ชำระ (ตัวเสริม ไม่บังคับ) — ผบส. ติ๊ก "ชำระแล้ว"
// ฟิลด์ที่เพิ่มในเอกสารหม้อแปลง: jobOpenedAt, acceptedAt, appointDate, paidAt, postponeUntil, closedReason
// =====================================================================
(function () {
    'use strict';
    const C = window.TRCore;
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const TH_DAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
    function thDate(iso, withDay) {
        if (!iso) return '-';
        const [y, m, d] = iso.split('-').map(Number);
        const wd = withDay ? TH_DAY[new Date(y, m - 1, d).getDay()] + ' ' : '';
        return `${wd}${d} ${TH_MON[m - 1]} ${String(y + 543).slice(-2)}`;
    }

    const FOLLOW_UP_DAYS = 90;      // แจ้งแล้วครบ 3 เดือนยังไม่ตอบ → เตือนตามซ้ำ
    const BILL_WINDOW_DAYS = 90;    // เหมือน "รอออกใบปะหน้า" เดิม
    const UNPAID_WINDOW_DAYS = 365;

    const STAGES = {
        due:      { label: 'ถึงวาระ',             short: 'ถึงวาระ',      owner: 'pbs', empty: 'ไม่มีงานถึงวาระ' },
        notified: { label: 'แจ้งแล้ว รอตอบรับ',    short: 'รอตอบรับ',     owner: 'pbs', empty: 'ไม่มีงานรอตอบรับ' },
        accepted: { label: 'ตอบรับแล้ว รอนัดวัน',   short: 'รอนัดวัน',     owner: 'pmt', empty: 'ไม่มีงานรอนัด' },
        sched:    { label: 'นัดแล้ว รอบำรุงรักษา',  short: 'นัดแล้ว',      owner: 'pmt', empty: 'ไม่มีนัดหมาย' },
        bill:     { label: 'รอออกแจ้งค่าใช้จ่าย',   short: 'รอแจ้งค่าใช้จ่าย', owner: 'pmt', empty: 'ไม่มีงานรอออกแจ้งค่าใช้จ่าย' },
        unpaid:   { label: 'ยังไม่ชำระ',           short: 'ยังไม่ชำระ',    owner: 'pbs', empty: 'ไม่มีรายการค้างชำระ', optional: true }
    };
    const ORDER = ['due', 'notified', 'accepted', 'sched', 'bill', 'unpaid'];
    const DEPT = { pbs: 'ผบส.', pmt: 'ผมต.' };

    const contact = t => ((window.TRUI && TRUI.contactOf(t)) || {}).v || '';
    const warranty = t => !!(window.TRUI && TRUI.isWarranty(t));

    // ---------- ขั้นงานของหม้อแปลง 1 ลูก (null = ไม่มีงานค้าง) ----------
    function stageOf(t, today) {
        today = today || C.todayISO();
        if (!t || t.active === false || t.deleted || t.kind === 'config') return null;
        const c = contact(t);
        if (c === 'ยกเลิกการใช้งาน') return null;
        const lm = t.lastMaintenance || '';
        if (lm && t.lastRecordId && !(t.completionLetterAt && t.completionLetterAt >= lm) && !warranty(t) &&
            c !== 'ไม่ประสงค์ดำเนินการ' && C.daysBetween(lm, today) <= BILL_WINDOW_DAYS) return 'bill';
        if (t.postponeUntil && t.postponeUntil > today) return null;
        if (c === 'ตอบรับแล้ว') return t.appointDate && t.appointDate > lm ? 'sched' : 'accepted';
        if (c === 'รอการตอบรับ' && (!t.noticeSentAt || !lm || t.noticeSentAt > lm)) return 'notified';
        if (c === 'ไม่ประสงค์ดำเนินการ' && !t.postponeUntil) return null;
        if (t.jobOpenedAt && (!lm || t.jobOpenedAt > lm)) return 'due';
        const s = t._due && t._due.status;
        return s === 'overdue' || s === 'dueSoon' ? 'due' : null;
    }
    function isUnpaid(t, today) {
        today = today || C.todayISO();
        const lm = t.lastMaintenance || '', L = t.completionLetterAt || '';
        return !!(L && lm && L >= lm && !warranty(t) && t.active !== false && !t.deleted &&
            !(t.paidAt && t.paidAt >= L) && C.daysBetween(L, today) <= UNPAID_WINDOW_DAYS);
    }
    function followUp(t, today) {
        return !!t.noticeSentAt && C.daysBetween(t.noticeSentAt, today || C.todayISO()) >= FOLLOW_UP_DAYS;
    }

    function groups(list, today) {
        today = today || C.todayISO();
        const g = {};
        ORDER.forEach(k => { g[k] = []; });
        (list || []).forEach(t => {
            const s = stageOf(t, today);
            if (s) g[s].push(t);
            if (isUnpaid(t, today)) g.unpaid.push(t);
        });
        const by = f => (a, b) => String(f(a) || '').localeCompare(String(f(b) || ''));
        g.due.sort((a, b) => ((a._due && a._due.daysLeft) ?? 9e9) - ((b._due && b._due.daysLeft) ?? 9e9));
        g.notified.sort(by(t => t.noticeSentAt || '9'));   // ไม่มีวันที่แจ้ง ไปท้ายรายการ
        g.accepted.sort(by(t => t.acceptedAt || '0'));
        g.sched.sort(by(t => t.appointDate));
        g.bill.sort(by(t => t.lastMaintenance));
        g.unpaid.sort(by(t => t.completionLetterAt));
        return g;
    }

    // ---------- สิทธิ์ ----------
    const R = () => window.TRRoles;
    const myDept = () => (R() && R().dept && R().dept()) || null;
    const isAdmin = () => !!(R() && R().isAdmin && R().isAdmin());
    const canAct = owner => (R() && R().canAct) ? R().canAct(owner) : true;

    // ---------- บันทึก ----------
    async function update(id, changes, msg) {
        const t = TRUI.find(id);
        if (!t) return;
        try {
            await TRUI.save(Object.assign({}, t, changes));
            if (msg) TRUI.toast(msg);
        } catch (e) {
            alert('บันทึกไม่สำเร็จ: ' + e.message);
        }
        refreshAll();
    }
    function refreshAll() {
        if ($('jobs-page') && $('jobs-page').style.display === 'block') render();
        renderHome();
        const m = $('tr-detail-modal');
        if (m && m.classList.contains('show') && m.dataset.id) decorateDetail(TRUI.find(m.dataset.id));
    }

    // ---------- หน้าต่างถามสั้น ๆ (วันที่ / เหตุผล) ----------
    function ask(title, bodyHtml, okLabel) {
        return new Promise(resolve => {
            let m = $('jb-ask');
            if (!m) {
                m = document.createElement('div');
                m.id = 'jb-ask';
                m.className = 'tr-modal';
                m.setAttribute('role', 'dialog');
                m.setAttribute('aria-modal', 'true');
                document.body.appendChild(m);
            }
            m.innerHTML = `<div class="tr-modal-box jb-ask-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">${esc(title)}</h3>
                    <button type="button" class="tr-modal-x" aria-label="ปิด">&times;</button></div>
                <form class="tr-modal-body jb-ask-body">${bodyHtml}</form>
                <div class="tr-modal-foot"><button type="button" class="tr-btn tr-btn-ghost jb-no">ยกเลิก</button>
                    <button type="button" class="tr-btn tr-btn-primary jb-ok">${esc(okLabel || 'บันทึก')}</button></div></div>`;
            const form = m.querySelector('form');
            const done = v => { m.classList.remove('show'); resolve(v); };
            m.onclick = e => { if (e.target === m) done(null); };
            m.querySelector('.tr-modal-x').onclick = () => done(null);
            m.querySelector('.jb-no').onclick = () => done(null);
            const ok = () => {
                if (!form.reportValidity()) return;
                const fd = new FormData(form), out = {};
                fd.forEach((v, k) => { out[k] = String(v).trim(); });
                done(out);
            };
            m.querySelector('.jb-ok').onclick = ok;
            form.onsubmit = e => { e.preventDefault(); ok(); };
            m.classList.add('show');
            const first = form.querySelector('input,select,textarea');
            if (first) setTimeout(() => first.focus(), 50);
        });
    }

    // ---------- การกระทำแต่ละขั้น ----------
    const A = {
        notice: id => window.TRLetters && TRLetters.openNotice(id),
        async accept(id) {
            const t = TRUI.find(id); if (!t) return;
            if (!confirm(`${t.name || t.peaNo}: ผู้ใช้ไฟตอบรับแล้ว ส่งงานให้ ผมต.?`)) return;
            update(id, { customerStatus: 'ตอบรับแล้ว', acceptedAt: C.todayISO(), appointDate: null, postponeUntil: null }, 'ส่งงานให้ ผมต. แล้ว');
        },
        async appoint(id) {
            const t = TRUI.find(id); if (!t) return;
            const v = await ask(t.appointDate && t.appointDate > (t.lastMaintenance || '') ? 'เปลี่ยนวันนัด' : 'บันทึกวันนัด',
                `<p class="jb-ask-who">${esc(t.peaNo || '')} · ${esc(t.name || t.location || '')}</p>
                 <label>วันนัด<input type="date" name="d" required min="${C.todayISO()}" value="${esc(t.appointDate && t.appointDate >= C.todayISO() ? t.appointDate : '')}"></label>`);
            if (v && v.d) update(id, { appointDate: v.d }, 'บันทึกวันนัด ' + thDate(v.d, true));
        },
        record: id => TRUI.startMaintenance(id),
        bill(id) {
            const t = TRUI.find(id);
            if (t && window.TRLetters) TRLetters.openCompletion(Number(t.lastRecordId), t.id);
        },
        async paid(id, on) {
            update(id, { paidAt: on ? C.todayISO() : null }, on ? 'ทำเครื่องหมายชำระแล้ว' : 'ยกเลิกเครื่องหมายชำระแล้ว');
        },
        async open(id) {
            const t = TRUI.find(id); if (!t) return;
            if (!confirm(`เปิดงานบำรุงรักษา ${t.peaNo || ''} ${t.name || ''} (ลูกค้าขอ)?`)) return;
            update(id, { jobOpenedAt: C.todayISO(), postponeUntil: null, closedReason: null,
                customerStatus: ['ไม่ประสงค์ดำเนินการ', 'บำรุงรักษาแล้วเสร็จ'].includes(contact(t)) ? '' : (t.customerStatus || '') }, 'เปิดงานแล้ว');
        },
        async close(id) {
            const t = TRUI.find(id); if (!t) return;
            const next = C.addMonths(C.todayISO(), 12);
            const v = await ask('ปิดงาน / เลื่อน',
                `<p class="jb-ask-who">${esc(t.peaNo || '')} · ${esc(t.name || t.location || '')}</p>
                 <label class="jb-radio"><input type="radio" name="how" value="no" checked> ไม่ประสงค์ดำเนินการ (เตือนอีกครั้งรอบหน้า)</label>
                 <label class="jb-radio"><input type="radio" name="how" value="later"> เลื่อนไปวันที่</label>
                 <label>วันที่เตือนอีกครั้ง<input type="date" name="d" value="${esc(next)}" min="${C.todayISO()}"></label>
                 <label>หมายเหตุ<input type="text" name="r" maxlength="120" placeholder="ไม่บังคับ"></label>`, 'ปิดงาน');
            if (!v) return;
            const until = v.d || next;
            if (v.how === 'no') update(id, { customerStatus: 'ไม่ประสงค์ดำเนินการ', postponeUntil: until, closedReason: v.r || 'ไม่ประสงค์ดำเนินการ', jobOpenedAt: null }, 'ปิดงานแล้ว');
            else update(id, { postponeUntil: until, closedReason: v.r || 'เลื่อน', jobOpenedAt: null }, 'เลื่อนไป ' + thDate(until));
        }
    };

    // ปุ่มของแต่ละขั้น (เฉพาะแผนกเจ้าของขั้น / ผู้ดูแล)
    function actionsHtml(t, stage, today) {
        const id = esc(t.id);
        const b = (fn, label, cls) => `<button type="button" class="tr-btn tr-btn-sm ${cls || ''}" onclick="event.stopPropagation();TRJobs.act('${fn}','${id}')">${label}</button>`;
        if (stage === 'unpaid') {
            const on = t.paidAt && t.paidAt >= (t.completionLetterAt || '');
            return canAct('pbs')
                ? `<label class="jb-paid" onclick="event.stopPropagation()"><input type="checkbox" ${on ? 'checked' : ''} onchange="TRJobs.act('paid','${id}',this.checked)"> ชำระแล้ว</label>`
                : '';
        }
        if (!canAct(STAGES[stage].owner)) return '';
        switch (stage) {
            case 'due': return b('notice', 'ออกหนังสือแจ้ง', 'tr-btn-primary') + b('close', 'ปิด/เลื่อน', 'tr-btn-ghost');
            case 'notified': return b('accept', 'ตอบรับแล้ว → ส่ง ผมต.', 'tr-btn-primary') +
                (followUp(t, today) ? b('notice', 'แจ้งซ้ำ') : '') + b('close', 'ปิด/เลื่อน', 'tr-btn-ghost');
            case 'accepted': return b('appoint', 'บันทึกวันนัด', 'tr-btn-primary');
            case 'sched': return b('record', 'บันทึกผล', 'tr-btn-primary') + b('appoint', 'เลื่อนนัด', 'tr-btn-ghost');
            case 'bill': return b('bill', 'ออกแจ้งค่าใช้จ่าย', 'tr-btn-primary');
        }
        return '';
    }
    function metaText(t, stage, today) {
        switch (stage) {
            case 'due':
                if (t.jobOpenedAt && (!t.lastMaintenance || t.jobOpenedAt > t.lastMaintenance)) return { txt: 'เปิดงานตามคำขอ ' + thDate(t.jobOpenedAt) };
                if (t._due && t._due.daysLeft < 0) return { txt: 'เกินวาระ ' + (-t._due.daysLeft) + ' วัน', warn: true };
                return { txt: 'ครบวาระ ' + thDate(t._due && t._due.nextDue) };
            case 'notified': {
                if (!t.noticeSentAt) return { txt: 'รอการตอบรับ (ไม่มีวันที่แจ้ง)' };
                const d = Math.max(0, C.daysBetween(t.noticeSentAt, today));
                return followUp(t, today)
                    ? { txt: `แจ้ง ${thDate(t.noticeSentAt)} · แจ้งแล้ว ${d} วัน · ครบ 3 เดือน แจ้งซ้ำได้`, warn: true }
                    : { txt: `แจ้ง ${thDate(t.noticeSentAt)} · แจ้งแล้ว ${d} วัน (อีก ${FOLLOW_UP_DAYS - d} วันแจ้งซ้ำได้)` };
            }
            case 'accepted': return { txt: t.acceptedAt ? 'ตอบรับ ' + thDate(t.acceptedAt) : 'ตอบรับแล้ว' };
            case 'sched': {
                const d = C.daysBetween(today, t.appointDate);
                return { txt: 'นัด ' + thDate(t.appointDate, true) + (d < 0 ? ` (เลยนัด ${-d} วัน)` : d === 0 ? ' (วันนี้)' : ` (อีก ${d} วัน)`), warn: d < 0 };
            }
            case 'bill': return { txt: 'บำรุงรักษา ' + thDate(t.lastMaintenance) };
            case 'unpaid': return { txt: 'แจ้งค่าใช้จ่าย ' + thDate(t.completionLetterAt) };
        }
        return { txt: '' };
    }
    function cardHtml(t, stage, today) {
        const m = metaText(t, stage, today);
        const acts = actionsHtml(t, stage, today);
        return `<li class="jb-card" onclick="TRUI.openDetail('${esc(t.id)}')">
            <div class="jb-card-main">
                <strong>${esc(t.name || t.location || 'ไม่ระบุชื่อ')}</strong>
                <span>PEA ${esc(t.peaNo || '—')}${t.kva ? ' · ' + esc(t.kva) + ' kVA' : ''}${t.group === 'highway' ? ' · แขวงทางหลวง' : ''}</span>
                <span class="jb-meta ${m.warn ? 'jb-warn' : ''}">${esc(m.txt)}</span>
            </div>
            ${acts ? `<div class="jb-acts">${acts}</div>` : ''}
        </li>`;
    }

    // =================================================================
    // หน้า "งาน"
    // =================================================================
    const view = { scope: null, stage: 'all', q: '', limit: {} };
    const PAGE_SIZE = 30;

    async function open(stage) {
        TRUI.showPage('jobs-page');
        if (view.scope === null) view.scope = myDept() ? 'mine' : 'all';
        view.stage = stage && STAGES[stage] ? stage : 'all';
        if (stage && STAGES[stage] && view.scope === 'mine' && myDept() && STAGES[stage].owner !== myDept() && !isAdmin()) view.scope = 'all';
        view.limit = {};
        const root = $('jb-root');
        if (root && !root.innerHTML) root.innerHTML = '<p class="tr-empty">กำลังโหลด...</p>';
        try { await TRUI.load(); } catch (e) { if (root) root.innerHTML = `<p class="tr-empty">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message)}</p>`; return; }
        render();
    }

    function stagesInScope() {
        const d = myDept();
        if (view.scope === 'mine' && d) return ORDER.filter(k => STAGES[k].owner === d);
        return ORDER.slice();
    }
    function matches(t, q) {
        if (!q) return true;
        return [t.peaNo, t.name, t.location, t.ca, t.id].some(v => String(v || '').toLowerCase().includes(q));
    }

    function render() {
        const root = $('jb-root');
        if (!root) return;
        const today = C.todayISO();
        const g = groups(TRUI.data(), today);
        const q = view.q.trim().toLowerCase();
        const inScope = stagesInScope();
        if (view.stage !== 'all' && !inScope.includes(view.stage)) view.stage = 'all';
        const shown = view.stage === 'all' ? inScope : [view.stage];
        const d = myDept();
        const note = '';
        const scopeChips = d ? `<div class="jb-scope" role="group" aria-label="ขอบเขต">
                <button type="button" class="${view.scope === 'mine' ? 'active' : ''}" aria-pressed="${view.scope === 'mine'}" onclick="TRJobs.setScope('mine')">งานของ ${DEPT[d]}</button>
                <button type="button" class="${view.scope === 'all' ? 'active' : ''}" aria-pressed="${view.scope === 'all'}" onclick="TRJobs.setScope('all')">ทั้งหมด</button>
            </div>` : '';
        const chip = (k, label, n, cls) => `<button type="button" class="tr-chip ${view.stage === k ? 'active' : ''}" onclick="TRJobs.setStage('${k}')">${label}${n === null ? '' : ` <span class="tr-chip-n">${n}</span>`}</button>`;
        const count = k => g[k].filter(t => matches(t, q)).length;
        const upcoming = g.sched.filter(t => t.appointDate >= today).slice(0, 6);
        const showCal = upcoming.length && shown.some(k => STAGES[k].owner === 'pmt');

        root.innerHTML = `
            ${note}
            <div class="jb-bar">
                ${scopeChips}
                <input type="search" id="jb-search" placeholder="ค้นหา PEA, ชื่อ, สถานที่, CA" value="${esc(view.q)}" aria-label="ค้นหางาน">
            </div>
            <div class="tr-chips">${chip('all', 'ทุกขั้น', null)}${inScope.map(k => chip(k, STAGES[k].short, count(k))).join('')}</div>
            ${showCal ? `<div class="jb-cal"><strong>นัดหมายที่จะถึง</strong>${upcoming.map(t =>
                `<button type="button" class="jb-cal-item" onclick="TRUI.openDetail('${esc(t.id)}')"><b>${esc(thDate(t.appointDate, true))}</b><span>${esc(t.peaNo || '')} · ${esc(t.name || t.location || '')}</span></button>`).join('')}</div>` : ''}
            <div class="jb-board ${shown.length === 1 ? 'one' : ''}">
                ${shown.map(k => {
                    const items = g[k].filter(t => matches(t, q));
                    const lim = view.limit[k] || PAGE_SIZE;
                    const own = STAGES[k].owner;
                    return `<section class="jb-col jb-${own}" data-stage="${k}">
                        <div class="jb-col-head"><span class="jb-own">${DEPT[own]}${STAGES[k].optional ? ' · ไม่บังคับ' : ''}</span>
                            <h2>${STAGES[k].label} <span class="jb-n">${items.length}</span></h2></div>
                        ${items.length ? `<ul class="jb-list">${items.slice(0, lim).map(t => cardHtml(t, k, today)).join('')}</ul>` +
                            (items.length > lim ? `<button type="button" class="db-more" onclick="TRJobs.more('${k}')">แสดงเพิ่ม (${items.length - lim} รายการ)</button>` : '')
                            : `<p class="db-empty">${STAGES[k].empty}</p>`}
                    </section>`;
                }).join('')}
            </div>`;
        const s = $('jb-search');
        if (s) s.oninput = () => {
            view.q = s.value;
            const pos = s.selectionStart;
            render();
            const n = $('jb-search'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
        };
    }

    // =================================================================
    // การ์ด "งานของฉัน" หน้าแรก (แทน "งานที่ต้องติดตาม")
    // =================================================================
    // รายการย่อในการ์ดหน้าแรก: บรรทัดรองเน้นวันที่ของขั้นนั้น + ป้ายจำนวนวันด้านขวา
    function homeItem(t, k, today) {
        const days = iso => iso ? Math.max(0, C.daysBetween(iso, today)) : null;
        let hi = '', pill = '', cls = 'jb-p-pbs';
        switch (k) {
            case 'due':
                if (t.jobOpenedAt && (!t.lastMaintenance || t.jobOpenedAt > t.lastMaintenance)) { hi = 'ลูกค้าขอ ' + thDate(t.jobOpenedAt); pill = 'ลูกค้าขอ'; }
                else if (t._due && t._due.daysLeft < 0) { hi = 'ครบวาระ ' + thDate(t._due.nextDue); pill = `เกิน ${-t._due.daysLeft} วัน`; cls = 'jb-p-bad'; }
                else { hi = 'ครบวาระ ' + thDate(t._due && t._due.nextDue); pill = `อีก ${t._due ? t._due.daysLeft : '-'} วัน`; cls = 'jb-p-soon'; }
                break;
            case 'notified': {
                const d = days(t.noticeSentAt);
                if (d === null) { hi = 'ไม่มีวันที่แจ้ง'; pill = 'รอตอบรับ'; break; }
                hi = 'แจ้ง ' + thDate(t.noticeSentAt) + (d >= FOLLOW_UP_DAYS ? ' · แจ้งซ้ำได้' : ` · อีก ${FOLLOW_UP_DAYS - d} วันแจ้งซ้ำ`);
                pill = `แจ้งแล้ว ${d} วัน`;
                cls = d >= FOLLOW_UP_DAYS ? 'jb-p-bad' : d >= 60 ? 'jb-p-soon' : 'jb-p-pbs';
                break;
            }
            case 'accepted': {
                const d = days(t.acceptedAt);
                hi = t.acceptedAt ? 'ตอบรับ ' + thDate(t.acceptedAt) : 'ตอบรับแล้ว';
                pill = d === null ? 'รอนัด' : `รอนัด ${d} วัน`; cls = d !== null && d > 30 ? 'jb-p-soon' : 'jb-p-pmt';
                break;
            }
            case 'sched': {
                const d = C.daysBetween(today, t.appointDate);
                hi = 'นัด ' + thDate(t.appointDate, true);
                pill = d < 0 ? `เลยนัด ${-d} วัน` : d === 0 ? 'วันนี้' : `อีก ${d} วัน`;
                cls = d < 0 ? 'jb-p-bad' : d <= 3 ? 'jb-p-soon' : 'jb-p-pmt';
                break;
            }
            case 'bill': {
                const d = days(t.lastMaintenance);
                hi = 'บำรุงรักษา ' + thDate(t.lastMaintenance);
                pill = `ทำแล้ว ${d} วัน`; cls = d > 30 ? 'jb-p-bad' : d > 14 ? 'jb-p-soon' : 'jb-p-pmt';
                break;
            }
            case 'unpaid': {
                const d = days(t.completionLetterAt);
                hi = 'แจ้งค่าใช้จ่าย ' + thDate(t.completionLetterAt);
                pill = `ค้าง ${d} วัน`; cls = d > 60 ? 'jb-p-bad' : 'jb-p-pbs';
                break;
            }
        }
        return `<li onclick="TRUI.openDetail('${esc(t.id)}')">
            <div class="tr-mini-main">
                <strong>${esc(t.name || t.location || 'ไม่ระบุชื่อ')}</strong>
                <em class="jb-hi ${cls}">${esc(hi)}</em>
                <span>PEA ${esc(t.peaNo || '—')}${t.kva ? ' · ' + esc(t.kva) + ' kVA' : ''}</span>
            </div>
            <div class="tr-pill ${cls}">${esc(pill)}</div>
        </li>`;
    }

    const HOME_LIMIT = 3;
    let homeTab = null;
    function renderHome() {
        const box = $('tr-follow');
        if (!box || !window.TRUI) return;
        const body = box.querySelector('.tr-follow-body');
        const head = box.querySelector('.db-card-head h3');
        const d = myDept();
        if (head) head.innerHTML = 'งานของฉัน' + (d ? ` <span class="jb-dept-tag">${DEPT[d]}</span>` : '');
        const list = TRUI.data();
        if (!list.length) { body.innerHTML = '<p class="db-empty">ยังไม่มีข้อมูลหม้อแปลง</p>'; return; }
        const today = C.todayISO();
        const g = groups(list, today);
        // หน้าแรกไม่แสดง "ยังไม่ชำระ" (ตัวเสริม) — ดูได้ในหน้างาน
        const keys = (d ? ORDER.filter(k => STAGES[k].owner === d) : ORDER).filter(k => !STAGES[k].optional);
        const sub = k => {
            const it = g[k];
            if (!it.length) return '';
            if (k === 'due') { const n = it.filter(t => t._due && t._due.daysLeft < 0).length; return n ? { t: `เกินวาระ ${n} ลูก`, w: true } : ''; }
            if (k === 'notified') { const n = it.filter(t => followUp(t, today)).length; return n ? { t: `ครบ 3 เดือน แจ้งซ้ำได้ ${n} ราย`, w: true } : ''; }
            if (k === 'sched') { const n = it.filter(t => t.appointDate < today).length; return n ? { t: `เลยนัด ${n} ราย`, w: true } : ''; }
            return '';
        };
        if (!homeTab || !keys.includes(homeTab)) homeTab = keys.find(k => g[k].length) || keys[0];
        const n = k => `<span class="db-tab-n jb-n-${STAGES[k].owner}">${g[k].length.toLocaleString()}</span>`;
        body.innerHTML = `
            <div class="db-tabs jb-hp-tabs" role="tablist">
                ${keys.map(k => `<button type="button" role="tab" class="db-tab ${k === homeTab ? 'active' : ''}"
                    onclick="TRJobs.homeTab('${k}')">${STAGES[k].short} ${n(k)}</button>`).join('')}
            </div>
            <div class="jb-hp" style="--cols:${Math.min(3, keys.length)}">
                ${keys.map(k => {
                    const s = sub(k), it = g[k];
                    return `<div class="db-pane jb-hp-pane ${k === homeTab ? 'active' : ''}" data-stage="${k}">
                        <div class="jb-hp-head"><span>${STAGES[k].label} ${n(k)}</span>${s ? `<small class="${s.w ? 'jb-warn' : ''}">${esc(s.t)}</small>` : ''}</div>
                        ${it.length ? `<ul class="tr-mini">${it.slice(0, HOME_LIMIT).map(t => homeItem(t, k, today)).join('')}</ul>
                            <button type="button" class="db-more" onclick="TRJobs.open('${k}')">ดูทั้งหมด ${it.length.toLocaleString()} รายการ ›</button>`
                            : `<p class="db-empty">${STAGES[k].empty}</p>`}
                    </div>`;
                }).join('')}
            </div>`;
    }
    function setHomeTab(k) { homeTab = k; renderHome(); }

    // =================================================================
    // ส่วนงานในหน้าต่างรายละเอียดหม้อแปลง
    // =================================================================
    function decorateDetail(t) {
        const m = $('tr-detail-modal');
        if (!m || !t) return;
        m.dataset.id = t.id;
        const body = m.querySelector('.tr-modal-body');
        let box = body.querySelector('.jb-detail');
        if (!box) { box = document.createElement('div'); box.className = 'jb-detail'; body.insertBefore(box, body.firstChild); }
        const today = C.todayISO();
        const st = stageOf(t, today);
        const unpaid = isUnpaid(t, today);
        const lm = t.lastMaintenance || '';
        const steps = [
            ['แจ้งวาระ', t.noticeSentAt && (!lm || t.noticeSentAt > lm || st === 'bill' || unpaid) ? thDate(t.noticeSentAt) : ''],
            ['ตอบรับ', t.acceptedAt && (!lm || t.acceptedAt > lm || st === 'bill' || unpaid) ? thDate(t.acceptedAt) : (contact(t) === 'ตอบรับแล้ว' ? '✓' : '')],
            ['นัดวัน', t.appointDate && (t.appointDate > lm || st === 'bill' || unpaid) ? thDate(t.appointDate) : ''],
            ['บำรุงรักษา', (st === 'bill' || unpaid) && lm ? thDate(lm) : ''],
            ['แจ้งค่าใช้จ่าย', unpaid || (t.completionLetterAt && t.completionLetterAt >= lm && lm && st !== 'bill') ? thDate(t.completionLetterAt) : ''],
            ['ชำระ', t.paidAt && t.completionLetterAt && t.paidAt >= t.completionLetterAt ? thDate(t.paidAt) : '']
        ];
        const stageTxt = st ? `<span class="jb-stage jb-${STAGES[st].owner}">${STAGES[st].label} · ${DEPT[STAGES[st].owner]}</span>`
            : (unpaid ? '<span class="jb-stage jb-pbs">ปิดงานแล้ว · ยังไม่ชำระ</span>' : '<span class="jb-stage jb-none">ไม่มีงานค้าง</span>');
        const postponed = !st && t.postponeUntil && t.postponeUntil > today
            ? `<span class="tr-muted">${esc(t.closedReason || 'เลื่อน')} · เตือนอีกครั้ง ${thDate(t.postponeUntil)}</span>` : '';
        const acts = (st ? actionsHtml(t, st, today) : '') + (unpaid ? actionsHtml(t, 'unpaid', today) : '') +
            (!st && canAct('pbs') ? `<button type="button" class="tr-btn tr-btn-sm" onclick="TRJobs.act('open','${esc(t.id)}')">เปิดงาน (ลูกค้าขอ)</button>` : '');
        box.innerHTML = `<div class="jb-detail-top">${stageTxt}${postponed}</div>
            <ol class="jb-steps">${steps.map(([l, v]) => `<li class="${v ? 'done' : ''}"><span>${l}</span><b>${esc(v || '–')}</b></li>`).join('')}</ol>
            ${acts ? `<div class="jb-acts">${acts}</div>` : ''}`;
    }

    function act(fn, id, arg) {
        if (!A[fn]) return;
        return A[fn](id, arg);
    }

    window.TRJobs = {
        STAGES, ORDER, stageOf, isUnpaid, groups, open, render, renderHome, decorateDetail, homeTab: setHomeTab, act,
        currentStage: () => view.stage === 'all' ? null : view.stage,
        setScope: s => { view.scope = s; render(); },
        setStage: k => { view.stage = k; render(); },
        more: k => { view.limit[k] = (view.limit[k] || PAGE_SIZE) + PAGE_SIZE; render(); }
    };
    window.addEventListener('tr-role-ready', () => {
        view.scope = myDept() ? 'mine' : 'all';
        renderHome();
        if ($('jobs-page') && $('jobs-page').style.display === 'block') render();
    });
})();
