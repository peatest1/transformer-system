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
    // ย่อหน้าในหนังสือ: กันคำที่ต้องอยู่ด้วยกันไม่ให้ถูกตัดคนละบรรทัด (จักขอบคุณยิ่ง / ๖๓๐ เควีเอ / PEA / วันที่ / จำนวนเงิน)
    // และขึ้นบรรทัดใหม่ตรงที่กด Enter ไว้ในช่องข้อความ
    const NB_MONTHS = '(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)';
    const NB = [
        /จัก\s*ขอบคุณ(?:อย่าง)?ยิ่ง/g,
        /(?:[0-9๐-๙][0-9๐-๙.,]*\s*)?(?:เควีเอ|kVA|KVA)/g,
        /PEA\s+[A-Za-z0-9๐-๙-]+/g,
        new RegExp('[0-9๐-๙]{1,2}\\s+' + NB_MONTHS + '\\s+[0-9๐-๙]{4}', 'g'),
        /จำนวน\s+[0-9๐-๙]+\s*(?:เครื่อง|ชุด|ลูก|ฉบับ)/g,
        /[0-9๐-๙][0-9๐-๙.,]*\s*บาท(?:ถ้วน)?/g
    ];
    function keepTogether(html) {
        // ทำทีละกฎ โดยไม่ไปแตะข้อความที่อยู่ใน span ที่ครอบไว้แล้ว
        NB.forEach(re => {
            html = html.split(/(<span class="lt-nb">[^<]*<\/span>)/).map(part =>
                part.startsWith('<span') ? part : part.replace(re, m => `<span class="lt-nb">${m}</span>`)).join('');
        });
        return html;
    }
    const tp = s => keepTogether(t(String(s === null || s === undefined ? '' : s).trim())).replace(/\n/g, '<br>');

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
                <div class="tr-modal-head"><h3 class="tr-modal-title">เลือกหม้อแปลงในหนังสือ</h3>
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
                const row = (x, checked) => `
            <label class="lt-pick-row">
                <input type="checkbox" value="${esc(x.id)}" ${checked ? 'checked' : ''}>
                <span class="lt-pick-main"><span><strong>${esc(x.peaNo || '—')}</strong> · ${esc(x.kva ? x.kva + ' kVA' : '- kVA')}</span>
                    <small><span class="tr-badge ${STATUS_CLS[stOf(x)]}">${STATUS_LABEL[stOf(x)]}</span> ล่าสุด ${esc(monthYear(x.lastMaintenance))}</small>
                    <span class="lt-pick-sub">${esc(x.location && x.location !== x.name ? x.location : (x.name || ''))}${x.ca ? ' · CA ' + esc(x.ca) : ''}</span></span>
            </label>`;
        m.querySelector('.tr-modal-body').innerHTML = `
            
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
        if (b) { b.textContent = n ? `ออกหนังสือ 1 ฉบับ (${n} ลูก)` : 'เลือกอย่างน้อย 1 ลูก'; b.disabled = !n; }
    }
    async function pickGo() {
        const ids = new Set(pickedIds());
        if (!ids.size || !pickState) return;
        const chosen = pickState.items.filter(x => ids.has(x.id));
        TRUI.closeModal('lt-pick-modal');
        await startNotice(settings => [buildNoticeLetter(chosen, settings, ids)], false);
    }

    // ปุ่ม "ออกหนังสือแจ้งวาระ" หน้าทะเบียน: เลือกผู้ใช้ไฟ (ตาม CA) ก่อน — ไม่ออกรวมทั้งหมดทีเดียว
    // ฉบับละ 1 ผู้ใช้ไฟ/CA · รายการมาจากที่กรองอยู่ในหน้าทะเบียน
    let custState = null;
    const STATUS_RANK = { overdue: 0, dueSoon: 1, unknown: 2, ok: 3, inactive: 4 };
    const STATUS_LABEL = { overdue: 'เกินวาระ', dueSoon: 'ใกล้วาระ', ok: 'ยังไม่ถึงวาระ', unknown: 'ไม่ทราบวาระ', inactive: 'เลิกใช้งาน' };
    const STATUS_CLS = { overdue: 'tr-st-overdue', dueSoon: 'tr-st-soon', ok: 'tr-st-ok', unknown: 'tr-st-unknown', inactive: 'tr-st-inactive' };
    const stOf = x => (x._due && x._due.status) || 'unknown';

    async function openNoticeBulk(list) {
        await TRUI.load();
        const items = (list || TRUI.visible()).filter(x => x.active !== false);
        if (!items.length) { alert('ไม่มีหม้อแปลงในรายการ'); return; }
        const map = new Map();
        items.forEach(x => {
            const k = customerKey(x);
            if (!map.has(k)) map.set(k, []);
            map.get(k).push(x);
        });
        const groups = Array.from(map.entries()).map(([key, trs]) => {
            trs.sort((a, b) => String(a.peaNo || '').localeCompare(String(b.peaNo || '')));
            const worst = trs.map(stOf).sort((a, b) => STATUS_RANK[a] - STATUS_RANK[b])[0];
            const f = trs[0];
            const name = f.name || f.location || f.peaNo || '';
            const text = (trs.map(x => [x.name, x.location, x.ca, x.peaNo].join(' ')).join(' ')).toLowerCase();
            return { key, trs, worst, name, ca: f.ca || '', text, contact: TRUI.contactOf(f) };
        }).sort((a, b) => STATUS_RANK[a.worst] - STATUS_RANK[b.worst] || a.name.localeCompare(b.name, 'th'));
        custState = { groups, picked: new Set(), query: '' };

        let m = $('lt-cust-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'lt-cust-modal';
            m.className = 'tr-modal';
            m.innerHTML = `<div class="tr-modal-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">เลือกผู้ใช้ไฟที่จะออกหนังสือแจ้งวาระ</h3>
                    <button type="button" class="tr-modal-x" onclick="TRUI.closeModal('lt-cust-modal')">✕</button></div>
                <div class="tr-modal-body">
                    <p class="tr-muted lt-cust-note"></p>
                    <input type="search" class="lt-cust-search" placeholder="ค้นหาชื่อผู้ใช้ไฟ, CA, PEA...">
                    <div class="lt-cust-list"></div>
                </div>
                <div class="tr-modal-foot">
                    <label class="lt-cust-merge"><input type="checkbox" checked> รวมเจ้าของเดียวกัน (คนละ CA) เป็นฉบับเดียว</label>
                    <button type="button" class="tr-btn tr-btn-primary lt-cust-go" onclick="TRLetters.custGo()">ออกหนังสือ</button>
                    <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('lt-cust-modal')">ยกเลิก</button>
                </div></div>`;
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            m.querySelector('.lt-cust-search').addEventListener('input', e => { custState.query = e.target.value.trim().toLowerCase(); renderCustList(); });
            m.querySelector('.lt-cust-merge input').addEventListener('change', updateCustCount);
            m.querySelector('.lt-cust-list').addEventListener('change', e => {
                const el = e.target;
                if (!el || el.type !== 'checkbox') return;
                if (el.checked) custState.picked.add(el.value); else custState.picked.delete(el.value);
                updateCustCount();
            });
            document.body.appendChild(m);
        }
        m.querySelector('.lt-cust-search').value = '';
        m.querySelector('.lt-cust-note').textContent =
            `${groups.length.toLocaleString()} ราย · ${items.length.toLocaleString()} ลูก`;
        renderCustList();
        document.querySelectorAll('.tr-modal.show').forEach(x => x.classList.remove('show'));
        m.classList.add('show');
        updateCustCount();
    }
    function renderCustList() {
        const box = document.querySelector('#lt-cust-modal .lt-cust-list');
        const q = custState.query;
        const shown = custState.groups.filter(g => !q || g.text.includes(q));
        const LIMIT = 150;
        box.innerHTML = shown.slice(0, LIMIT).map(g => `
            <label class="lt-pick-row">
                <input type="checkbox" value="${esc(g.key)}" ${custState.picked.has(g.key) ? 'checked' : ''}>
                <span class="lt-pick-main"><span><strong>${esc(g.name)}</strong></span>
                    <small><span class="tr-badge ${STATUS_CLS[g.worst]}">${STATUS_LABEL[g.worst]}</span>
                        ${g.trs.length} ลูก · PEA ${esc(g.trs.map(x => x.peaNo || '—').join(', '))}${g.contact ? ' · ' + esc(g.contact.v) : ''}</small>
                    ${g.ca ? `<span class="lt-pick-sub">CA ${esc(g.ca)}</span>` : ''}</span>
            </label>`).join('') +
            (shown.length > LIMIT ? `<p class="tr-muted">แสดง ${LIMIT} จาก ${shown.length} ราย — พิมพ์ค้นหาเพื่อหาเพิ่ม</p>` : '') +
            (shown.length ? '' : '<p class="tr-empty-sm">ไม่พบผู้ใช้ไฟที่ค้นหา</p>');
    }
    // รายที่เลือก → หนังสือแต่ละฉบับ: ติ๊ก "รวมเจ้าของเดียวกัน" แล้ว CA ต่างกันแต่ชื่อผู้ใช้ไฟเดียวกันจะอยู่ฉบับเดียว
    function custLetters() {
        if (!custState) return [];
        const chosen = custState.groups.filter(g => custState.picked.has(g.key));
        const mergeEl = document.querySelector('#lt-cust-modal .lt-cust-merge input');
        if (!(mergeEl && mergeEl.checked)) return chosen.map(g => g.trs);
        const map = new Map();
        chosen.forEach(g => {
            const nk = nameKey(g.trs[0]);
            const k = nk.length >= 4 ? 'N:' + nk : g.key;
            if (!map.has(k)) map.set(k, []);
            map.get(k).push(...g.trs);
        });
        return Array.from(map.values());
    }
    function updateCustCount() {
        const n = custState ? custState.picked.size : 0;
        const letters = custLetters().length;
        const b = document.querySelector('#lt-cust-modal .lt-cust-go');
        if (b) {
            b.textContent = !n ? 'เลือกผู้ใช้ไฟอย่างน้อย 1 ราย'
                : `ออกหนังสือ ${letters} ฉบับ` + (letters < n ? ` (รวม ${n} CA)` : '');
            b.disabled = !n;
        }
    }
    async function custGo() {
        if (!custState || !custState.picked.size) return;
        const groups = custLetters();
        TRUI.closeModal('lt-cust-modal');
        await startNotice(settings => groups.map(trs => buildNoticeLetter(trs, settings, new Set(trs.map(x => x.id)))), groups.length > 1);
    }

    // =================================================================
    // หนังสือแจ้งค่าใช้จ่าย (หลังบำรุงรักษา จากบันทึกในแอป)
    // ผู้ใช้ไฟรายเดียวมีหม้อแปลงหลายลูก → รวมบันทึกของลูกอื่น (CA/ชื่อเดียวกัน ทำช่วงใกล้กัน) ในฉบับเดียว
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

    const recDate = rec => {
        const d = (rec && rec.data) || {};
        if (d['sign-date']) return d['sign-date'];
        if (rec && rec.isoTimestamp) return String(rec.isoTimestamp).slice(0, 10);
        if (rec && rec.timestamp) return new Date(rec.timestamp).toISOString().slice(0, 10);
        return '';
    };
    const dayDiff = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);

    // "6 และ 8 มกราคม 2569" / "28 ธันวาคม 2568 และ 6 มกราคม 2569"
    function joinTh(arr) {
        arr = arr.filter(Boolean);
        return arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' และ ' + arr[arr.length - 1];
    }
    function datesText(isos) {
        const ds = Array.from(new Set(isos.filter(Boolean))).sort();
        if (!ds.length) return '';
        const byMonth = new Map();
        ds.forEach(iso => {
            const k = iso.slice(0, 7);
            if (!byMonth.has(k)) byMonth.set(k, []);
            byMonth.get(k).push(iso);
        });
        return joinTh(Array.from(byMonth.values()).map(list => {
            const f = fullDate(list[0]);
            const tail = f.replace(/^\d+\s*/, '');
            return joinTh(list.map(iso => String(Number(iso.slice(8, 10))))) + ' ' + tail;
        }));
    }
    const uniq = a => Array.from(new Set(a.map(x => String(x || '').trim()).filter(Boolean)));

    let compState = null;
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
        const main = { rec, tr, pea: pea || (tr && tr.peaNo) || '', date: recDate(rec) || (tr && tr.lastMaintenance) || C.todayISO() };

        // หม้อแปลงลูกอื่นของผู้ใช้ไฟรายเดียวกัน ที่มีบันทึกบำรุงรักษาช่วงใกล้กัน (±60 วัน)
        const others = [];
        if (tr) {
            const key = customerKey(tr), nk = nameKey(tr);
            const sibs = TRUI.data().filter(x => x.id !== tr.id && x.peaNo &&
                (customerKey(x) === key || (nk.length >= 4 && nameKey(x) === nk)));
            for (const s of sibs.slice(0, 20)) {
                try {
                    const snap = await db.collection('transformer_history').where('peaId', '==', s.peaNo).get();
                    snap.docs.map(x => x.data()).forEach(r => {
                        const rd = recDate(r);
                        if (rd && dayDiff(rd, main.date) <= 60) others.push({ rec: r, tr: s, pea: s.peaNo, date: rd, sameCa: customerKey(s) === key });
                    });
                } catch (e) { console.error(e); }
            }
        }
        if (!others.length) { await startCompletion([main]); return; }
        others.sort((a, b) => String(a.pea).localeCompare(String(b.pea)) || a.date.localeCompare(b.date));
        compState = { main, others };
        showRecPicker();
    }

    function showRecPicker() {
        const { main, others } = compState;
        let m = $('lt-rec-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'lt-rec-modal';
            m.className = 'tr-modal';
            m.innerHTML = `<div class="tr-modal-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">รวมหม้อแปลงในหนังสือแจ้งค่าใช้จ่าย</h3>
                    <button type="button" class="tr-modal-x" onclick="TRUI.closeModal('lt-rec-modal')">✕</button></div>
                <div class="tr-modal-body"></div>
                <div class="tr-modal-foot">
                    <button type="button" class="tr-btn tr-btn-primary lt-rec-go" onclick="TRLetters.recGo()">ออกหนังสือ</button>
                    <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('lt-rec-modal')">ยกเลิก</button>
                </div></div>`;
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            m.addEventListener('change', updateRecCount);
            document.body.appendChild(m);
        }
        const row = (x, i, checked, disabled) => `
            <label class="lt-pick-row">
                <input type="checkbox" value="${i}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
                <span class="lt-pick-main"><span><strong>${esc(x.pea || '—')}</strong> · ${esc((x.tr && x.tr.kva) || ((x.rec && x.rec.data && x.rec.data['size-kva']) || '-'))} kVA</span>
                    <small>บำรุงรักษา ${esc(fullDate(x.date))}${x.rec && x.rec.completionLetterAt ? ' · ออกหนังสือแล้ว ' + esc(fullDate(x.rec.completionLetterAt)) : ''}</small>
                    <span class="lt-pick-sub">${esc((x.tr && (x.tr.location && x.tr.location !== x.tr.name ? x.tr.location : x.tr.name)) || (x.rec && x.rec.location) || '')}${x.tr && x.tr.ca ? ' · CA ' + esc(x.tr.ca) : ''}</span></span>
            </label>`;
        const pre = x => x.sameCa && dayDiff(x.date, main.date) <= 30 && !(x.rec && x.rec.completionLetterAt);
        m.querySelector('.tr-modal-body').innerHTML = `
            <p class="tr-muted">มีหม้อแปลงลูกอื่นของผู้ใช้ไฟรายนี้ ติ๊กเพื่อรวมในฉบับเดียว</p>
            <div class="lt-pick-head">${esc((main.tr && main.tr.name) || (main.rec && main.rec.location) || '')}${main.tr && main.tr.ca ? ` — CA ${esc(main.tr.ca)}` : ''}</div>
            ${row(main, -1, true, true)}
            ${others.map((x, i) => row(x, i, pre(x), false)).join('')}`;
        document.querySelectorAll('.tr-modal.show').forEach(x => x.classList.remove('show'));
        m.classList.add('show');
        updateRecCount();
    }
    function updateRecCount() {
        const n = document.querySelectorAll('#lt-rec-modal input[type=checkbox]:checked').length;
        const b = document.querySelector('#lt-rec-modal .lt-rec-go');
        if (b) b.textContent = `ออกหนังสือ 1 ฉบับ (${n} เครื่อง)`;
    }
    async function recGo() {
        if (!compState) return;
        const idx = Array.from(document.querySelectorAll('#lt-rec-modal input[type=checkbox]:checked'))
            .map(el => Number(el.value)).filter(i => i >= 0);
        TRUI.closeModal('lt-rec-modal');
        await startCompletion([compState.main].concat(idx.map(i => compState.others[i])));
    }

    function mergeCosts(parts) {
        const map = new Map();
        parts.forEach(list => {
            const seen = new Set();
            list.forEach(k => {
                const key = String(k.item || '').trim();
                if (!map.has(key)) map.set(key, { item: key, amount: 0, n: 0 });
                const m = map.get(key);
                m.amount += Number(k.amount) || 0;
                if (!seen.has(key)) { m.n++; seen.add(key); }
            });
        });
        return Array.from(map.values()).map(m => ({
            item: m.n > 1 && !/จำนวน/.test(m.item) ? `${m.item} จำนวน ${m.n} เครื่อง` : m.item,
            amount: Math.round(m.amount * 100) / 100
        }));
    }

    async function startCompletion(items) {
        const settings = await loadSettings();
        items.forEach(x => {
            const dd = (x.rec && x.rec.data) || {};
            x.kva = dd['size-kva'] || (x.tr && x.tr.kva) || '';
        });
        const first = items[0];
        const name = (first.tr && first.tr.name) || (first.rec && first.rec.location) || '';
        st.type = 'completion'; st.settings = settings; st.bulk = false; st.formHtml = '';
        st.texts = clone(settings.texts);
        st.letters = [{
            items: items.map(x => ({ recordId: x.rec ? x.rec.id : null, transformerId: x.tr ? x.tr.id : null })),
            recordId: first.rec ? first.rec.id : null, transformerId: first.tr ? first.tr.id : null,
            to: name, customer: name,
            doneDate: first.date,
            dateText: items.length > 1 ? datesText(items.map(x => x.date)) : '',
            pea: joinTh(uniq(items.map(x => x.pea))),
            kva: joinTh(uniq(items.map(x => x.kva))),
            count: items.length,
            costs: items.length > 1
                ? mergeCosts(items.map(x => costLinesFromRecord(x.rec, x.kva, settings)))
                : costLinesFromRecord(first.rec, first.kva, settings)
        }];
        st.common = commonDefaults(settings, { attachForm: true });
        const forms = [];
        for (const x of items) if (x.rec) forms.push(await buildFormHtml(x.rec));
        st.formHtml = forms.filter(Boolean).map(h => `<div class="lt-form-part">${h}</div>`).join('');
        renderEditor();
    }


    // =================================================================
    // พิมพ์ใบปะหน้าค่าใช้จ่ายต่างหาก: เลือกบันทึกการบำรุงรักษาได้ 1 หรือหลายเครื่อง
    // (เลือกลูกหนึ่งแล้ว ลูกที่ CA เดียวกันจะขึ้นมาด้านบนให้ติ๊กเพิ่ม)
    // =================================================================
    let coverState = null;
    async function openCover(preRecordIds) {
        await TRUI.load();
        const hm = $('history-modal');
        if (hm) { hm.classList.remove('show'); hm.style.display = 'none'; hm.style.visibility = 'hidden'; }
        let recs = [];
        try {
            recs = (await HistoryStore.all({ maxAge: 60 * 1000 })).filter(r => r && r.id);
        } catch (e) { console.error(e); alert('โหลดประวัติการบำรุงรักษาไม่สำเร็จ'); return; }
        const entries = recs.map(r => {
            const d = r.data || {};
            const pea = C.normalizePea(r.peaId || d['trans-id']) || r.peaId || '';
            const tr = (pea && TRUI.find(pea)) || null;
            const name = (tr && tr.name) || r.location || d.location || '';
            return {
                rec: r, tr, pea, date: recDate(r), name,
                key: tr ? customerKey(tr) : 'P:' + pea,
                ca: (tr && tr.ca) || '',
                text: [pea, name, tr && tr.location, tr && tr.ca, r.location].join(' ').toLowerCase()
            };
        }).sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.rec.id - a.rec.id));
        const pre = new Set((preRecordIds || []).map(String));
        coverState = { entries, picked: new Set(entries.filter(e => pre.has(String(e.rec.id))).map(e => String(e.rec.id))), query: '' };

        let m = $('lt-cover-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'lt-cover-modal';
            m.className = 'tr-modal';
            m.innerHTML = `<div class="tr-modal-box">
                <div class="tr-modal-head"><h3 class="tr-modal-title">พิมพ์ใบปะหน้าแจ้งค่าใช้จ่าย</h3>
                    <button type="button" class="tr-modal-x" onclick="TRUI.closeModal('lt-cover-modal')">✕</button></div>
                <div class="tr-modal-body">
                    
                    <input type="search" class="lt-cust-search lt-cover-search" placeholder="ค้นหา PEA, ชื่อผู้ใช้ไฟ, CA...">
                    <div class="lt-cust-list lt-cover-list"></div>
                </div>
                <div class="tr-modal-foot">
                    <button type="button" class="tr-btn tr-btn-primary lt-cover-go" onclick="TRLetters.coverGo()">ออกใบปะหน้า</button>
                    <button type="button" class="tr-btn tr-btn-ghost" onclick="TRUI.closeModal('lt-cover-modal')">ยกเลิก</button>
                </div></div>`;
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            m.querySelector('.lt-cover-search').addEventListener('input', e => { coverState.query = e.target.value.trim().toLowerCase(); renderCoverList(); });
            m.querySelector('.lt-cover-list').addEventListener('change', e => {
                const el = e.target;
                if (!el || el.type !== 'checkbox') return;
                if (el.checked) coverState.picked.add(el.value); else coverState.picked.delete(el.value);
                renderCoverList();
            });
            document.body.appendChild(m);
        }
        m.querySelector('.lt-cover-search').value = '';
        renderCoverList();
        document.querySelectorAll('.tr-modal.show').forEach(x => x.classList.remove('show'));
        m.classList.add('show');
    }
    function renderCoverList() {
        const box = document.querySelector('#lt-cover-modal .lt-cover-list');
        const { entries, picked, query } = coverState;
        const isPicked = e => picked.has(String(e.rec.id));
        const keys = new Set(entries.filter(isPicked).map(e => e.key));
        const chosen = entries.filter(isPicked);
        const related = entries.filter(e => !isPicked(e) && keys.has(e.key));
        const rest = entries.filter(e => !isPicked(e) && !keys.has(e.key) && (!query || e.text.includes(query)));
        const LIMIT = 100;
        const row = e => `
            <label class="lt-pick-row">
                <input type="checkbox" value="${esc(e.rec.id)}" ${isPicked(e) ? 'checked' : ''}>
                <span class="lt-pick-main"><span><strong>${esc(e.pea || '—')}</strong> · ${esc(e.name)}</span>
                    <small>บำรุงรักษา ${esc(fullDate(e.date))}${e.rec.completionLetterAt ? ' · ออกใบปะหน้าแล้ว ' + esc(fullDate(e.rec.completionLetterAt)) : ''}</small>
                    ${e.ca ? `<span class="lt-pick-sub">CA ${esc(e.ca)}</span>` : ''}</span>
            </label>`;
        box.innerHTML =
            (chosen.length ? `<div class="lt-pick-head">เลือกแล้ว ${chosen.length} เครื่อง</div>${chosen.map(row).join('')}` : '') +
            (related.length ? `<div class="lt-pick-head lt-pick-head2">ผู้ใช้ไฟ/CA เดียวกัน — ติ๊กเพิ่มเพื่อคิดค่าใช้จ่ายรวมในฉบับเดียว</div>${related.map(row).join('')}` : '') +
            `<div class="lt-pick-head lt-pick-head2">${chosen.length ? 'บันทึกอื่น' : 'บันทึกการบำรุงรักษา (ล่าสุดก่อน)'}</div>` +
            rest.slice(0, LIMIT).map(row).join('') +
            (rest.length > LIMIT ? `<p class="tr-muted">แสดง ${LIMIT} จาก ${rest.length} รายการ — พิมพ์ค้นหาเพื่อหาเพิ่ม</p>` : '') +
            (!rest.length && !chosen.length ? '<p class="tr-empty-sm">ไม่พบบันทึกการบำรุงรักษา</p>' : '');
        const b = document.querySelector('#lt-cover-modal .lt-cover-go');
        if (b) { b.textContent = chosen.length ? `ออกใบปะหน้า 1 ฉบับ (${chosen.length} เครื่อง)` : 'เลือกอย่างน้อย 1 เครื่อง'; b.disabled = !chosen.length; }
    }
    async function coverGo() {
        if (!coverState || !coverState.picked.size) return;
        const chosen = coverState.entries.filter(e => coverState.picked.has(String(e.rec.id)))
            .sort((a, b) => String(a.pea).localeCompare(String(b.pea)) || String(a.date).localeCompare(String(b.date)));
        TRUI.closeModal('lt-cover-modal');
        await startCompletion(chosen.map(e => ({ rec: e.rec, tr: e.tr, pea: e.pea, date: e.date || C.todayISO() })));
    }
    // จากหน้าใบปะหน้า: เพิ่ม/เปลี่ยนเครื่องที่รวมในฉบับ
    function editCoverItems() {
        const L = st.letters[0];
        openCover(((L && L.items) || []).map(x => x.recordId).filter(Boolean));
    }

    // แบบฟอร์ม "บันทึกผลการบำรุงรักษาหม้อแปลง" ของแอปเดิม (script.js) สำหรับพิมพ์แนบท้ายหนังสือ
    // โหลดบันทึกลงฟอร์มชั่วคราว สร้าง HTML แล้วล้างฟอร์มคืน
    async function buildFormHtml(rec) {
        if (typeof window.buildRecordPrintHTML !== 'function' || typeof window.loadHistoryRecord !== 'function') return '';
        try {
            await window.loadHistoryRecord(rec.id, { skipNavigate: true });
            if (window.TRPhotos) await TRPhotos.ensure();
            return window.buildRecordPrintHTML();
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
            </div>
            <div class="lt-norow">
                <div class="lt-no">ที่ ${t(c.prefix)}${c.no ? t(c.no) : '<span class="lt-blank"></span>'}</div>
                <div class="lt-office">${c.printOffice ? lines(c.office).map(t).join('<br>') : ''}</div>
            </div>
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
                <p class="lt-p">${tp(fill(x.intro, L))}</p>
                ${tables}
                ${paras(fill(x.body, L)).map(p => `<p class="lt-p">${tp(p)}</p>`).join('')}
                <p class="lt-p">${tp(x.closing)}</p>
                ${signHtml(x)}
            </div>`;
    }

    function completionHtml(L, c) {
        let x = textSet();
        // หลายเครื่อง → แบบฟอร์มบันทึกผลแนบ N ชุด (ไม่แก้ข้อความตั้งต้นที่จำไว้)
        if (Number(L.count) > 1 && c.attachForm) x = Object.assign({}, x, {
            attachments: String(x.attachments || '').replace(/(บันทึกผล[^|\n]*\|\s*จำนวน\s*)1(\s*ชุด)/, `$1${Number(L.count)}$2`)
        });
        const sub = L.costs.reduce((s, k) => s + (Number(k.amount) || 0), 0);
        const vat = Math.round(sub * VAT * 100) / 100;
        const total = sub + vat;
        return `
            <div class="lt-sheet">
                ${headerHtml(c)}
                ${metaHtml(x, L.to)}
                <p class="lt-p">${tp(`ด้วยการไฟฟ้าส่วนภูมิภาคสาขาเบตง ขอแจ้งค่าใช้จ่ายในการตรวจสอบและบำรุงรักษาหม้อแปลงของ ${L.customer} เมื่อวันที่ ${L.dateText || fullDate(L.doneDate)} PEA ${L.pea} ขนาด ${L.kva} เควีเอ จำนวน ${L.count} เครื่อง โดยมีค่าใช้จ่ายดังนี้`)}</p>
                <table class="lt-costs">
                    ${L.costs.map((k, i) => `<tr><td>${t((i + 1) + '. ' + k.item)}</td><td class="r">${t(money(k.amount))} บาท</td></tr>`).join('')}
                    <tr><td>${t((L.costs.length + 1) + '. ภาษีมูลค่าเพิ่ม 7 %')}</td><td class="r">${t(money(vat))} บาท</td></tr>
                    <tr><td class="lt-indent">เป็นเงินทั้งสิ้น</td><td class="r">${t(money(total))} บาท</td></tr>
                </table>
                <p class="lt-sum">รวมเป็นเงินทั้งสิ้น <span class="lt-nb">${t(money(total))} บาท</span> <span class="lt-nb">( ${t(bahtText(total))} )</span></p>
                <p class="lt-p">${tp(x.closing)}</p>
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
            ${st.common.style !== 'notice' ? `<button type="button" class="tr-btn tr-btn-sm lt-price-link" onclick="TRLetters.openPrices()">ตั้งค่าราคาแพ็กเกจ</button>` : ''}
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
                <div class="lt-f span-2"><button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.editCoverItems()">เพิ่ม/เปลี่ยนหม้อแปลงในใบปะหน้า (ตอนนี้ ${esc(L.count)} เครื่อง)</button></div>
                <label class="lt-f span-2">ชื่อเจ้าของหม้อแปลง (ในเนื้อความ)<input type="text" data-l="customer" value="${esc(L.customer)}"></label>
                ${L.count > 1 || L.dateText
                    ? `<label class="lt-f span-2">วันที่บำรุงรักษา (ข้อความ)<input type="text" data-l="dateText" value="${esc(L.dateText)}"></label>`
                    : `<label class="lt-f">วันที่บำรุงรักษา<input type="date" data-l="doneDate" value="${esc(L.doneDate)}"></label>`}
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
                <summary>ข้อมูลในหนังสือ</summary>
                <div class="lt-grid">
                    ${isNotice ? styleChooser() : ''}
                    ${field('เลขที่หนังสือ (เว้นว่างไว้เขียนมือได้)', 'no')}
                    ${field('ลงวันที่', 'date', 'date')}
                    ${specific}
                </div>
            </details>
            <details class="lt-panel lt-text-panel" ${openText ? 'open' : ''}>
                <summary>ข้อความในหนังสือ</summary>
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
                    <div class="lt-f span-2 lt-text-actions">
                        
                        <div class="lt-text-btns">
                            <button type="button" class="tr-btn tr-btn-sm tr-btn-primary" onclick="TRLetters.saveTextDefaults()">บันทึกเป็นข้อความตั้งต้น</button>
                            <button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.resetTexts()">คืนค่าข้อความตั้งต้น</button>
                        </div>
                        <button type="button" class="lt-link" onclick="TRLetters.resetTexts(true)">ใช้ข้อความต้นฉบับของระบบ</button>
                    </div>
                </div>
            </details>
            <details class="lt-panel lt-head-panel" ${openHead ? 'open' : ''}>
                <summary>หัวกระดาษ / เลขที่หนังสือ</summary>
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
            ? `<div class="lt-attach-note">แนบบันทึกผลการบำรุงรักษา${st.letters[0].count > 1 ? ' ' + st.letters[0].count + ' ชุด' : ''} ท้ายหนังสือ</div>` : '';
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
    // ข้อความตั้งต้น: บันทึกไว้ใน settings.texts (ใช้ร่วมกันทุกเครื่อง) — หนังสือใหม่ทุกฉบับเริ่มจากชุดนี้
    const textKey = () => st.type === 'completion' ? 'completion' : st.common.style;
    async function saveTextDefaults() {
        const k = textKey();
        if (!confirm('บันทึกข้อความในหนังสือแบบนี้เป็นข้อความตั้งต้น?\nหนังสือที่ออกครั้งต่อไปจะเริ่มจากข้อความชุดนี้')) return;
        st.settings = st.settings || await loadSettings();
        st.settings.texts = st.settings.texts || {};
        st.settings.texts[k] = clone(st.texts[k]);
        await saveSettings(st.settings);
        if (window.TRUI && TRUI.toast) TRUI.toast('บันทึกข้อความตั้งต้นแล้ว');
    }
    // factory = true → ข้อความต้นฉบับของระบบ, ไม่งั้นกลับไปใช้ข้อความตั้งต้นที่บันทึกไว้
    function resetTexts(factory) {
        const k = textKey();
        const msg = factory ? 'ใช้ข้อความต้นฉบับของระบบในหนังสือฉบับนี้?\n(ข้อความตั้งต้นที่บันทึกไว้ยังอยู่ ถ้าต้องการแทนที่ให้กด "บันทึกเป็นข้อความตั้งต้น" อีกครั้ง)'
            : 'ยกเลิกข้อความที่แก้ในฉบับนี้ แล้วกลับไปใช้ข้อความตั้งต้นที่บันทึกไว้?';
        if (!confirm(msg)) return;
        const saved = !factory && st.settings && st.settings.texts && st.settings.texts[k];
        st.texts[k] = clone(saved || DEFAULTS.texts[k]);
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
                <div class="tr-modal-head"><h3 class="tr-modal-title">ตั้งค่าราคาแพ็กเกจ</h3>
                    <button type="button" class="tr-modal-x" onclick="TRUI.closeModal('lt-price-modal')">✕</button></div>
                <div class="tr-modal-body"></div>
                <div class="tr-modal-foot">
                    <button type="button" class="tr-btn tr-btn-primary" onclick="TRLetters.savePrices()">บันทึกราคา</button>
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
        // ข้อความในหนังสือไม่บันทึกอัตโนมัติตอนพิมพ์แล้ว — ใช้ปุ่ม "บันทึกเป็นข้อความตั้งต้น"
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
                const items = L.items || [{ recordId: L.recordId, transformerId: L.transformerId }];
                for (const it of items) {
                    if (it.recordId) {
                        await settleWrite(db.collection('transformer_history').doc(String(it.recordId))
                            .set({ completionLetterAt: today, completionLetterNo: no }, { merge: true }));
                        if (window.HistoryStore) HistoryStore.invalidate();
                    }
                    const tr = it.transformerId && TRUI.find(it.transformerId);
                    if (tr) await TRUI.save(Object.assign({}, tr, { completionLetterAt: today }));
                }
            }
        } catch (e) {
            console.error('บันทึกประวัติการออกหนังสือไม่สำเร็จ:', e);
        }
    }

    // ฟอนต์ TH SarabunPSK (ปกติ/หนา) ต้องโหลดเสร็จก่อนพิมพ์ — ถ้ายังไม่เสร็จ เบราว์เซอร์จะใช้ฟอนต์อื่นที่กว้างกว่า
    // ทำให้แบบฟอร์มกว้างเกินหน้า แล้ว Chrome ย่อทั้งเอกสารให้เล็กลง (เจอตอนพิมพ์ครั้งแรก)
    const PRINT_FONTS = ['16pt "TH SarabunPSK Web"', 'bold 16pt "TH SarabunPSK Web"'];
    function printFontsReady() {
        try { return !document.fonts || PRINT_FONTS.every(f => document.fonts.check(f)); } catch (e) { return true; }
    }
    function loadPrintFonts() {
        if (!document.fonts || !document.fonts.load) return Promise.resolve();
        return Promise.all(PRINT_FONTS.map(f => document.fonts.load(f, 'กขค 0123'))).catch(() => {});
    }
    // โหลดไว้ล่วงหน้าตั้งแต่เปิดแอป (ไฟล์อยู่ในเครื่อง/แคชอยู่แล้ว ใช้เวลาไม่นาน)
    if (document.readyState === 'complete') setTimeout(loadPrintFonts, 1500);
    else window.addEventListener('load', () => setTimeout(loadPrintFonts, 1500));

    async function printLetters() {
        if (st.type === 'notice' && !st.letters.some(L => L.rows.some(r => r.checked))) {
            alert('ยังไม่ได้เลือกหม้อแปลงในหนังสือ'); return;
        }
        if (!printFontsReady()) {
            if (window.TRUI) TRUI.toast('กำลังเตรียมฟอนต์สำหรับพิมพ์...');
            await Promise.race([loadPrintFonts(), new Promise(r => setTimeout(r, 3000))]);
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
            // รูปในแบบฟอร์มแนบ (โลโก้หัวฟอร์ม) เพิ่งใส่ลงหน้า ต้องรอให้โหลด/ถอดรหัสเสร็จก่อน ไม่งั้นพิมพ์ครั้งแรกโลโก้หาย
            const imgs = Array.from(pc.querySelectorAll('img'));
            if (imgs.length) {
                await Promise.race([
                    Promise.all(imgs.map(im => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}))),
                    new Promise(r => setTimeout(r, 3000))
                ]);
            }
        }
        // เรียก window.print() ทันทีในจังหวะกดปุ่ม (iOS จะหน่วงหน้าต่างพิมพ์ถ้ามี await คั่น)
        try { window.print(); } catch (e) { alert('เปิดหน้าต่างพิมพ์ไม่สำเร็จ'); }
        logIssued();
        // ปิดหน้าต่างพิมพ์แล้ว: ถามว่าจะกลับหน้าก่อนหน้า หรืออยู่ต่อ (เผื่อกดยกเลิก/ต้องพิมพ์ซ้ำ)
        let shown = false;
        const ask = () => { if (shown) return; shown = true; window.removeEventListener('afterprint', ask); showDoneBar(); };
        window.addEventListener('afterprint', ask);
        setTimeout(ask, 1500);
    }
    // หลังปิดหน้าต่างพิมพ์: ป๊อปอัพกลางจอ ถามว่าจะกลับหน้าก่อนหน้า หรืออยู่หน้านี้ต่อ
    function showDoneBar() {
        const page = $('letter-page');
        if (!page || page.style.display === 'none') return;
        let m = $('lt-done-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'lt-done-modal';
            m.className = 'tr-modal';
            m.setAttribute('role', 'dialog');
            m.setAttribute('aria-modal', 'true');
            m.innerHTML = `<div class="tr-modal-box lt-done-box">
                <div class="tr-modal-body lt-done-body">
                    <div class="lt-done-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg></div>
                    <h3>พิมพ์หนังสือเรียบร้อยแล้วหรือยัง?</h3>
                </div>
                <div class="tr-modal-foot lt-done-foot">
                    <button type="button" class="tr-btn tr-btn-ghost lt-done-stay">อยู่หน้านี้ต่อ</button>
                    <button type="button" class="tr-btn tr-btn-primary lt-done-go"></button>
                </div></div>`;
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            m.querySelector('.lt-done-stay').onclick = () => m.classList.remove('show');
            m.querySelector('.lt-done-go').onclick = () => { m.classList.remove('show'); close(); };
            document.body.appendChild(m);
        }
        const back = (window.TRUI && TRUI.backLabel) ? TRUI.backLabel() : 'หน้าก่อนหน้า';
        m.querySelector('.lt-done-go').textContent = 'เสร็จแล้ว กลับ' + back;
        m.classList.add('show');
        setTimeout(() => m.querySelector('.lt-done-go').focus(), 50);
    }

    function close() {
        const m = $('lt-done-modal'); if (m) m.classList.remove('show');
        if (window.TRUI) TRUI.back();
    }

    window.addEventListener('resize', () => {
        const p = $('letter-page');
        if (p && p.style.display === 'block') fitPreview();
    });

    window.TRLetters = {
        openNotice, openNoticeBulk, openCompletion, printLetters, addCost, removeCost, resetTexts, saveTextDefaults, close,
        openPrices, savePrices, pickGo, custGo, recGo, openCover, coverGo, editCoverItems, bahtText, datesText, tierFor, _td: td
    };
})();
