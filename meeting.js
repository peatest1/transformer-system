// =====================================================================
// สไลด์นำเสนอประชุมประจำเดือน
// สร้างจากประวัติการบำรุงรักษา (HistoryStore) + ทะเบียนหม้อแปลง (TRUI)
// เปิด: TRMeeting.open()  — ต้องโหลดหลัง transformers-ui.js
// =====================================================================
(function () {
    'use strict';

    const C = window.TRCore;
    const MON = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
                 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    const MON_S = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const OFFICE = 'การไฟฟ้าส่วนภูมิภาคสาขาเบตง';
    const LOGO = 'pea-logo-wide.png';
    const LOGO_LIGHT = 'pea-logo-wide-light.png';
    const LOGO_ALT = 'โลโก้ PEA การไฟฟ้าส่วนภูมิภาค';
    const JOBS_PER_SLIDE = 12;
    const FOLLOW_ROWS = 5;
    const AGENDA_KEY = 'pea_meeting_agenda_';

    const st = { key: null, index: 0, slides: [], built: false };
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const pad = n => String(n).padStart(2, '0');
    const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
    const parseKey = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1); };
    const addMonths = (k, n) => { const d = parseKey(k); return keyOf(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
    const monthName = k => { const d = parseKey(k); return MON[d.getMonth()] + ' ' + (d.getFullYear() + 543); };
    const monthShort = k => { const d = parseKey(k); return MON_S[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(-2); };
    const isoTh = (iso, withYear) => {
        if (!iso) return '-';
        const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
        if (isNaN(d)) return String(iso);
        return d.getDate() + ' ' + MON_S[d.getMonth()] + (withYear ? ' ' + (d.getFullYear() + 543) : '');
    };
    const num = n => Math.round(n).toLocaleString('th-TH');
    const baht = n => Math.round(n).toLocaleString('th-TH');

    // ---------------------------------------------------------------
    // ข้อมูล
    // ---------------------------------------------------------------
    async function collect(key) {
        const [recs] = await Promise.all([
            window.HistoryStore ? HistoryStore.all({ maxAge: 60000 }) : [],
            window.TRUI ? TRUI.load().catch(() => []) : []
        ]);
        const list = window.TRUI ? TRUI.data() : [];
        const dated = recs.map(r => ({ r, d: historyRecordDate(r) })).filter(x => x.d && !isNaN(x.d));
        const countIn = k => dated.filter(x => keyOf(x.d) === k);

        const inM = countIn(key).sort((a, b) => a.d - b.d);
        const cost = inM.reduce((a, x) => a + historyRecordCost(x.r), 0);
        const prevN = countIn(addMonths(key, -1)).length;
        const year = parseKey(key).getFullYear();
        const ytd = dated.filter(x => x.d.getFullYear() === year && keyOf(x.d) <= key);
        const ytdCost = ytd.reduce((a, x) => a + historyRecordCost(x.r), 0);

        const trend = [];
        for (let i = 11; i >= 0; i--) { const k = addMonths(key, -i); trend.push({ k, n: countIn(k).length }); }

        const jobs = inM.map(({ r, d }) => {
            const f = r.data || {};
            const pea = (C && C.normalizePea(r.peaId || f['trans-id'])) || r.peaId || f['trans-id'] || '';
            const tr = pea && window.TRUI ? TRUI.find(pea) : null;
            return {
                date: keyOf(d) + '-' + pad(d.getDate()), pea,
                kva: f['size-kva'] || (tr && tr.kva) || '',
                place: r.location || f.location || (tr && (tr.location || tr.name)) || '',
                cost: historyRecordCost(r), letter: !!r.completionLetterAt
            };
        });
        const kvaCount = {};
        jobs.forEach(j => { const k = String(j.kva || '').trim(); if (k) kvaCount[k] = (kvaCount[k] || 0) + 1; });
        const maxK = Math.max(0, ...Object.values(kvaCount));
        const topKva = Object.keys(kvaCount).filter(k => kvaCount[k] === maxK).sort((a, b) => parseFloat(a) - parseFloat(b));

        const active = list.filter(t => t._due && t._due.status !== 'inactive');
        const status = { overdue: 0, dueSoon: 0, ok: 0, unknown: 0 };
        active.forEach(t => { if (status[t._due.status] != null) status[t._due.status]++; });

        const follow = window.TRUI && TRUI.followLists ? TRUI.followLists(list) : { cover: [], notice: [] };

        const nowKey = keyOf(new Date());
        const plan = [0, 1, 2].map(i => {
            const k = addMonths(nowKey, i);
            return { k, n: active.filter(t => t._due.status !== 'overdue' && t._due.nextDue && t._due.nextDue.slice(0, 7) === k).length };
        });

        return {
            key, jobs, cost, prevN, ytdN: ytd.length, ytdCost, trend,
            letters: jobs.filter(j => j.letter).length,
            notices: list.filter(t => t.noticeSentAt && String(t.noticeSentAt).slice(0, 7) === key).length,
            topKva, status, activeN: active.length, follow, plan, planOverdue: status.overdue,
            today: C ? C.todayISO() : new Date().toISOString().slice(0, 10)
        };
    }

    // ---------------------------------------------------------------
    // สไลด์
    // ---------------------------------------------------------------
    const logo = light => `<img class="logo" src="${light ? LOGO_LIGHT : LOGO}" alt="${LOGO_ALT}">`;
    const foot = (left, n) => `<div class="foot"><p>${left}</p><p>${n}</p></div>`;
    const slide = (cls, body) => `<section class="mt-slide ${cls}">${body}</section>`;

    function build(D) {
        const M = monthName(D.key);
        const asOf = 'ข้อมูล ณ ' + isoTh(D.today, true);
        const out = [];
        let page = 1;
        const next = () => ++page;

        // 1. ปก
        out.push(slide('dark', `
            <img class="logo-cover" src="${LOGO_LIGHT}" alt="${LOGO_ALT}">
            <p class="eyebrow">ประชุมประจำเดือน ${monthName(addMonths(D.key, 1))}</p>
            <h1>รายงานงานบำรุงรักษาหม้อแปลง</h1>
            <div class="cover-rule"></div>
            <p class="cover-sub">ผลการดำเนินงานเดือน${M}</p>
            <p class="cover-meta">${OFFICE}</p>
            ${foot(asOf, 'สร้างจากระบบบันทึกผลการบำรุงรักษาหม้อแปลง')}`));

        // 2. สรุป
        const n = D.jobs.length, diff = n - D.prevN;
        const diffTxt = diff > 0 ? `เพิ่มขึ้น ${diff}` : diff < 0 ? `ลดลง ${-diff}` : 'เท่ากัน';
        out.push(slide('', `${logo()}
            <p class="eyebrow">ภาพรวมเดือน${M}</p>
            <h2>สรุปผลการดำเนินงาน</h2>
            <div class="stats">
                <div class="stat hl"><p class="lbl">งานบำรุงรักษาเดือนนี้</p><p class="num">${num(n)}<span>เครื่อง</span></p>
                    <p class="note">เดือน${MON[parseKey(addMonths(D.key, -1)).getMonth()]} ${num(D.prevN)} เครื่อง (${diffTxt})</p></div>
                <div class="stat"><p class="lbl">ค่าใช้จ่ายเดือนนี้ (รวม VAT)</p><p class="num">${baht(D.cost)}<span>บาท</span></p>
                    <p class="note">${n ? 'เฉลี่ย ' + baht(D.cost / n) + ' บาทต่อเครื่อง' : 'ยังไม่มีงานในเดือนนี้'}</p></div>
                <div class="stat"><p class="lbl">สะสมตั้งแต่มกราคม ${parseKey(D.key).getFullYear() + 543}</p><p class="num">${num(D.ytdN)}<span>เครื่อง</span></p>
                    <p class="note">ค่าใช้จ่ายสะสม ${baht(D.ytdCost)} บาท (รวม VAT)</p></div>
            </div>
            <div class="facts">
                <div class="fact"><p class="fk">ออกหนังสือแจ้งแล้วเสร็จ</p><p class="fv">${num(D.letters)} จาก ${num(n)} ฉบับ</p></div>
                <div class="fact"><p class="fk">แจ้งเตือนผู้ใช้ไฟในเดือนนี้</p><p class="fv">${num(D.notices)} ราย</p></div>
                <div class="fact"><p class="fk">ขนาดที่ทำมากที่สุด</p><p class="fv">${D.topKva.length ? esc(D.topKva.slice(0, 2).join(' และ ')) + ' kVA' : '-'}</p></div>
            </div>
            ${foot(asOf, next())}`));

        // 3. แนวโน้ม 12 เดือน
        const maxT = Math.max(1, ...D.trend.map(t => t.n));
        const totalT = D.trend.reduce((a, t) => a + t.n, 0);
        const avg = (totalT / 12).toLocaleString('th-TH', { maximumFractionDigits: 1 });
        out.push(slide('', `${logo()}
            <p class="eyebrow">แนวโน้ม 12 เดือนล่าสุด</p>
            <div class="chart-head"><h2>จำนวนหม้อแปลงที่บำรุงรักษา</h2><p class="chip">แท่งสีส้ม = เดือนนี้ · เฉลี่ย ${avg} เครื่องต่อเดือน</p></div>
            <div class="chart">${D.trend.map(t => {
                const h = t.n ? Math.max(6, Math.round(t.n * 400 / maxT)) : 0;
                return `<div class="col${t.k === D.key ? ' now' : ''}"><p class="v">${num(t.n)}</p><div class="bar" style="height:${h}px"></div></div>`;
            }).join('')}</div>
            <div class="months">${D.trend.map(t => `<p${t.k === D.key ? ' class="now"' : ''}>${monthShort(t.k)}</p>`).join('')}</div>
            ${foot(asOf + ' · หน่วย: เครื่อง', next())}`));

        // 4. สถานะทะเบียน
        const S = D.status, tot = Math.max(1, S.overdue + S.dueSoon + S.ok + S.unknown);
        const seg = (v, c) => v ? `<div style="width:${(v * 100 / tot).toFixed(2)}%;background:${c}"></div>` : '';
        out.push(slide('', `${logo()}
            <p class="eyebrow">ทะเบียนหม้อแปลง ณ ${isoTh(D.today, true)}</p>
            <h2>สถานะวาระของหม้อแปลง ${num(D.activeN)} เครื่อง</h2>
            <div class="stack">${seg(S.overdue, '#B3412E')}${seg(S.dueSoon, '#C97B3D')}${seg(S.ok, '#3E7D5A')}${seg(S.unknown, '#8A8290')}</div>
            <div class="legend">
                <div class="lg over"><p class="n">${num(S.overdue)}</p><h3>เกินวาระ</h3><p>ต้องเร่งติดต่อ</p></div>
                <div class="lg soon"><p class="n">${num(S.dueSoon)}</p><h3>ใกล้วาระ</h3><p>ครบกำหนดภายใน 30 วัน</p></div>
                <div class="lg ok"><p class="n">${num(S.ok)}</p><h3>ยังไม่ถึงวาระ</h3><p>อยู่ในรอบปกติ</p></div>
                <div class="lg unk"><p class="n">${num(S.unknown)}</p><h3>ไม่ทราบวาระ</h3><p>ควรตรวจสอบประวัติ</p></div>
            </div>
            ${foot(asOf + ' · ไม่นับเครื่องที่เลิกใช้งาน', next())}`));

        // 5. ตารางงานของเดือน (แบ่งหน้าละ 12 รายการ)
        const pages = Math.max(1, Math.ceil(n / JOBS_PER_SLIDE));
        for (let p = 0; p < pages; p++) {
            const rows = D.jobs.slice(p * JOBS_PER_SLIDE, (p + 1) * JOBS_PER_SLIDE);
            const last = p === pages - 1;
            out.push(slide('', `${logo()}
                <p class="eyebrow">รายการงานเดือน${M}${pages > 1 ? ` (หน้า ${p + 1}/${pages})` : ''}</p>
                <h2>หม้อแปลงที่บำรุงรักษา ${num(n)} เครื่อง</h2>
                ${n ? `<table class="jobs">
                    <tr><th>วันที่ทำงาน</th><th>เลขที่ PEA</th><th class="r">ขนาด (kVA)</th><th>สถานที่</th><th class="r">ค่าใช้จ่าย รวม VAT (บาท)</th></tr>
                    ${rows.map(j => `<tr><td>${isoTh(j.date)} ${String(parseKey(D.key).getFullYear() + 543).slice(-2)}</td><td>${esc(j.pea || '-')}</td>
                        <td class="r">${esc(j.kva || '-')}</td><td class="place">${esc(j.place || '-')}</td><td class="r">${baht(j.cost)}</td></tr>`).join('')}
                    ${last ? `<tr class="tot"><td>รวม</td><td>${num(n)} เครื่อง</td><td class="r"></td><td></td><td class="r">${baht(D.cost)}</td></tr>` : ''}
                </table>` : `<p class="mt-empty">ไม่มีบันทึกการบำรุงรักษาในเดือน${M}</p>`}
                ${foot(asOf, next())}`));
        }

        // 6. งานที่ต้องติดตาม
        const rowsOf = (items, right) => items.length
            ? items.slice(0, FOLLOW_ROWS).map(t => `<div class="row"><p><b>${esc(t.peaNo || t.id || '-')}</b> · ${esc(t.location || t.name || '')}</p><p class="d">${right(t)}</p></div>`).join('') +
              (items.length > FOLLOW_ROWS ? `<p class="more">และอีก ${num(items.length - FOLLOW_ROWS)} รายการ</p>` : '')
            : '<p class="more">ไม่มีรายการค้าง</p>';
        const stLabel = { overdue: 'เกินวาระ', dueSoon: 'ใกล้วาระ', ok: 'ยังไม่ถึงวาระ', unknown: 'ไม่ทราบวาระ' };
        out.push(slide('', `${logo()}
            <p class="eyebrow">งานที่ต้องติดตาม</p>
            <h2>เรื่องค้างที่ต้องปิดให้จบ</h2>
            <div class="two">
                <div class="panel"><div class="ph"><h3>หนังสือแจ้งแล้วเสร็จ<br>ที่ยังไม่ได้ออก</h3><p class="n">${num(D.follow.cover.length)}</p></div>
                    ${rowsOf(D.follow.cover, t => 'ทำงานเสร็จ ' + isoTh(t.lastMaintenance))}</div>
                <div class="panel"><div class="ph"><h3>แจ้งผู้ใช้ไฟแล้ว<br>ยังไม่ได้บำรุงรักษา</h3><p class="n">${num(D.follow.notice.length)}</p></div>
                    ${rowsOf(D.follow.notice, t => 'แจ้งเมื่อ ' + isoTh(t.noticeSentAt) + (stLabel[t._due && t._due.status] ? ' · ' + stLabel[t._due.status] : ''))}</div>
            </div>
            ${foot(asOf + ' · ตรงกับการ์ด “งานที่ต้องติดตาม” หน้าแรก', next())}`));

        // 7. แผนงาน 3 เดือน
        const maxP = Math.max(1, D.planOverdue, ...D.plan.map(m => m.n));
        const planN = D.planOverdue + D.plan.reduce((a, m) => a + m.n, 0);
        const bar = (label, v, over) => `<div class="pl${over ? ' over' : ''}"><h3>${label}</h3>
            <div class="track"><div class="fill" style="width:${Math.round(v * 100 / maxP)}%"></div></div><p class="cnt">${num(v)} เครื่อง</p></div>`;
        out.push(slide('', `${logo()}
            <p class="eyebrow">แผนงาน 3 เดือนข้างหน้า</p>
            <h2>หม้อแปลงที่ถึงวาระ ${monthShort(D.plan[0].k)} ถึง ${monthShort(D.plan[2].k)}</h2>
            <p class="lead">รวม ${num(planN)} เครื่อง รวมเครื่องที่เกินวาระอยู่แล้ว ${num(D.planOverdue)} เครื่อง</p>
            <div class="plan">${bar('เกินวาระแล้ว', D.planOverdue, true)}${D.plan.map(m => bar(monthName(m.k), m.n)).join('')}</div>
            ${foot(asOf + ' · คิดจากวาระถัดไปในทะเบียน', next())}`));

        // 8. เรื่องเสนอที่ประชุม (พิมพ์เองได้ เก็บในเครื่องแยกตามเดือน)
        const ag = loadAgenda(D.key);
        out.push(slide('dark', `${logo(true)}
            <p class="eyebrow">เรื่องเสนอที่ประชุม</p>
            <h2>ประเด็นเพื่อพิจารณา</h2>
            <div class="items">${[0, 1, 2].map(i => `<div class="it"><p class="k">${i + 1}</p>
                <p contenteditable="true" data-i="${i}" data-ph="${i ? 'คลิกเพื่อพิมพ์เรื่องที่ ' + (i + 1) : 'คลิกเพื่อพิมพ์เรื่องที่ต้องการเสนอ'}">${esc(ag[i] || '')}</p></div>`).join('')}</div>
            ${foot('พิมพ์ได้ในหน้านี้ ระบบจำไว้ในเครื่องนี้', next())}`));
        return out;
    }

    function loadAgenda(key) {
        try { return JSON.parse(localStorage.getItem(AGENDA_KEY + key) || '[]'); } catch (e) { return []; }
    }
    function saveAgenda() {
        const deck = $('mt-deck');
        if (!deck || !st.key) return;
        const items = [...deck.querySelectorAll('[data-i]')].map(p => p.textContent.trim());
        try {
            if (items.some(Boolean)) localStorage.setItem(AGENDA_KEY + st.key, JSON.stringify(items));
            else localStorage.removeItem(AGENDA_KEY + st.key);
        } catch (e) { /* ignore */ }
    }

    // ---------------------------------------------------------------
    // หน้าจอแสดงผล
    // ---------------------------------------------------------------
    function ensureView() {
        let v = $('mt-view');
        if (v) return v;
        v = document.createElement('div');
        v.id = 'mt-view';
        v.className = 'mt-view';
        v.setAttribute('role', 'dialog');
        v.setAttribute('aria-label', 'สไลด์ประชุมประจำเดือน');
        v.innerHTML = `
            <div class="mt-bar">
                <span class="mt-title">สไลด์ประชุมประจำเดือน</span>
                <label class="mt-hide-sm" for="mt-month">ผลงานเดือน</label>
                <select id="mt-month" aria-label="เลือกเดือนที่รายงาน"></select>
                <button type="button" data-act="prev" aria-label="สไลด์ก่อนหน้า">‹</button>
                <span class="mt-count" id="mt-count">-</span>
                <button type="button" data-act="next" aria-label="สไลด์ถัดไป">›</button>
                <button type="button" data-act="full" class="mt-primary">นำเสนอเต็มจอ</button>
                <button type="button" data-act="print">พิมพ์ / PDF</button>
                <button type="button" data-act="close">ปิด</button>
            </div>
            <div class="mt-stage" id="mt-stage">
                <button type="button" class="mt-exit" data-act="exitfull">ออกจากเต็มจอ (Esc)</button>
                <div class="mt-deck" id="mt-deck"></div>
                <div class="mt-msg" id="mt-msg"></div>
            </div>`;
        document.body.appendChild(v);

        const sel = v.querySelector('#mt-month');
        const now = new Date();
        const opts = [];
        for (let i = 0; i < 24; i++) opts.push(keyOf(new Date(now.getFullYear(), now.getMonth() - i, 1)));
        sel.innerHTML = opts.map(k => `<option value="${k}">${monthName(k)}</option>`).join('');
        sel.addEventListener('change', () => { saveAgenda(); render(sel.value, 0); });

        v.addEventListener('click', e => {
            const b = e.target.closest('[data-act]');
            if (b) {
                const a = b.dataset.act;
                if (a === 'prev') go(-1); else if (a === 'next') go(1);
                else if (a === 'full') enterFull(); else if (a === 'exitfull') exitFull();
                else if (a === 'print') printDeck(); else if (a === 'close') close();
                return;
            }
            // เต็มจอ: แตะครึ่งขวา = ถัดไป / ครึ่งซ้าย = ย้อนกลับ
            if (v.classList.contains('full') && !e.target.closest('[contenteditable]')) {
                go(e.clientX > window.innerWidth / 3 ? 1 : -1);
            }
        });
        v.addEventListener('input', e => { if (e.target.matches('[data-i]')) saveAgenda(); });
        let sx = null, sy = null;
        const stage = v.querySelector('#mt-stage');
        stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
        stage.addEventListener('touchend', e => {
            if (sx == null) return;
            const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
            sx = null;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
        });
        window.addEventListener('resize', fit);
        document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) v.classList.remove('full'); setTimeout(fit, 50); });
        document.addEventListener('keydown', onKey);
        return v;
    }

    function onKey(e) {
        const v = $('mt-view');
        if (!v || !v.classList.contains('show')) return;
        if (e.target.closest && (e.target.closest('[contenteditable]') || e.target.tagName === 'SELECT')) {
            if (e.key === 'Escape') e.target.blur();
            return;
        }
        const k = e.key;
        if (['ArrowRight', 'PageDown', ' ', 'Enter', 'ArrowDown'].includes(k)) { e.preventDefault(); go(1); }
        else if (['ArrowLeft', 'PageUp', 'Backspace', 'ArrowUp'].includes(k)) { e.preventDefault(); go(-1); }
        else if (k === 'Home') { e.preventDefault(); show(0); }
        else if (k === 'End') { e.preventDefault(); show(st.slides.length - 1); }
        else if (k === 'Escape') { if (v.classList.contains('full')) exitFull(); else close(); }
        else if (k === 'f' || k === 'F') enterFull();
    }

    function fit() {
        const stage = $('mt-stage'), deck = $('mt-deck');
        if (!stage || !deck) return;
        const full = $('mt-view').classList.contains('full');
        const pad = full ? 0 : 24;
        const s = Math.min((stage.clientWidth - pad * 2) / 1920, (stage.clientHeight - pad * 2) / 1080);
        deck.style.transform = `scale(${s}) translate(-50%, -50%)`;
    }

    function show(i) {
        const slides = $('mt-deck').querySelectorAll('.mt-slide');
        if (!slides.length) return;
        st.index = Math.max(0, Math.min(slides.length - 1, i));
        slides.forEach((s, j) => s.classList.toggle('active', j === st.index));
        $('mt-count').textContent = (st.index + 1) + ' / ' + slides.length;
    }
    function go(d) { show(st.index + d); }

    async function render(key, index) {
        st.key = key;
        const deck = $('mt-deck'), msg = $('mt-msg');
        deck.style.visibility = 'hidden';
        msg.textContent = 'กำลังเตรียมสไลด์...';
        msg.style.display = 'flex';
        try {
            const D = await collect(key);
            if (st.key !== key) return;   // เปลี่ยนเดือนระหว่างโหลด
            st.slides = build(D);
            deck.innerHTML = st.slides.join('');
            msg.style.display = 'none';
            deck.style.visibility = '';
            fit();
            show(index || 0);
        } catch (e) {
            console.error(e);
            msg.textContent = 'โหลดข้อมูลไม่สำเร็จ: ' + (e.message || e);
        }
    }

    function defaultKey() {
        // ประชุมต้นเดือน → รายงานเดือนที่แล้ว / ครึ่งหลังของเดือน → เดือนปัจจุบัน
        const now = new Date();
        return keyOf(new Date(now.getFullYear(), now.getMonth() - (now.getDate() <= 20 ? 1 : 0), 1));
    }

    function open(key) {
        const v = ensureView();
        const k = key || st.key || defaultKey();
        v.querySelector('#mt-month').value = k;
        v.classList.add('show');
        document.body.classList.add('mt-open');
        render(k, 0);
    }
    function close() {
        saveAgenda();
        exitFull();
        const v = $('mt-view');
        if (v) v.classList.remove('show');
        document.body.classList.remove('mt-open');
    }
    function enterFull() {
        const v = $('mt-view');
        v.classList.add('full');
        if (v.requestFullscreen) v.requestFullscreen().catch(() => {}).finally(() => setTimeout(fit, 50));
        else fit();
    }
    function exitFull() {
        const v = $('mt-view');
        if (!v) return;
        v.classList.remove('full');
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        setTimeout(fit, 50);
    }

    // ---------------------------------------------------------------
    // พิมพ์ / บันทึก PDF: หน้าละ 1 สไลด์ ขนาด 16:9
    // ---------------------------------------------------------------
    function printDeck() {
        const deck = $('mt-deck');
        if (!deck || !deck.querySelector('.mt-slide')) return;
        saveAgenda();
        const base = new URL('.', location.href).href;
        const old = $('mt-print-frame');
        if (old) old.remove();
        const f = document.createElement('iframe');
        f.id = 'mt-print-frame';
        f.setAttribute('aria-hidden', 'true');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
        document.body.appendChild(f);
        const html = deck.innerHTML.replace(/ contenteditable="true"/g, '').replace(/ active"/g, '"');
        const doc = f.contentDocument;
        doc.open();
        doc.write(`<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><base href="${esc(base)}">
            <title>สไลด์ประชุม ${esc(monthName(st.key))}</title>
            <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&family=Kanit:wght@400;500;600&display=swap" rel="stylesheet">
            <link rel="stylesheet" href="meeting.css">
            <style>@page{size:1920px 1080px;margin:0}html,body{margin:0;padding:0;background:#fff}
            *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head>
            <body><div class="mt-deck mt-print">${html}</div></body></html>`);
        doc.close();
        const w = f.contentWindow;
        const ready = () => Promise.all([
            doc.fonts ? doc.fonts.ready : null,
            ...[...doc.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))
        ]);
        const go = () => ready().then(() => setTimeout(() => {
            w.focus(); w.print();
            setTimeout(() => f.remove(), 60000);
        }, 200));
        if (doc.readyState === 'complete') go(); else f.addEventListener('load', go, { once: true });
    }

    window.TRMeeting = { open, close, render: k => render(k, 0), _collect: collect };
})();
