// =====================================================================
// ออกหนังสือ: แจ้งถึงวาระ / เสนอราคา + Service Package / แจ้งค่าใช้จ่ายหลังบำรุงรักษา
// รูปแบบตามหนังสือตัวอย่างของ กฟส.เบตง (พิมพ์บนกระดาษหัวจดหมาย A4)
// ต้องโหลดหลัง transformers-core.js และ transformers-ui.js
// ค่าตั้ง (ราคาแพ็กเกจ, ข้อความหนังสือ, ผู้ลงนาม) ใช้ร่วมกันทั้งสำนักงาน
// เก็บใน Firestore: transformers/_config_letters (และสำรองไว้ในเครื่อง)
// =====================================================================
(function () {
    'use strict';

    const C = window.TRCore;
    const $ = id => document.getElementById(id);
    const CONFIG_ID = '_config_letters';
    const LOCAL_KEY = 'tr_letter_settings_v2';
    const OLD_LOCAL_KEY = 'tr_letter_settings_v1';
    const VAT = 0.07;

    // ข้อความที่แก้ไขได้ในหนังสือแต่ละแบบ
    const TEXT_KEYS = ['subject', 'attachments', 'intro', 'body', 'closing', 'signName', 'signPos', 'footer', 'priceRemark'];
    const STYLES = {
        notice:  { label: 'แจ้งถึงวาระ', desc: 'ตารางหม้อแปลง + วันที่บำรุงรักษาล่าสุด (ไม่แสดงราคา)' },
        price:   { label: 'แจ้งวาระ + ราคาบำรุงรักษา', desc: 'ตารางหม้อแปลงพร้อมค่าบำรุงรักษาตามขนาด (TR1–TR3)' },
        package: { label: 'เสนอบำรุงรักษา + Service Package', desc: 'ตาราง ๑ ค่าบำรุงรักษา และ/หรือ ตาราง ๒ แบบครบวงจร' }
    };

    const SIGN_SERVICE = {
        signName: '(นางสาวรัชนี ลาวัณย์วิทย์)',
        signPos: 'ผู้ช่วยผู้จัดการ (บริการลูกค้า) รักษาการแทน\nผู้จัดการ การไฟฟ้าส่วนภูมิภาคสาขาเบตง',
        footer: 'แผนกบริการและลูกค้าสัมพันธ์\nโทร. 0-7323-2035'
    };
    const SIGN_TECH = {
        signName: '(นายโรม หนูยวญ)',
        signPos: 'ผู้ช่วยผู้จัดการ (เทคนิค) รักษาการแทน\nผู้จัดการ การไฟฟ้าส่วนภูมิภาคสาขาเบตง'
    };
    const NOTICE_TEXT = Object.assign({
        subject: 'แจ้งรายละเอียดการบริการของการไฟฟ้าส่วนภูมิภาคสาขาเบตง',
        attachments: 'ใบแจ้งความต้องการให้ตรวจสอบและบำรุงรักษาหม้อแปลงไฟฟ้า',
        intro: 'ด้วยการไฟฟ้าส่วนภูมิภาคสาขาเบตง ได้ตระหนักถึงความสำคัญของคุณภาพและมาตรฐานให้บริการที่ดีนอกเหนือจากการจ่ายกระแสไฟฟ้า โดยได้จัดให้มีการตรวจสอบบำรุงรักษาหม้อแปลงไฟฟ้าขึ้น โดยมีหม้อแปลงที่รับผิดชอบและใช้งานอยู่ ดังนี้',
        body: 'ทั้งนี้ เพื่ออำนวยความสะดวกให้แก่ลูกค้า ซึ่งสามารถรับบริการได้จากการไฟฟ้าฯ ได้อย่างครบถ้วน โดยมีทีมงานที่มีความชำนาญ และมีประสบการณ์การไฟฟ้าส่วนภูมิภาคสาขาเบตง ตามรายละเอียดการให้บริการ (ตามเอกสารสิ่งที่ส่งมาด้วย)\n\nหากมีความประสงค์จะใช้บริการหรือไม่ โปรดระบุเหตุผลลงในแบบตอบรับให้ตรวจสอบและบำรุงรักษา ซึ่งได้แนบมาด้วยแล้ว หรือติดต่อได้ที่แผนกบริการและลูกค้าสัมพันธ์ การไฟฟ้าส่วนภูมิภาคสาขาเบตง หมายเลขโทรศัพท์ 0-7323-2035 หรือช่องทาง Line id : @459neufc',
        closing: 'จึงเรียนมาเพื่อโปรดพิจารณา',
        priceRemark: 'ราคาไม่รวมอุปกรณ์ชำรุดหรือเสื่อมสภาพที่ต้องสับเปลี่ยน'
    }, SIGN_SERVICE);

    const DEFAULTS = {
        office: 'การไฟฟ้าส่วนภูมิภาคสาขาเบตง\n1 ถนนสโมสร ตำบลเบตง อำเภอเบตง\nจังหวัดยะลา 95110',
        prefix: 'มท 5307.74/กฟส.เบตง',
        thaiDigits: true,
        printLogo: false,      // ใช้กระดาษหัวจดหมายที่มีตราอยู่แล้ว — ไม่พิมพ์โลโก้ แค่เว้นที่ไว้
        printOffice: true,
        // ราคาแพ็กเกจ (ก่อนภาษีมูลค่าเพิ่ม) — แก้ได้ที่ปุ่ม "ตั้งค่าราคาแพ็กเกจ"
        tiers: [
            { code: 'TR1', label: 'ระบบ 1 หรือ 3 เฟส ขนาดไม่เกิน 250 kVA', maxKva: 250, price: 3000, service: 20000 },
            { code: 'TR2', label: 'ระบบ 3 เฟส ขนาดมากกว่า 250 kVA ถึง 1,500 kVA', maxKva: 1500, price: 7000, service: 25000 },
            { code: 'TR3', label: 'ระบบ 3 เฟส ขนาดมากกว่า 1,500 kVA', maxKva: null, price: 9000, service: null }
        ],
        texts: {
            notice: Object.assign({}, NOTICE_TEXT),
            price: Object.assign({}, NOTICE_TEXT),
            package: Object.assign({
                subject: 'แจ้งรายละเอียดการบริการบำรุงรักษาหม้อแปลงไฟฟ้า',
                attachments: 'รายละเอียดการบำรุงรักษาหม้อแปลงไฟฟ้าและแบบครบวงจร Service Package',
                intro: 'ด้วยการไฟฟ้าส่วนภูมิภาคสาขาเบตง ได้ตระหนักถึงความสำคัญของคุณภาพและมาตรฐานให้บริการที่ดีนอกเหนือจากการจ่ายกระแสไฟฟ้า โดยมีการบริการตรวจสอบบำรุงรักษาหม้อแปลงไฟฟ้า โดย{ผู้ใช้ไฟ} มีหม้อแปลงที่รับผิดชอบและใช้งานอยู่ ดังนี้',
                body: 'หากมีความประสงค์จะให้การไฟฟ้าสาขาเบตง ดำเนินการตามรายละเอียดข้างต้น สามารถแจ้งตอบรับได้ที่การไฟฟ้าส่วนภูมิภาคสาขาเบตง หรือติดต่อได้ที่แผนกบริการและลูกค้าสัมพันธ์ การไฟฟ้าส่วนภูมิภาคสาขาเบตง หมายเลขโทรศัพท์ 0-7323-2035 หรือช่องทาง Line id : @459neufc',
                closing: 'จึงเรียนมาเพื่อโปรดพิจารณา',
                priceRemark: 'ราคาไม่รวมอุปกรณ์ชำรุดหรือเสื่อมสภาพที่ต้องสับเปลี่ยน',
                footer: SIGN_SERVICE.footer
            }, SIGN_TECH),
            completion: Object.assign({
                subject: 'แจ้งค่าใช้จ่ายในการตรวจสอบบำรุงรักษาหม้อแปลง',
                attachments: 'ใบแจ้งหนี้ค่าใช้จ่ายในการบำรุงรักษาหม้อแปลง | จำนวน 1 ชุด\nบันทึกผลการบำรุงรักษาหม้อแปลง | จำนวน 1 ชุด',
                intro: '', body: '', priceRemark: '',
                closing: 'จึงแจ้งมาเพื่อทราบและโปรดชำระเงินให้แก่ การไฟฟ้าส่วนภูมิภาคสาขาเบตง ต่อไปด้วย จักขอบคุณยิ่ง',
                footer: 'แผนกมิเตอร์และหม้อแปลง\nโทร. 0-7324-5430\nโทรสาร. 0-7323-0109'
            }, SIGN_TECH)
        }
    };

    const clone = o => JSON.parse(JSON.stringify(o));
    function mergeSettings(src) {
        const s = clone(DEFAULTS);
        if (!src) return s;
        ['office', 'prefix', 'thaiDigits', 'printLogo', 'printOffice'].forEach(k => {
            if (src[k] !== undefined && src[k] !== null && src[k] !== '') s[k] = src[k];
        });
        if (Array.isArray(src.tiers) && src.tiers.length) s.tiers = src.tiers;
        Object.keys(s.texts).forEach(k => {
            if (src.texts && src.texts[k]) Object.assign(s.texts[k], src.texts[k]);
        });
        return s;
    }
    // ค่าตั้งเดิมในเครื่องจากเวอร์ชันก่อน (ข้อความหนังสือแจ้งวาระ/ค่าใช้จ่าย)
    function legacyLocal() {
        try {
            const o = JSON.parse(localStorage.getItem(OLD_LOCAL_KEY) || 'null');
            if (!o) return null;
            const texts = {};
            if (o.notice) { texts.notice = o.notice; texts.price = o.notice; }
            if (o.completion) texts.completion = o.completion;
            return Object.assign({}, o, { texts, tiers: null });
        } catch (e) { return null; }
    }
    async function loadSettings() {
        let local = null;
        try { local = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); } catch (e) { /* ignore */ }
        let remote = null;
        try {
            const doc = await TRUI.getConfig(CONFIG_ID);
            remote = doc && doc.data;
        } catch (e) { console.warn('อ่านค่าตั้งหนังสือจาก Firestore ไม่ได้ — ใช้ค่าในเครื่อง', e); }
        return mergeSettings(remote || local || legacyLocal());
    }
    async function saveSettings(s) {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
        try { await TRUI.setConfig(CONFIG_ID, { data: s }); }
        catch (e) { console.warn('บันทึกค่าตั้งหนังสือขึ้น Firestore ไม่ได้ — เก็บไว้ในเครื่องนี้', e); }
    }

    // ---------- ราคาตามขนาดหม้อแปลง ----------
    function tierFor(kva, tiers) {
        const k = Number(kva);
        if (!k) return null;
        return (tiers || []).find(x => x.maxKva === null || x.maxKva === '' || x.maxKva === undefined || k <= Number(x.maxKva)) || null;
    }
    const withVat = n => Math.round((Number(n) || 0) * (1 + VAT) * 100) / 100;

    // ---------- ตัวช่วยข้อความไทย ----------
    function esc(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    const TH_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
    let useThaiDigits = true;
    // เปลี่ยนเป็นเลขไทย ยกเว้นคำที่มีอักษรอังกฤษปน (เช่น Line id @459neufc)
    function td(text) {
        const s = String(text === null || text === undefined ? '' : text);
        if (!useThaiDigits) return s;
        return s.replace(/[^\s]+/g, tok => /[A-Za-z]/.test(tok) ? tok : tok.replace(/\d/g, d => TH_DIGITS[d]));
    }
    const t = s => esc(td(s));        // แปลงเลข + escape สำหรับใส่ใน HTML

    const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    function fullDate(iso) {
        if (!iso) return '';
        const [y, m, d] = iso.split('-').map(Number);
        return `${d} ${MONTHS[m - 1]} ${y + 543}`;
    }
    function monthYear(iso) {
        if (!iso) return '-';
        const [y, m] = iso.split('-').map(Number);
        return `${MON[m - 1]} ${y + 543}`;
    }
    function money(n) {
        return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    // อ่านจำนวนเงินเป็นตัวอักษร เช่น 3210 → "สามพันสองร้อยสิบบาทถ้วน"
    function bahtText(amount) {
        const NUM = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
        const POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
        function readGroup(n, hasHigher) {      // 0..999999
            const ds = String(n).split('').reverse().map(Number);
            let out = '';
            for (let i = ds.length - 1; i >= 0; i--) {
                const d = ds[i];
                if (d === 0) continue;
                if (i === 1 && d === 1) out += 'สิบ';
                else if (i === 1 && d === 2) out += 'ยี่สิบ';
                else if (i === 0 && d === 1 && (ds.length > 1 || hasHigher)) out += 'เอ็ด';
                else out += NUM[d] + POS[i];
            }
            return out;
        }
        function read(n) {
            if (n === 0) return '';
            if (n >= 1000000) return read(Math.floor(n / 1000000)) + 'ล้าน' + readGroup(n % 1000000, true);
            return readGroup(n, false);
        }
        const r = Math.round((Number(amount) || 0) * 100);
        const baht = Math.floor(r / 100), satang = r % 100;
        if (!baht && !satang) return 'ศูนย์บาทถ้วน';
        return (baht ? read(baht) + 'บาท' : '') + (satang ? read(satang) + 'สตางค์' : 'ถ้วน');
    }

    function paras(text) {
        return String(text || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    }
    function lines(text) { return String(text || '').split('\n').map(s => s.trim()).filter(Boolean); }
    const fill = (text, L) => String(text || '').replace(/\{ผู้ใช้ไฟ\}/g, (L && L.customer) || '');

    // ---------- สถานะหน้าออกหนังสือ ----------
    const st = {
        type: null,          // 'notice' | 'completion'
        settings: null,
        texts: null,         // ข้อความแต่ละแบบ (แก้ไขระหว่างทำหนังสือ)
        letters: [],
        common: {},          // ช่องที่ใช้ร่วมทุกฉบับ (เลขที่, วันที่, รูปแบบ, ...)
        bulk: false,
        formHtml: ''
    };
    const textSet = () => st.texts[st.type === 'completion' ? 'completion' : st.common.style];

    // =================================================================
    // หนังสือแจ้งถึงวาระ / เสนอราคา
    // =================================================================
    function customerKey(tr) {
        if (tr.ca) return 'CA:' + tr.ca;
        return 'N:' + String(tr.name || tr.location || tr.id).replace(/\s+/g, '').replace(/\(.*$/, '');
    }
    function needsNotice(tr) {
        return ['overdue', 'dueSoon', 'unknown'].includes(tr._due && tr._due.status);
    }
    function rowPrices(r, tiers) {
        const tier = tierFor(r.kva, tiers);
        if (!r.pm) r.price = tier && tier.price ? Number(tier.price) : '';
        if (!r.sm) r.service = tier && tier.service ? Number(tier.service) : '';
        r.tier = tier ? tier.code : '';
    }

    function buildNoticeLetter(group, settings, preselectIds) {
        const rows = group.map(tr => {
            const r = {
                id: tr.id, unit: tr.location && tr.location !== tr.name ? tr.location : (tr.name || tr.location || ''),
                pea: tr.peaNo || '', kva: tr.kva || '', last: tr.lastMaintenance || '',
                checked: preselectIds ? preselectIds.has(tr.id) : needsNotice(tr)
            };
            rowPrices(r, settings.tiers);
            return r;
        });
        const first = group[0];
        return { to: first.name || first.location || '', customer: first.name || first.location || '', rows };
    }

    async function startNotice(makeLetters, bulk) {
        const settings = await loadSettings();
        st.type = 'notice'; st.settings = settings; st.bulk = bulk; st.formHtml = '';
        st.texts = clone(settings.texts);
        st.letters = makeLetters(settings);
        const lastStyle = localStorage.getItem('tr_letter_style') || 'notice';
        st.common = commonDefaults(settings, { style: STYLES[lastStyle] ? lastStyle : 'notice', tableMaint: true, tablePackage: true });
        renderEditor();
    }

    const nameKey = tr => String(tr.name || '').replace(/\s+/g, '').replace(/\(.*$/, '');

    // แจ้งวาระจากหม้อแปลง 1 ลูก: ถ้าผู้ใช้ไฟรายนี้มีหม้อแปลงหลายลูก (CA เดียวกัน หรือชื่อเดียวกันคนละ CA)
    // ให้เลือกก่อนว่าจะใส่ลูกไหนในหนังสือฉบับเดียวกัน
    async function openNotice(id) {
        await TRUI.load();
        const tr = TRUI.find(id);
        if (!tr) return;
        const all = TRUI.data().filter(x => x.active !== false || x.id === tr.id);
        const key = customerKey(tr);
        const byPea = (a, b) => String(a.peaNo || '').localeCompare(String(b.peaNo || ''));
        const same = all.filter(x => customerKey(x) === key).sort(byPea);
        const nk = nameKey(tr);
        const similar = nk.length >= 4 ? all.filter(x => customerKey(x) !== key && nameKey(x) === nk).sort(byPea) : [];
        if (same.length + similar.length <= 1) {
            await startNotice(settings => [buildNoticeLetter([tr], settings, new Set([tr.id]))], false);
            return;
        }
        showPicker(tr, same, similar);
    }

    let pickState = null;
    function showPicker(tr, same, similar) {
        pickState = { tr, items: same.concat(similar) };
        let m = $('lt-pick-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'lt-pick-modal';
            m.className = 'tr-modal';
            m.innerHTML = `<div class="tr-modal-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">📄 เลือกหม้อแปลงในหนังสือ</h3>
                    <button type="button" class="tr-modal-x" onclick="TRUI.closeModal('lt-pick-modal')">✕</button></div>
                <div class="tr-modal-body"></div>
                <div class="tr-modal-foot">
                    <button type="button" class="tr-btn tr-btn-primary lt-pick-go" onclick="TRLetters.pickGo()">ออกหนังสือ</button>
                    <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('lt-pick-modal')">ยกเลิก</button>
                </div></div>`;
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            m.addEventListener('change', updatePickCount);
            document.body.appendChild(m);
        }
        const STATUS_TXT = { overdue: '🔴 เกินวาระ', dueSoon: '🟠 ใกล้วาระ', ok: '🟢 ยังไม่ถึงวาระ', unknown: '⚪ ไม่ทราบวาระ', inactive: '⚫ เลิกใช้งาน' };
        const row = (x, checked) => `
            <label class="lt-pick-row">
                <input type="checkbox" value="${esc(x.id)}" ${checked ? 'checked' : ''}>
                <span class="lt-pick-main"><span><strong>${esc(x.peaNo || '—')}</strong> · ${esc(x.kva ? x.kva + ' kVA' : '- kVA')}</span>
                    <small>${esc(STATUS_TXT[x._due && x._due.status] || '')} · ล่าสุด ${esc(monthYear(x.lastMaintenance))}</small>
                    <span class="lt-pick-sub">${esc(x.location && x.location !== x.name ? x.location : (x.name || ''))}${x.ca ? ' · CA ' + esc(x.ca) : ''}</span></span>
            </label>`;
        m.querySelector('.tr-modal-body').innerHTML = `
            <p class="tr-muted">หม้อแปลงที่ติ๊กจะอยู่ในหนังสือฉบับเดียวกัน (ตารางละ 1 แถวต่อ 1 ลูก) — เอาติ๊กออกได้</p>
            <div class="lt-pick-head">${esc(tr.name || tr.location || '')}${tr.ca ? ` — CA ${esc(tr.ca)}` : ''} · ${same.length} ลูก</div>
            ${same.map(x => row(x, true)).join('')}
            ${similar.length ? `<div class="lt-pick-head lt-pick-head2">ชื่อผู้ใช้ไฟเดียวกัน แต่คนละ CA (${similar.length} ลูก) — ติ๊กเพิ่มได้ถ้าต้องการรวมในฉบับเดียว</div>
                ${similar.map(x => row(x, false)).join('')}` : ''}`;
        document.querySelectorAll('.tr-modal.show').forEach(x => x.classList.remove('show'));
        m.classList.add('show');
        updatePickCount();
    }
    function pickedIds() {
        return Array.from(document.querySelectorAll('#lt-pick-modal input[type=checkbox]:checked')).map(el => el.value);
    }
    function updatePickCount() {
        const n = pickedIds().length;
        const b = document.querySelector('#lt-pick-modal .lt-pick-go');
        if (b) { b.textContent = n ? `📄 ออกหนังสือ 1 ฉบับ (${n} ลูก)` : 'เลือกอย่างน้อย 1 ลูก'; b.disabled = !n; }
    }
    async function pickGo() {
        const ids = new Set(pickedIds());
        if (!ids.size || !pickState) return;
        const chosen = pickState.items.filter(x => ids.has(x.id));
        TRUI.closeModal('lt-pick-modal');
        await startNotice(settings => [buildNoticeLetter(chosen, settings, ids)], false);
    }

    // ออกทีละหลายราย: ทุกรายการที่แสดงอยู่ในหน้าทะเบียน (จัดกลุ่มตามผู้ใช้ไฟ)
    async function openNoticeBulk(list) {
        await TRUI.load();
        const items = (list || TRUI.visible()).filter(x => x.active !== false);
        if (!items.length) { alert('ไม่มีหม้อแปลงในรายการ'); return; }
        const groups = new Map();
        items.forEach(x => {
            const k = customerKey(x);
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(x);
        });
        if (groups.size > 60 && !confirm(`จะสร้างหนังสือ ${groups.size} ฉบับ (${items.length} ลูก) ต้องการทำต่อหรือไม่?`)) return;
        await startNotice(settings => Array.from(groups.values()).map(g => buildNoticeLetter(g, settings, new Set(g.map(x => x.id)))), true);
    }

    // =================================================================
    // หนังสือแจ้งค่าใช้จ่าย (หลังบำรุงรักษา จากบันทึกในแอป)
    // =================================================================
    function costLinesFromRecord(rec, kva, settings) {
        const d = (rec && rec.data) || {};
        const out = [];
        [1, 2, 3].forEach(s => {
            try {
                const rows = JSON.parse(d[`cost-section-${s}`] || '[]');
                rows.forEach(r => {
                    const amt = (parseFloat(r.qty) || 0) * (parseFloat(r.price) || 0);
                    if (amt > 0) out.push({ item: r.item || 'ค่าบริการบำรุงรักษาหม้อแปลง', amount: amt });
                });
            } catch (e) { /* ข้อมูลค่าใช้จ่ายเสีย — ข้าม */ }
        });
        if (!out.length) {
            const tier = tierFor(kva, settings.tiers);
            out.push({ item: 'ค่าบริการบำรุงรักษาหม้อแปลง', amount: (tier && Number(tier.price)) || 0 });
        }
        return out;
    }

    async function openCompletion(recordId, transformerId) {
        await TRUI.load();
        let rec = null;
        try {
            const snap = await db.collection('transformer_history').doc(String(recordId)).get();
            if (snap.exists) rec = snap.data();
        } catch (e) { console.error(e); }
        const d = (rec && rec.data) || {};
        const pea = C.normalizePea((rec && rec.peaId) || d['trans-id']) || '';
        const tr = (transformerId && TRUI.find(transformerId)) || (pea && TRUI.find(pea)) || null;
        const settings = await loadSettings();
        const kva = d['size-kva'] || (tr && tr.kva) || '';
        st.type = 'completion'; st.settings = settings; st.bulk = false; st.formHtml = '';
        st.texts = clone(settings.texts);
        st.letters = [{
            recordId: rec ? rec.id : null, transformerId: tr ? tr.id : null,
            to: (tr && tr.name) || (rec && rec.location) || '',
            customer: (tr && tr.name) || (rec && rec.location) || '',
            doneDate: d['sign-date'] || (tr && tr.lastMaintenance) || C.todayISO(),
            pea: pea || (tr && tr.peaNo) || '', kva, count: 1,
            costs: costLinesFromRecord(rec, kva, settings)
        }];
        st.common = commonDefaults(settings, { attachForm: true });
        st.formHtml = rec ? await buildFormHtml(rec) : '';
        renderEditor();
    }

    // แบบฟอร์ม "บันทึกผลการบำรุงรักษาหม้อแปลง" ของแอปเดิม (script.js) สำหรับพิมพ์แนบท้ายหนังสือ
    // โหลดบันทึกลงฟอร์มชั่วคราว สร้าง HTML แล้วล้างฟอร์มคืน
    async function buildFormHtml(rec) {
        if (typeof window.buildRecordPrintHTML !== 'function' || typeof window.loadHistoryRecord !== 'function') return '';
        try {
            await window.loadHistoryRecord(rec.id, { skipNavigate: true });
            return window.buildRecordPrintHTML(rec.signature || '');
        } catch (e) {
            console.error('สร้างแบบฟอร์มบันทึกผลไม่สำเร็จ:', e);
            return '';
        } finally {
            try {
                currentEditingRecordId = null;            // ตัวแปรของ script.js
                if (typeof clearAllForm === 'function') clearAllForm();
                if (typeof window.restoreCostState === 'function') window.restoreCostState({});
            } catch (e) { /* ignore */ }
        }
    }

    function commonDefaults(s, extra) {
        return Object.assign({
            no: '', date: C.todayISO(), office: s.office, prefix: s.prefix, thaiDigits: s.thaiDigits,
            printLogo: !!s.printLogo, printOffice: !!s.printOffice
        }, extra || {});
    }

    // =================================================================
    // สร้าง HTML หนังสือ 1 ฉบับ
    // =================================================================
    function headerHtml(c) {
        return `
            <div class="lt-head">
                ${c.printLogo ? '<img class="lt-logo" src="pea-logo.png" alt="">'
                    : '<div class="lt-logo-space"><span>พื้นที่หัวกระดาษ<br>(ไม่พิมพ์)</span></div>'}
                <div class="lt-office">${c.printOffice ? lines(c.office).map(t).join('<br>') : ''}</div>
            </div>
            <div class="lt-no">ที่ ${t(c.prefix)}${c.no ? t(c.no) : '<span class="lt-blank"></span>'}</div>
            <div class="lt-date">${t(fullDate(c.date))}</div>`;
    }
    function metaHtml(x, to) {
        const att = lines(x.attachments);
        const attHtml = att.length > 1
            ? att.map((a, i) => {
                const [txt, qty] = a.split('|').map(s => s.trim());
                return `<div class="lt-att"><span>${t((i + 1) + '. ' + txt)}</span>${qty ? `<span class="lt-att-qty">${t(qty)}</span>` : ''}</div>`;
            }).join('')
            : att.map(a => `<div class="lt-att"><span>${t(a.split('|')[0].trim())}</span></div>`).join('');
        return `
            <table class="lt-meta">
                <tr><th>เรื่อง</th><td>${t(x.subject)}</td></tr>
                <tr><th>เรียน</th><td>${t(to)}</td></tr>
                ${att.length ? `<tr><th>สิ่งที่ส่งมาด้วย</th><td>${attHtml}</td></tr>` : ''}
            </table>`;
    }
    function signHtml(x) {
        return `
            <div class="lt-sign">
                <div>ขอแสดงความนับถือ</div>
                <div class="lt-sign-space"></div>
                <div>${t(x.signName)}</div>
                ${lines(x.signPos).map(l => `<div>${t(l)}</div>`).join('')}
            </div>
            <div class="lt-footer">${lines(x.footer).map(t).join('<br>')}</div>`;
    }

    // ตารางราคา (key = 'price' ค่าบำรุงรักษา | 'service' Service Package) ราคาในตารางรวม VAT
    function priceTable(rows, key, header, unitHeader, remark) {
        const total = rows.reduce((s, r) => s + (r[key] ? withVat(r[key]) : 0), 0);
        return `
            <table class="lt-table">
                <thead><tr>
                    <th style="width:8%">ลำดับ</th><th>${unitHeader}</th>
                    <th style="width:17%">รหัสหม้อแปลง<br>PEA No.</th>
                    <th style="width:13%">หม้อแปลง<br>ขนาด (KVA)</th>
                    <th style="width:26%">${header}</th>
                </tr></thead>
                <tbody>
                    ${rows.map((r, i) => `<tr>
                        <td class="c">${t(i + 1)}</td><td class="lt-unit-cell" title="${esc(r.unit)}">${t(r.unit)}</td>
                        <td class="c">${t(r.pea || '-')}</td><td class="c">${t(r.kva || '-')}</td>
                        <td class="r">${r[key] ? t(money(withVat(r[key]))) : '<span class="lt-missing">ยังไม่ตั้งราคา</span>'}</td>
                    </tr>`).join('')}
                    <tr class="lt-total"><td colspan="4" class="c">รวมเป็นเงิน (${t(bahtText(total))})</td>
                        <td class="r">${t(money(total))}</td></tr>
                    ${remark ? `<tr class="lt-remark-row"><td colspan="5"><b>หมายเหตุ</b>.. <u>${t(remark)}</u></td></tr>` : ''}
                </tbody>
            </table>`;
    }

    function noticeHtml(L, c) {
        const x = textSet();
        const rows = L.rows.filter(r => r.checked);
        let tables = '';
        if (c.style === 'notice') {
            tables = `
                <table class="lt-table">
                    <thead><tr>
                        <th style="width:9%">ลำดับ</th><th>หน่วยงาน</th>
                        <th style="width:17%">รหัสหม้อแปลง<br>PEA No.</th>
                        <th style="width:14%">ขนาดหม้อแปลง<br>KVA</th>
                        <th style="width:17%">บำรุงรักษา<br>หม้อแปลงล่าสุด</th>
                    </tr></thead>
                    <tbody>${rows.map((r, i) => `<tr>
                        <td class="c">${t(i + 1)}</td><td class="lt-unit-cell" title="${esc(r.unit)}">${t(r.unit)}</td>
                        <td class="c">${t(r.pea || '-')}</td><td class="c">${t(r.kva || '-')}</td>
                        <td class="c">${t(monthYear(r.last))}</td></tr>`).join('')}
                    </tbody>
                </table>`;
        } else if (c.style === 'price') {
            tables = priceTable(rows, 'price', 'ค่าบำรุงรักษา<br>(รวมภาษีมูลค่าเพิ่ม)', 'หน่วยงาน', x.priceRemark);
        } else {
            const parts = [];
            if (c.tableMaint) parts.push(['การบริการบำรุงรักษาหม้อแปลงไฟฟ้า',
                priceTable(rows, 'price', 'ค่าบำรุงรักษา<br>หม้อแปลงไฟฟ้า<br>(รวมภาษีมูลค่าเพิ่ม)', 'สถานที่', x.priceRemark)]);
            if (c.tablePackage) parts.push(['การบำรุงรักษาระบบไฟฟ้าแบบครบวงจร Service Package',
                priceTable(rows, 'service', 'ค่าบำรุงรักษาหม้อแปลง<br>แบบครบวงจร<br>Service Package<br>(รวมภาษีมูลค่าเพิ่ม)', 'สถานที่', x.priceRemark)]);
            tables = parts.map(([h, tb], i) => `<div class="lt-sec">${t(parts.length > 1 ? (i + 1) + '. ' + h : h)}</div>${tb}`).join('');
        }
        return `
            <div class="lt-sheet">
                ${headerHtml(c)}
                ${metaHtml(x, L.to)}
                <p class="lt-p">${t(fill(x.intro, L))}</p>
                ${tables}
                ${paras(fill(x.body, L)).map(p => `<p class="lt-p">${t(p)}</p>`).join('')}
                <p class="lt-p">${t(x.closing)}</p>
                ${signHtml(x)}
            </div>`;
    }

    function completionHtml(L, c) {
        const x = textSet();
        const sub = L.costs.reduce((s, k) => s + (Number(k.amount) || 0), 0);
        const vat = Math.round(sub * VAT * 100) / 100;
        const total = sub + vat;
        return `
            <div class="lt-sheet">
                ${headerHtml(c)}
                ${metaHtml(x, L.to)}
                <p class="lt-p">${t(`ด้วยการไฟฟ้าส่วนภูมิภาคสาขาเบตง ขอแจ้งค่าใช้จ่ายในการตรวจสอบและบำรุงรักษาหม้อแปลงของ ${L.customer} เมื่อวันที่ ${fullDate(L.doneDate)} PEA ${L.pea} ขนาด ${L.kva} เควีเอ จำนวน ${L.count} เครื่อง โดยมีค่าใช้จ่ายดังนี้`)}</p>
                <table class="lt-costs">
                    ${L.costs.map((k, i) => `<tr><td>${t((i + 1) + '. ' + k.item)}</td><td class="r">${t(money(k.amount))} บาท</td></tr>`).join('')}
                    <tr><td>${t((L.costs.length + 1) + '. ภาษีมูลค่าเพิ่ม 7 %')}</td><td class="r">${t(money(vat))} บาท</td></tr>
                    <tr><td class="lt-indent">เป็นเงินทั้งสิ้น</td><td class="r">${t(money(total))} บาท</td></tr>
                </table>
                <p class="lt-sum">รวมเป็นเงินทั้งสิ้น ${t(money(total))} บาท ( ${t(bahtText(total))} )</p>
                <p class="lt-p">${t(x.closing)}</p>
                ${signHtml(x)}
            </div>`;
    }

    // =================================================================
    // หน้าแก้ไข + ตัวอย่าง
    // =================================================================
    function getVal(key) { return TEXT_KEYS.includes(key) ? textSet()[key] : st.common[key]; }
    function field(label, key, type, extra) {
        const v = getVal(key);
        if (type === 'textarea') {
            return `<label class="lt-f ${extra || ''}">${label}<textarea data-k="${key}" rows="${(String(v || '').match(/\n/g) || []).length + 2}">${esc(v)}</textarea></label>`;
        }
        if (type === 'checkbox') {
            return `<label class="lt-f lt-f-check ${extra || ''}"><input type="checkbox" data-k="${key}" ${v ? 'checked' : ''}> ${label}</label>`;
        }
        return `<label class="lt-f ${extra || ''}">${label}<input type="${type || 'text'}" data-k="${key}" value="${esc(v)}"></label>`;
    }

    const showsPrice = c => c.style === 'price' || (c.style === 'package' && c.tableMaint);
    const showsService = c => c.style === 'package' && c.tablePackage;

    function styleChooser() {
        return `<div class="lt-f span-2">รูปแบบหนังสือ
            <div class="lt-styles">${Object.keys(STYLES).map(k => `
                <label class="lt-style ${st.common.style === k ? 'on' : ''}">
                    <input type="radio" name="lt-style" value="${k}" ${st.common.style === k ? 'checked' : ''}>
                    <strong>${STYLES[k].label}</strong><span>${STYLES[k].desc}</span>
                </label>`).join('')}
            </div>
            ${st.common.style === 'package' ? `<div class="lt-sub-opts">
                ${field('ตาราง: ค่าบำรุงรักษาหม้อแปลง (TR1–TR3)', 'tableMaint', 'checkbox')}
                ${field('ตาราง: Service Package (แบบครบวงจร)', 'tablePackage', 'checkbox')}
            </div>` : ''}
            ${st.common.style !== 'notice' ? `<button type="button" class="tr-btn tr-btn-sm lt-price-link" onclick="TRLetters.openPrices()">⚙️ ตั้งค่าราคาแพ็กเกจ</button>` : ''}
        </div>`;
    }

    function rowsEditor(L) {
        const c = st.common;
        return `<div class="lt-f span-2">หม้อแปลงในหนังสือ (เลือกได้)
            <div class="lt-rows">${L.rows.map((r, i) => `
                <div class="lt-row">
                    <label><input type="checkbox" data-row="${i}" data-rk="checked" ${r.checked ? 'checked' : ''}>
                        <strong>${esc(r.pea || '—')}</strong> ${esc(r.kva || '-')} kVA ${r.tier ? '· ' + esc(r.tier) : ''} · ล่าสุด ${esc(monthYear(r.last))}</label>
                    <input type="text" class="lt-unit" data-row="${i}" data-rk="unit" value="${esc(r.unit)}" placeholder="หน่วยงาน/สถานที่">
                    ${showsPrice(c) || showsService(c) ? `<div class="lt-row-prices">
                        ${showsPrice(c) ? `<label>ค่าบำรุงรักษา (ก่อน VAT)<input type="number" inputmode="decimal" data-row="${i}" data-rk="price" value="${esc(r.price)}"></label>` : ''}
                        ${showsService(c) ? `<label>Service Package (ก่อน VAT)<input type="number" inputmode="decimal" data-row="${i}" data-rk="service" value="${esc(r.service)}"></label>` : ''}
                    </div>` : ''}
                </div>`).join('')}
            </div>
        </div>`;
    }

    function renderEditor() {
        const page = $('letter-page');
        const isNotice = st.type === 'notice';
        const c = st.common;
        page.querySelector('.lt-title').textContent = isNotice
            ? (st.bulk ? `หนังสือแจ้งวาระ (${st.letters.length} ฉบับ)` : 'หนังสือแจ้งวาระ / เสนอราคา')
            : 'หนังสือแจ้งค่าใช้จ่ายการบำรุงรักษา';
        const L = st.letters[0];
        let specific = '';
        if (isNotice && !st.bulk) {
            specific = `
                <label class="lt-f span-2">เรียน<input type="text" data-l="to" value="${esc(L.to)}"></label>
                ${c.style === 'package' ? `<label class="lt-f span-2">ชื่อผู้ใช้ไฟในเนื้อความ ({ผู้ใช้ไฟ})<input type="text" data-l="customer" value="${esc(L.customer)}"></label>` : ''}
                ${rowsEditor(L)}`;
        } else if (isNotice) {
            specific = `<div class="lt-f span-2 tr-muted">ออกหนังสือ ${st.letters.length} ฉบับ ฉบับละ 1 ผู้ใช้ไฟ · เรียนถึงชื่อผู้ใช้ไฟในทะเบียน
                ${c.style !== 'notice' ? ' · ราคาตามขนาดหม้อแปลงจาก "ตั้งค่าราคาแพ็กเกจ"' : ''}</div>`;
        } else {
            specific = `
                <label class="lt-f span-2">เรียน<input type="text" data-l="to" value="${esc(L.to)}"></label>
                <label class="lt-f span-2">ชื่อเจ้าของหม้อแปลง (ในเนื้อความ)<input type="text" data-l="customer" value="${esc(L.customer)}"></label>
                <label class="lt-f">วันที่บำรุงรักษา<input type="date" data-l="doneDate" value="${esc(L.doneDate)}"></label>
                <label class="lt-f">PEA<input type="text" data-l="pea" value="${esc(L.pea)}"></label>
                <label class="lt-f">ขนาด (kVA)<input type="text" data-l="kva" value="${esc(L.kva)}"></label>
                <label class="lt-f">จำนวน (เครื่อง)<input type="number" data-l="count" value="${esc(L.count)}"></label>
                <div class="lt-f span-2">ค่าใช้จ่าย (ก่อนภาษีมูลค่าเพิ่ม — ระบบคิด VAT 7% ให้)
                    <div class="lt-rows">${L.costs.map((k, i) => `
                        <div class="lt-row lt-cost-row">
                            <input type="text" data-cost="${i}" data-ck="item" value="${esc(k.item)}">
                            <input type="number" inputmode="decimal" data-cost="${i}" data-ck="amount" value="${esc(k.amount)}">
                            <button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.removeCost(${i})">ลบ</button>
                        </div>`).join('')}
                        <button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.addCost()">＋ เพิ่มรายการ</button>
                    </div>
                </div>
                ${st.formHtml
                    ? field('พิมพ์ "บันทึกผลการบำรุงรักษาหม้อแปลง" (แบบฟอร์มเดิม พร้อมรายละเอียดค่าใช้จ่าย) แนบท้ายหนังสือ', 'attachForm', 'checkbox', 'span-2')
                    : '<div class="lt-f span-2 tr-muted">ไม่พบบันทึกการบำรุงรักษาในแอป — พิมพ์ได้เฉพาะหนังสือ</div>'}`;
        }
        const wasOpen = sel => { const el = page.querySelector(sel); return el ? el.open : false; };
        const openText = wasOpen('.lt-text-panel'), openHead = wasOpen('.lt-head-panel');
        page.querySelector('.lt-editor').innerHTML = `
            <details class="lt-panel" open>
                <summary>✏️ ข้อมูลในหนังสือ</summary>
                <div class="lt-grid">
                    ${isNotice ? styleChooser() : ''}
                    ${field('เลขที่หนังสือ (เว้นว่างไว้เขียนมือได้)', 'no')}
                    ${field('ลงวันที่', 'date', 'date')}
                    ${specific}
                </div>
            </details>
            <details class="lt-panel lt-text-panel" ${openText ? 'open' : ''}>
                <summary>📝 ข้อความในหนังสือ</summary>
                <div class="lt-grid">
                    ${field('เรื่อง', 'subject', 'text', 'span-2')}
                    ${field('สิ่งที่ส่งมาด้วย (บรรทัดละ 1 รายการ · ใส่ | แล้วตามด้วยจำนวน)', 'attachments', 'textarea', 'span-2')}
                    ${isNotice ? field('ย่อหน้าแรก (ก่อนตาราง) — {ผู้ใช้ไฟ} = ชื่อผู้ใช้ไฟ', 'intro', 'textarea', 'span-2') : ''}
                    ${isNotice ? field('ย่อหน้าหลังตาราง (เว้น 1 บรรทัดระหว่างย่อหน้า)', 'body', 'textarea', 'span-2') : ''}
                    ${isNotice && c.style !== 'notice' ? field('หมายเหตุใต้ตาราง', 'priceRemark', 'text', 'span-2') : ''}
                    ${field('ย่อหน้าปิดท้าย', 'closing', 'textarea', 'span-2')}
                    ${field('ชื่อผู้ลงนาม', 'signName', 'text', 'span-2')}
                    ${field('ตำแหน่งผู้ลงนาม', 'signPos', 'textarea', 'span-2')}
                    ${field('ส่วนงานท้ายหนังสือ', 'footer', 'textarea', 'span-2')}
                    <div class="lt-f span-2 tr-muted">ข้อความที่แก้จะถูกจำไว้เมื่อกดพิมพ์ (ใช้ร่วมกันทุกเครื่อง แยกตามรูปแบบหนังสือ)
                        <button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.resetTexts()">คืนค่าข้อความตั้งต้น</button></div>
                </div>
            </details>
            <details class="lt-panel lt-head-panel" ${openHead ? 'open' : ''}>
                <summary>🏢 หัวกระดาษ / เลขที่หนังสือ</summary>
                <div class="lt-grid">
                    ${field('พิมพ์โลโก้ (ปิดไว้ถ้าใช้กระดาษหัวจดหมาย)', 'printLogo', 'checkbox')}
                    ${field('พิมพ์ที่อยู่สำนักงาน', 'printOffice', 'checkbox')}
                    ${field('ที่อยู่หัวหนังสือ', 'office', 'textarea', 'span-2')}
                    ${field('เลขที่หนังสือ (ส่วนหน้า)', 'prefix', 'text', 'span-2')}
                    ${field('ใช้ตัวเลขไทย', 'thaiDigits', 'checkbox', 'span-2')}
                </div>
            </details>`;
        bindEditor();
        TRUI.showPage('letter-page');
        renderPreview();
    }

    function bindEditor() {
        const ed = $('letter-page').querySelector('.lt-editor');
        ed.querySelectorAll('input[name="lt-style"]').forEach(el => el.addEventListener('change', () => {
            st.common.style = el.value;
            localStorage.setItem('tr_letter_style', el.value);
            renderEditor();
        }));
        ed.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
            const k = el.dataset.k;
            const v = el.type === 'checkbox' ? el.checked : el.value;
            if (TEXT_KEYS.includes(k)) textSet()[k] = v; else st.common[k] = v;
            if (k === 'tableMaint' || k === 'tablePackage') { renderEditor(); return; }
            renderPreview();
        }));
        ed.querySelectorAll('[data-l]').forEach(el => el.addEventListener('input', () => {
            st.letters[0][el.dataset.l] = el.value; renderPreview();
        }));
        ed.querySelectorAll('[data-row]').forEach(el => el.addEventListener('input', () => {
            const r = st.letters[0].rows[Number(el.dataset.row)];
            const k = el.dataset.rk;
            if (el.type === 'checkbox') r[k] = el.checked;
            else if (k === 'price' || k === 'service') { r[k] = el.value === '' ? '' : Number(el.value); r[k === 'price' ? 'pm' : 'sm'] = true; }
            else r[k] = el.value;
            renderPreview();
        }));
        ed.querySelectorAll('[data-cost]').forEach(el => el.addEventListener('input', () => {
            const k = st.letters[0].costs[Number(el.dataset.cost)];
            k[el.dataset.ck] = el.dataset.ck === 'amount' ? Number(el.value) || 0 : el.value;
            renderPreview();
        }));
    }

    function renderPreview() {
        useThaiDigits = !!st.common.thaiDigits;
        const html = st.letters.map(L => st.type === 'notice' ? noticeHtml(L, st.common) : completionHtml(L, st.common)).join('');
        const box = $('letter-page').querySelector('.lt-preview');
        const att = st.type === 'completion' && st.formHtml && st.common.attachForm
            ? '<div class="lt-attach-note">📎 ตอนพิมพ์จะมี "บันทึกผลการบำรุงรักษาหม้อแปลง" (แบบฟอร์มเดิม) ต่อท้ายหนังสือ</div>' : '';
        box.innerHTML = html + att;
        fitPreview();
        fitUnitCells(box);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitUnitCells(box));
    }

    // ตาราง: หม้อแปลง 1 ลูก = 1 บรรทัด — ชื่อที่ยาวเกินช่องจะย่อตัวอักษรทีละขั้น (เกินอีกจึงตัดด้วย …)
    function fitUnitCells(box) {
        box.querySelectorAll('.lt-unit-cell').forEach(td => {
            td.classList.remove('lt-fit-1', 'lt-fit-2', 'lt-fit-3');
            for (let k = 1; k <= 3 && td.scrollWidth > td.clientWidth + 1; k++) {
                if (k > 1) td.classList.remove('lt-fit-' + (k - 1));
                td.classList.add('lt-fit-' + k);
            }
        });
    }

    // ย่อหน้ากระดาษ A4 ให้พอดีจอ (เฉพาะบนจอ ไม่กระทบตอนพิมพ์)
    function fitPreview() {
        const box = $('letter-page').querySelector('.lt-preview');
        const avail = box.clientWidth;
        const scale = Math.min(1, (avail - 4) / 794);
        box.style.setProperty('--lt-scale', scale.toFixed(3));
    }

    function addCost() { st.letters[0].costs.push({ item: '', amount: 0 }); renderEditor(); }
    function removeCost(i) { st.letters[0].costs.splice(i, 1); renderEditor(); }
    function resetTexts() {
        if (!confirm('คืนข้อความของหนังสือแบบนี้เป็นค่าตั้งต้น?')) return;
        const k = st.type === 'completion' ? 'completion' : st.common.style;
        st.texts[k] = clone(DEFAULTS.texts[k]);
        renderEditor();
    }

    // =================================================================
    // ⚙️ ตั้งค่าราคาแพ็กเกจ (ใช้ร่วมกันทั้งสำนักงาน)
    // =================================================================
    async function openPrices() {
        const s = st.settings || await loadSettings();
        st.settings = s;
        let m = $('lt-price-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'lt-price-modal';
            m.className = 'tr-modal';
            m.innerHTML = `<div class="tr-modal-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">⚙️ ตั้งค่าราคาแพ็กเกจ</h3>
                    <button type="button" class="tr-modal-x" onclick="TRUI.closeModal('lt-price-modal')">✕</button></div>
                <div class="tr-modal-body"></div>
                <div class="tr-modal-foot">
                    <button type="button" class="tr-btn tr-btn-primary" onclick="TRLetters.savePrices()">💾 บันทึกราคา</button>
                    <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('lt-price-modal')">ปิด</button>
                </div></div>`;
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            document.body.appendChild(m);
        }
        const v = x => x === null || x === undefined ? '' : x;
        m.querySelector('.tr-modal-body').innerHTML = `
            <p class="tr-muted">ราคา <b>ก่อนภาษีมูลค่าเพิ่ม</b> — ในหนังสือระบบบวก VAT 7% ให้เอง · ระบบเลือกแพ็กเกจจากขนาดหม้อแปลง (kVA) ให้อัตโนมัติ
                · ช่องว่าง = ไม่มีราคา · ใช้ร่วมกันทุกเครื่อง</p>
            <div class="lt-tiers">${s.tiers.map((x, i) => `
                <div class="lt-tier" data-i="${i}">
                    <div class="lt-tier-head"><input class="lt-tier-code" data-tk="code" value="${esc(x.code)}" aria-label="ชื่อแพ็กเกจ">
                        <input class="lt-tier-label" data-tk="label" value="${esc(x.label)}" aria-label="คำอธิบาย"></div>
                    <div class="lt-tier-grid">
                        <label>ขนาดสูงสุด (kVA)<input type="number" data-tk="maxKva" value="${esc(v(x.maxKva))}" placeholder="ไม่จำกัด"></label>
                        <label>ค่าบำรุงรักษา (บาท)<input type="number" inputmode="decimal" data-tk="price" value="${esc(v(x.price))}"></label>
                        <label>Service Package (บาท)<input type="number" inputmode="decimal" data-tk="service" value="${esc(v(x.service))}"></label>
                    </div>
                </div>`).join('')}
            </div>`;
        document.querySelectorAll('.tr-modal.show').forEach(x => x.classList.remove('show'));
        m.classList.add('show');
    }

    async function savePrices() {
        const s = st.settings || await loadSettings();
        const num = x => x === '' ? null : Number(x);
        const tiers = Array.from(document.querySelectorAll('#lt-price-modal .lt-tier')).map(el => {
            const g = k => el.querySelector(`[data-tk="${k}"]`).value.trim();
            return { code: g('code'), label: g('label'), maxKva: num(g('maxKva')), price: num(g('price')), service: num(g('service')) };
        });
        // เรียงตามขนาด (ไม่จำกัด ไว้ท้ายสุด)
        tiers.sort((a, b) => (a.maxKva === null ? Infinity : a.maxKva) - (b.maxKva === null ? Infinity : b.maxKva));
        s.tiers = tiers;
        st.settings = s;
        await saveSettings(s);
        TRUI.closeModal('lt-price-modal');
        // อัปเดตราคาในหนังสือที่เปิดอยู่ (ยกเว้นช่องที่แก้มือ)
        if (st.type === 'notice' && $('letter-page').style.display === 'block') {
            st.letters.forEach(L => L.rows.forEach(r => rowPrices(r, tiers)));
            renderEditor();
        }
        if (window.TRUI && TRUI.toast) TRUI.toast('บันทึกราคาแพ็กเกจแล้ว');
    }

    // ---------- พิมพ์ + บันทึกว่าออกหนังสือแล้ว ----------
    function rememberSettings() {
        const s = st.settings, c = st.common;
        s.office = c.office; s.prefix = c.prefix; s.thaiDigits = !!c.thaiDigits;
        s.printLogo = !!c.printLogo; s.printOffice = !!c.printOffice;
        s.texts = clone(st.texts);
        saveSettings(s);
    }

    async function logIssued() {
        const today = C.todayISO();
        const no = st.common.no ? st.common.prefix + st.common.no : '';
        try {
            if (st.type === 'notice') {
                for (const L of st.letters) {
                    for (const r of L.rows.filter(x => x.checked)) {
                        const tr = TRUI.find(r.id);
                        // แจ้งวาระแล้ว → สถานะการติดต่อเป็น "รอการตอบรับ" (เปลี่ยนต่อเองในหน้ารายละเอียด)
                        if (tr) await TRUI.save(Object.assign({}, tr, {
                            noticeSentAt: today, noticeNo: no, noticeStyle: st.common.style,
                            customerStatus: 'รอการตอบรับ'
                        }));
                    }
                }
            } else {
                const L = st.letters[0];
                if (L.recordId) {
                    await db.collection('transformer_history').doc(String(L.recordId))
                        .set({ completionLetterAt: today, completionLetterNo: no }, { merge: true });
                }
                const tr = L.transformerId && TRUI.find(L.transformerId);
                if (tr) await TRUI.save(Object.assign({}, tr, { completionLetterAt: today }));
            }
        } catch (e) {
            console.error('บันทึกประวัติการออกหนังสือไม่สำเร็จ:', e);
        }
    }

    function printLetters() {
        if (st.type === 'notice' && !st.letters.some(L => L.rows.some(r => r.checked))) {
            alert('ยังไม่ได้เลือกหม้อแปลงในหนังสือ'); return;
        }
        rememberSettings();
        // หนังสือแจ้งค่าใช้จ่าย: ใส่แบบฟอร์มบันทึกผลลง #print-container (แสดงเฉพาะตอนพิมพ์ ต่อจากหนังสือ)
        const pc = $('print-container');
        if (pc) {
            const attach = st.type === 'completion' && st.common.attachForm && st.formHtml;
            pc.innerHTML = attach ? st.formHtml : '';
            pc.classList.toggle('lt-after', !!attach);      // ขึ้นหน้าใหม่ก่อนแบบฟอร์มแนบท้าย
            const clear = () => { pc.innerHTML = ''; pc.classList.remove('lt-after'); window.removeEventListener('afterprint', clear); };
            window.addEventListener('afterprint', clear);
        }
        // เรียก window.print() ทันทีในจังหวะกดปุ่ม (iOS จะหน่วงหน้าต่างพิมพ์ถ้ามี await คั่น)
        try { window.print(); } catch (e) { alert('เปิดหน้าต่างพิมพ์ไม่สำเร็จ'); }
        logIssued();
    }

    function close() {
        if (window.TRUI) TRUI.back();
    }

    window.addEventListener('resize', () => {
        const p = $('letter-page');
        if (p && p.style.display === 'block') fitPreview();
    });

    window.TRLetters = {
        openNotice, openNoticeBulk, openCompletion, printLetters, addCost, removeCost, resetTexts, close,
        openPrices, savePrices, pickGo, bahtText, tierFor, _td: td
    };
})();
