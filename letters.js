// =====================================================================
// 📄 ออกหนังสือ (ตามแบบหนังสือ กฟส.เบตง)
//   1) หนังสือแจ้งถึงวาระบำรุงรักษา  — รวมหม้อแปลงของผู้ใช้ไฟรายเดียวกันในฉบับเดียว
//      ออกทีละราย หรือออกทีละหลายรายจากหน้าทะเบียน (พิมพ์ต่อกันทีละหน้า)
//   2) หนังสือแจ้งค่าใช้จ่าย/ผลการบำรุงรักษา — จากบันทึกการบำรุงรักษาในแอป
// พิมพ์ / บันทึก PDF ผ่าน window.print() ของเบราว์เซอร์
// ต้องโหลดหลัง transformers-core.js และ transformers-ui.js
// =====================================================================
(function () {
    'use strict';

    const C = window.TRCore;
    const $ = id => document.getElementById(id);
    const SETTINGS_KEY = 'tr_letter_settings_v1';

    // ---------- ค่าเริ่มต้นตามตัวอย่างหนังสือ (แก้ได้ในหน้าออกหนังสือ แล้วระบบจำไว้) ----------
    const DEFAULTS = {
        office: 'การไฟฟ้าส่วนภูมิภาคสาขาเบตง\n1 ถนนสโมสร ตำบลเบตง อำเภอเบตง\nจังหวัดยะลา 95110',
        prefix: 'มท 5307.74/กฟส.เบตง',
        thaiDigits: true,
        printLogo: false,      // ใช้กระดาษหัวจดหมายที่มีตราอยู่แล้ว — ไม่พิมพ์โลโก้ แค่เว้นที่ไว้
        printOffice: true,
        notice: {
            subject: 'แจ้งรายละเอียดการบริการของการไฟฟ้าส่วนภูมิภาคสาขาเบตง',
            attachments: 'ใบแจ้งความต้องการให้ตรวจสอบและบำรุงรักษาหม้อแปลงไฟฟ้า',
            intro: 'ด้วยการไฟฟ้าส่วนภูมิภาคสาขาเบตง ได้ตระหนักถึงความสำคัญของคุณภาพและมาตรฐานให้บริการที่ดีนอกเหนือจากการจ่ายกระแสไฟฟ้า โดยได้จัดให้มีการตรวจสอบบำรุงรักษาหม้อแปลงไฟฟ้าขึ้น โดยมีหม้อแปลงที่รับผิดชอบและใช้งานอยู่ ดังนี้',
            body: 'ทั้งนี้ เพื่ออำนวยความสะดวกให้แก่ลูกค้า ซึ่งสามารถรับบริการได้จากการไฟฟ้าฯ ได้อย่างครบถ้วน โดยมีทีมงานที่มีความชำนาญ และมีประสบการณ์การไฟฟ้าส่วนภูมิภาคสาขาเบตง ตามรายละเอียดการให้บริการ (ตามเอกสารสิ่งที่ส่งมาด้วย)\n\nหากมีความประสงค์จะใช้บริการหรือไม่ โปรดระบุเหตุผลลงในแบบตอบรับให้ตรวจสอบและบำรุงรักษา ซึ่งได้แนบมาด้วยแล้ว หรือติดต่อได้ที่แผนกบริการและลูกค้าสัมพันธ์ การไฟฟ้าส่วนภูมิภาคสาขาเบตง หมายเลขโทรศัพท์ 0-7323-2035 หรือช่องทาง Line id : @459neufc',
            closing: 'จึงเรียนมาเพื่อโปรดพิจารณา',
            signName: '(นางสาวรัชนี ลาวัณย์วิทย์)',
            signPos: 'ผู้ช่วยผู้จัดการ (บริการลูกค้า) รักษาการแทน\nผู้จัดการ การไฟฟ้าส่วนภูมิภาคสาขาเบตง',
            footer: 'แผนกบริการและลูกค้าสัมพันธ์\nโทร. 0-7323-2035',
            showPrice: false,
            priceRemark: 'ราคาไม่รวมอุปกรณ์ชำรุดหรือเสื่อมสภาพที่ต้องสับเปลี่ยน'
        },
        completion: {
            subject: 'แจ้งค่าใช้จ่ายในการตรวจสอบบำรุงรักษาหม้อแปลง',
            attachments: 'ใบแจ้งหนี้ค่าใช้จ่ายในการบำรุงรักษาหม้อแปลง | จำนวน 1 ชุด\nบันทึกผลการบำรุงรักษาหม้อแปลง | จำนวน 1 ชุด',
            closing: 'จึงแจ้งมาเพื่อทราบและโปรดชำระเงินให้แก่ การไฟฟ้าส่วนภูมิภาคสาขาเบตง ต่อไปด้วย จักขอบคุณยิ่ง',
            signName: '(นายโรม หนูยวญ)',
            signPos: 'ผู้ช่วยผู้จัดการ(เทคนิค) รักษาการแทน\nผู้จัดการ การไฟฟ้าส่วนภูมิภาคสาขาเบตง',
            footer: 'แผนกมิเตอร์และหม้อแปลง\nโทร. 0-7324-5430\nโทรสาร. 0-7323-0109'
        },
        prices: {}   // ค่าบำรุงรักษา (ก่อน VAT) ที่เคยกรอก แยกตามขนาด kVA
    };

    function loadSettings() {
        try {
            const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
            return {
                office: s.office || DEFAULTS.office, prefix: s.prefix || DEFAULTS.prefix,
                thaiDigits: s.thaiDigits !== undefined ? s.thaiDigits : DEFAULTS.thaiDigits,
                printLogo: s.printLogo !== undefined ? s.printLogo : DEFAULTS.printLogo,
                printOffice: s.printOffice !== undefined ? s.printOffice : DEFAULTS.printOffice,
                notice: Object.assign({}, DEFAULTS.notice, s.notice || {}),
                completion: Object.assign({}, DEFAULTS.completion, s.completion || {}),
                prices: Object.assign({}, s.prices || {})
            };
        } catch (e) { return JSON.parse(JSON.stringify(DEFAULTS)); }
    }
    function saveSettings(s) { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); }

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
        function readGroup(n) {            // 0..999999
            const ds = String(n).split('').reverse().map(Number);
            let out = '';
            for (let i = ds.length - 1; i >= 0; i--) {
                const d = ds[i];
                if (d === 0) continue;
                if (i === 1 && d === 1) out += 'สิบ';
                else if (i === 1 && d === 2) out += 'ยี่สิบ';
                else if (i === 0 && d === 1 && ds.length > 1) out += 'เอ็ด';
                else out += NUM[d] + POS[i];
            }
            return out;
        }
        function read(n) {
            if (n === 0) return '';
            if (n >= 1000000) return read(Math.floor(n / 1000000)) + 'ล้าน' + readGroup(n % 1000000);
            return readGroup(n);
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

    // ---------- สถานะหน้าออกหนังสือ ----------
    const st = {
        type: null,          // 'notice' | 'completion'
        settings: null,
        letters: [],         // [{ to, rows:[...], checked:Set } | completion data]
        common: {},          // ช่องที่ใช้ร่วมทุกฉบับ (เลขที่, วันที่, ผู้ลงนาม, ...)
        bulk: false
    };

    // =================================================================
    // หนังสือแจ้งถึงวาระ
    // =================================================================
    function customerKey(tr) {
        if (tr.ca) return 'CA:' + tr.ca;
        return 'N:' + String(tr.name || tr.location || tr.id).replace(/\s+/g, '').replace(/\(.*$/, '');
    }
    function needsNotice(tr) {
        return ['overdue', 'dueSoon', 'unknown'].includes(tr._due && tr._due.status);
    }

    function buildNoticeLetter(group, settings, preselectIds) {
        const rows = group.map(tr => ({
            id: tr.id, unit: tr.location && tr.location !== tr.name ? tr.location : (tr.name || tr.location || ''),
            pea: tr.peaNo || '', kva: tr.kva || '', last: tr.lastMaintenance || '',
            price: settings.prices[String(tr.kva)] || '',
            checked: preselectIds ? preselectIds.has(tr.id) : needsNotice(tr)
        }));
        const first = group[0];
        return { to: first.name || first.location || '', rows };
    }

    async function openNotice(id) {
        await TRUI.load();
        const tr = TRUI.find(id);
        if (!tr) return;
        const key = customerKey(tr);
        const group = TRUI.data().filter(x => x.active !== false && customerKey(x) === key);
        const pre = new Set(group.filter(needsNotice).map(x => x.id));
        pre.add(tr.id);
        const settings = loadSettings();
        st.type = 'notice'; st.settings = settings; st.bulk = false;
        st.letters = [buildNoticeLetter(group, settings, pre)];
        st.common = commonDefaults('notice', settings);
        renderEditor();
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
        const settings = loadSettings();
        st.type = 'notice'; st.settings = settings; st.bulk = true;
        st.letters = Array.from(groups.values()).map(g => buildNoticeLetter(g, settings, new Set(g.map(x => x.id))));
        st.common = commonDefaults('notice', settings);
        renderEditor();
    }

    // =================================================================
    // หนังสือแจ้งค่าใช้จ่าย/ผลการบำรุงรักษา (จากบันทึกในแอป)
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
        if (!out.length) out.push({ item: 'ค่าบริการบำรุงรักษาหม้อแปลง', amount: Number(settings.prices[String(kva)]) || 3000 });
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
        const settings = loadSettings();
        const kva = d['size-kva'] || (tr && tr.kva) || '';
        st.type = 'completion'; st.settings = settings; st.bulk = false; st.formHtml = '';
        st.letters = [{
            recordId: rec ? rec.id : null, transformerId: tr ? tr.id : null,
            to: (tr && tr.name) || (rec && rec.location) || '',
            customer: (tr && tr.name) || (rec && rec.location) || '',
            doneDate: d['sign-date'] || (tr && tr.lastMaintenance) || C.todayISO(),
            pea: pea || (tr && tr.peaNo) || '', kva, count: 1,
            costs: costLinesFromRecord(rec, kva, settings)
        }];
        st.common = commonDefaults('completion', settings);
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

    function commonDefaults(type, s) {
        const p = s[type];
        return {
            no: '', date: C.todayISO(), office: s.office, prefix: s.prefix, thaiDigits: s.thaiDigits,
            printLogo: !!s.printLogo, printOffice: !!s.printOffice, attachForm: true,
            subject: p.subject, attachments: p.attachments, intro: p.intro || '', body: p.body || '',
            closing: p.closing, signName: p.signName, signPos: p.signPos, footer: p.footer,
            showPrice: !!p.showPrice, priceRemark: p.priceRemark || ''
        };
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
    function metaHtml(c, to) {
        const att = lines(c.attachments);
        const attHtml = att.length > 1
            ? att.map((a, i) => {
                const [txt, qty] = a.split('|').map(x => x.trim());
                return `<div class="lt-att"><span>${t((i + 1) + '. ' + txt)}</span>${qty ? `<span class="lt-att-qty">${t(qty)}</span>` : ''}</div>`;
            }).join('')
            : att.map(a => `<div class="lt-att"><span>${t(a.split('|')[0].trim())}</span></div>`).join('');
        return `
            <table class="lt-meta">
                <tr><th>เรื่อง</th><td>${t(c.subject)}</td></tr>
                <tr><th>เรียน</th><td>${t(to)}</td></tr>
                ${att.length ? `<tr><th>สิ่งที่ส่งมาด้วย</th><td>${attHtml}</td></tr>` : ''}
            </table>`;
    }
    function signHtml(c) {
        return `
            <div class="lt-sign">
                <div>ขอแสดงความนับถือ</div>
                <div class="lt-sign-space"></div>
                <div>${t(c.signName)}</div>
                ${lines(c.signPos).map(l => `<div>${t(l)}</div>`).join('')}
            </div>
            <div class="lt-footer">${lines(c.footer).map(t).join('<br>')}</div>`;
    }

    function noticeHtml(L, c) {
        const rows = L.rows.filter(r => r.checked);
        const total = rows.reduce((s, r) => s + (Number(r.price) || 0) * 1.07, 0);
        const bodyParas = paras(c.body);
        return `
            <div class="lt-sheet">
                ${headerHtml(c)}
                ${metaHtml(c, L.to)}
                <p class="lt-p">${t(c.intro)}</p>
                <table class="lt-table">
                    <thead><tr>
                        <th style="width:9%">ลำดับ</th><th>หน่วยงาน</th>
                        <th style="width:17%">รหัสหม้อแปลง<br>PEA No.</th>
                        <th style="width:14%">ขนาดหม้อแปลง<br>KVA</th>
                        ${c.showPrice
                            ? '<th style="width:20%">ค่าบำรุงรักษา<br>(รวมภาษีมูลค่าเพิ่ม)</th>'
                            : '<th style="width:17%">บำรุงรักษา<br>หม้อแปลงล่าสุด</th>'}
                    </tr></thead>
                    <tbody>
                        ${rows.map((r, i) => `<tr>
                            <td class="c">${t(i + 1)}</td><td>${t(r.unit)}</td>
                            <td class="c">${t(r.pea || '-')}</td><td class="c">${t(r.kva || '-')}</td>
                            ${c.showPrice
                                ? `<td class="r">${r.price ? t(money(r.price * 1.07)) : ''}</td>`
                                : `<td class="c">${t(monthYear(r.last))}</td>`}
                        </tr>`).join('')}
                        ${c.showPrice ? `<tr class="lt-total"><td colspan="4" class="c">รวมเป็นเงิน (${t(bahtText(total))})</td>
                            <td class="r">${t(money(total))}</td></tr>` : ''}
                    </tbody>
                </table>
                ${c.showPrice && c.priceRemark ? `<div class="lt-remark"><u>หมายเหตุ</u> ${t(c.priceRemark)}</div>` : ''}
                ${bodyParas.map(p => `<p class="lt-p">${t(p)}</p>`).join('')}
                <p class="lt-p">${t(c.closing)}</p>
                ${signHtml(c)}
            </div>`;
    }

    function completionHtml(L, c) {
        const sub = L.costs.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const vat = Math.round(sub * 7) / 100;
        const total = sub + vat;
        return `
            <div class="lt-sheet">
                ${headerHtml(c)}
                ${metaHtml(c, L.to)}
                <p class="lt-p">${t(`ด้วยการไฟฟ้าส่วนภูมิภาคสาขาเบตง ขอแจ้งค่าใช้จ่ายในการตรวจสอบและบำรุงรักษาหม้อแปลงของ ${L.customer} เมื่อวันที่ ${fullDate(L.doneDate)} PEA ${L.pea} ขนาด ${L.kva} เควีเอ จำนวน ${L.count} เครื่อง โดยมีค่าใช้จ่ายดังนี้`)}</p>
                <table class="lt-costs">
                    ${L.costs.map((x, i) => `<tr><td>${t((i + 1) + '. ' + x.item)}</td><td class="r">${t(money(x.amount))} บาท</td></tr>`).join('')}
                    <tr><td>${t((L.costs.length + 1) + '. ภาษีมูลค่าเพิ่ม 7 %')}</td><td class="r">${t(money(vat))} บาท</td></tr>
                    <tr><td class="lt-indent">เป็นเงินทั้งสิ้น</td><td class="r">${t(money(total))} บาท</td></tr>
                </table>
                <p class="lt-sum">รวมเป็นเงินทั้งสิ้น ${t(money(total))} บาท ( ${t(bahtText(total))} )</p>
                <p class="lt-p">${t(c.closing)}</p>
                ${signHtml(c)}
            </div>`;
    }

    // =================================================================
    // หน้าแก้ไข + ตัวอย่าง
    // =================================================================
    function field(label, key, type, extra) {
        const v = st.common[key];
        if (type === 'textarea') {
            return `<label class="lt-f ${extra || ''}">${label}<textarea data-k="${key}" rows="${(String(v).match(/\n/g) || []).length + 2}">${esc(v)}</textarea></label>`;
        }
        if (type === 'checkbox') {
            return `<label class="lt-f lt-f-check ${extra || ''}"><input type="checkbox" data-k="${key}" ${v ? 'checked' : ''}> ${label}</label>`;
        }
        return `<label class="lt-f ${extra || ''}">${label}<input type="${type || 'text'}" data-k="${key}" value="${esc(v)}"></label>`;
    }

    function renderEditor() {
        const page = $('letter-page');
        const isNotice = st.type === 'notice';
        page.querySelector('.lt-title').textContent = isNotice
            ? (st.bulk ? `หนังสือแจ้งถึงวาระ (${st.letters.length} ฉบับ)` : 'หนังสือแจ้งถึงวาระบำรุงรักษา')
            : 'หนังสือแจ้งค่าใช้จ่ายการบำรุงรักษา';
        const L = st.letters[0];
        let specific = '';
        if (isNotice && !st.bulk) {
            specific = `
                <label class="lt-f span-2">เรียน<input type="text" data-l="to" value="${esc(L.to)}"></label>
                <div class="lt-f span-2">หม้อแปลงในหนังสือ (เลือกได้)
                    <div class="lt-rows">${L.rows.map((r, i) => `
                        <div class="lt-row">
                            <label><input type="checkbox" data-row="${i}" data-rk="checked" ${r.checked ? 'checked' : ''}>
                                <strong>${esc(r.pea || '—')}</strong> ${esc(r.unit)} · ${esc(r.kva || '-')} kVA · ล่าสุด ${esc(monthYear(r.last))}</label>
                            <input type="text" class="lt-unit" data-row="${i}" data-rk="unit" value="${esc(r.unit)}" placeholder="หน่วยงาน/สถานที่">
                            <input type="number" class="lt-price ${st.common.showPrice ? '' : 'hidden'}" data-row="${i}" data-rk="price" value="${esc(r.price)}" placeholder="ราคา (ก่อน VAT)">
                        </div>`).join('')}
                    </div>
                </div>`;
        } else if (isNotice) {
            specific = `<div class="lt-f span-2 tr-muted">ออกหนังสือ ${st.letters.length} ฉบับ ฉบับละ 1 ผู้ใช้ไฟ · เรียนถึงชื่อผู้ใช้ไฟในทะเบียน
                ${st.common.showPrice ? ' · ราคาใช้ตามที่เคยกรอกไว้ต่อขนาด kVA (ช่องว่าง = ยังไม่มีราคา)' : ''}</div>`;
        } else {
            specific = `
                <label class="lt-f span-2">เรียน<input type="text" data-l="to" value="${esc(L.to)}"></label>
                <label class="lt-f span-2">ชื่อเจ้าของหม้อแปลง (ในเนื้อความ)<input type="text" data-l="customer" value="${esc(L.customer)}"></label>
                <label class="lt-f">วันที่บำรุงรักษา<input type="date" data-l="doneDate" value="${esc(L.doneDate)}"></label>
                <label class="lt-f">PEA<input type="text" data-l="pea" value="${esc(L.pea)}"></label>
                <label class="lt-f">ขนาด (kVA)<input type="text" data-l="kva" value="${esc(L.kva)}"></label>
                <label class="lt-f">จำนวน (เครื่อง)<input type="number" data-l="count" value="${esc(L.count)}"></label>
                <div class="lt-f span-2">ค่าใช้จ่าย (ก่อนภาษีมูลค่าเพิ่ม — ระบบคิด VAT 7% ให้)
                    <div class="lt-rows">${L.costs.map((x, i) => `
                        <div class="lt-row lt-cost-row">
                            <input type="text" data-cost="${i}" data-ck="item" value="${esc(x.item)}">
                            <input type="number" data-cost="${i}" data-ck="amount" value="${esc(x.amount)}">
                            <button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.removeCost(${i})">ลบ</button>
                        </div>`).join('')}
                        <button type="button" class="tr-btn tr-btn-sm" onclick="TRLetters.addCost()">＋ เพิ่มรายการ</button>
                    </div>
                </div>`;
        }
        page.querySelector('.lt-editor').innerHTML = `
            <details class="lt-panel" open>
                <summary>✏️ แก้ไขข้อมูลในหนังสือ</summary>
                <div class="lt-grid">
                    ${field('เลขที่หนังสือ (เว้นว่างไว้เขียนมือได้)', 'no')}
                    ${field('ลงวันที่', 'date', 'date')}
                    ${specific}
                    ${isNotice ? field('แสดงค่าบำรุงรักษาในตาราง (แบบเสนอราคา)', 'showPrice', 'checkbox', 'span-2') : ''}
                    ${!isNotice ? (st.formHtml
                        ? field('พิมพ์ "บันทึกผลการบำรุงรักษาหม้อแปลง" (แบบฟอร์มเดิม พร้อมรายละเอียดค่าใช้จ่าย) แนบท้ายหนังสือ', 'attachForm', 'checkbox', 'span-2')
                        : '<div class="lt-f span-2 tr-muted">ไม่พบบันทึกการบำรุงรักษาในแอป — พิมพ์ได้เฉพาะหนังสือ</div>') : ''}
                    ${field('เรื่อง', 'subject', 'text', 'span-2')}
                    ${field('สิ่งที่ส่งมาด้วย (บรรทัดละ 1 รายการ · ใส่ | แล้วตามด้วยจำนวน)', 'attachments', 'textarea', 'span-2')}
                    ${isNotice ? field('ย่อหน้าแรก (ก่อนตาราง)', 'intro', 'textarea', 'span-2') : ''}
                    ${isNotice ? field('ย่อหน้าหลังตาราง (เว้น 1 บรรทัดระหว่างย่อหน้า)', 'body', 'textarea', 'span-2') : ''}
                    ${isNotice && st.common.showPrice ? field('หมายเหตุใต้ตาราง', 'priceRemark', 'text', 'span-2') : ''}
                    ${field('ย่อหน้าปิดท้าย', 'closing', 'textarea', 'span-2')}
                    ${field('ชื่อผู้ลงนาม', 'signName', 'text', 'span-2')}
                    ${field('ตำแหน่งผู้ลงนาม', 'signPos', 'textarea', 'span-2')}
                    ${field('ส่วนงานท้ายหนังสือ', 'footer', 'textarea', 'span-2')}
                    ${field('พิมพ์โลโก้ (ปิดไว้ถ้าใช้กระดาษหัวจดหมาย)', 'printLogo', 'checkbox')}
                    ${field('พิมพ์ที่อยู่สำนักงาน', 'printOffice', 'checkbox')}
                    ${field('ที่อยู่หัวหนังสือ', 'office', 'textarea')}
                    ${field('เลขที่หนังสือ (ส่วนหน้า)', 'prefix')}
                    ${field('ใช้ตัวเลขไทย', 'thaiDigits', 'checkbox', 'span-2')}
                </div>
            </details>`;
        bindEditor();
        TRUI.showPage('letter-page');
        renderPreview();
    }

    function bindEditor() {
        const ed = $('letter-page').querySelector('.lt-editor');
        ed.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
            st.common[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
            if (el.dataset.k === 'showPrice') { renderEditor(); return; }
            renderPreview();
        }));
        ed.querySelectorAll('[data-l]').forEach(el => el.addEventListener('input', () => {
            st.letters[0][el.dataset.l] = el.value; renderPreview();
        }));
        ed.querySelectorAll('[data-row]').forEach(el => el.addEventListener('input', () => {
            const r = st.letters[0].rows[Number(el.dataset.row)];
            r[el.dataset.rk] = el.type === 'checkbox' ? el.checked : el.value;
            renderPreview();
        }));
        ed.querySelectorAll('[data-cost]').forEach(el => el.addEventListener('input', () => {
            const x = st.letters[0].costs[Number(el.dataset.cost)];
            x[el.dataset.ck] = el.dataset.ck === 'amount' ? Number(el.value) || 0 : el.value;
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

    // ---------- พิมพ์ + บันทึกว่าออกหนังสือแล้ว ----------
    function rememberSettings() {
        const s = st.settings, c = st.common, p = s[st.type];
        s.office = c.office; s.prefix = c.prefix; s.thaiDigits = !!c.thaiDigits;
        s.printLogo = !!c.printLogo; s.printOffice = !!c.printOffice;
        ['subject', 'attachments', 'intro', 'body', 'closing', 'signName', 'signPos', 'footer', 'priceRemark'].forEach(k => {
            if (k in p) p[k] = c[k];
        });
        if (st.type === 'notice') {
            p.showPrice = !!c.showPrice;
            st.letters.forEach(L => L.rows.forEach(r => {
                const tr = TRUI.find(r.id);
                if (r.price && tr && tr.kva) s.prices[String(tr.kva)] = Number(r.price);
            }));
        } else {
            const L = st.letters[0];
            if (L.kva && L.costs.length === 1) s.prices[String(L.kva)] = Number(L.costs[0].amount) || s.prices[String(L.kva)];
        }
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
                        if (tr) await TRUI.save(Object.assign({}, tr, { noticeSentAt: today, noticeNo: no }));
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
        rememberSettings();
        // หนังสือแจ้งค่าใช้จ่าย: ใส่แบบฟอร์มบันทึกผลลง #print-container (แสดงเฉพาะตอนพิมพ์ ต่อจากหนังสือ)
        const pc = $('print-container');
        if (pc) {
            pc.innerHTML = (st.type === 'completion' && st.common.attachForm && st.formHtml) ? st.formHtml : '';
            const clear = () => { pc.innerHTML = ''; window.removeEventListener('afterprint', clear); };
            window.addEventListener('afterprint', clear);
        }
        // เรียก window.print() ทันทีในจังหวะกดปุ่ม (iOS จะหน่วงหน้าต่างพิมพ์ถ้ามี await คั่น)
        // ตอนพิมพ์ CSS จะแสดงเฉพาะแผ่นหนังสือใน #letter-page (หน้าอื่นถูกซ่อนอยู่แล้ว)
        try { window.print(); } catch (e) { alert('เปิดหน้าต่างพิมพ์ไม่สำเร็จ'); }
        logIssued();
    }

    function close() {
        if (window.TRUI) TRUI.backHome();
    }

    window.addEventListener('resize', () => {
        const p = $('letter-page');
        if (p && p.style.display === 'block') fitPreview();
    });

    window.TRLetters = { openNotice, openNoticeBulk, openCompletion, printLetters, addCost, removeCost, close, bahtText, _td: td };
})();
