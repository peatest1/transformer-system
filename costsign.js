// ===== ข้อความส่วนลงนาม ในหน้า "รายละเอียดการคิดค่าใช้จ่าย" (พิมพ์ต่อท้ายบันทึกผล) =====
// แก้ได้จากปุ่มในหน้าคิดค่าใช้จ่าย เก็บใน Firestore (transformers/_config_costsign) ใช้ร่วมกันทุกเครื่อง
(function () {
    'use strict';
    const CONFIG_ID = '_config_costsign';
    const DEFAULTS = {
        title: 'รายละเอียดการคิดค่าใช้จ่ายในการตรวจสอบและบำรุงรักษาหม้อแปลงของ กฟส.เบตง',
        leftRole: 'ผู้คิดค่าบริการ',
        b1Head: 'เรียน ผจก.กฟส.เบตง\nเพื่อโปรดอนุมัติเรียกเก็บค่าใช้จ่ายฯ ต่อไป',
        b1Name: '', b1Pos: '',
        b2Head: 'ผบส., ผบร.\nอนุมัติและดำเนินการในส่วนเกี่ยวข้องต่อไป',
        b2Name: '', b2Pos: ''
    };
    const FIELDS = [
        ['title', 'หัวเรื่องหน้าค่าใช้จ่าย', 'text'],
        ['leftRole', 'ฝั่งซ้าย: คำต่อท้าย "ลงชื่อ ......"', 'text'],
        ['b1Head', 'ฝั่งขวา ช่องที่ 1: ข้อความ (Enter = ขึ้นบรรทัดใหม่)', 'area'],
        ['b1Name', 'ช่องที่ 1: ชื่อผู้ลงนาม (เว้นว่าง = เส้นจุด)', 'text'],
        ['b1Pos', 'ช่องที่ 1: ตำแหน่ง (เว้นว่าง = เส้นจุด)', 'text'],
        ['b2Head', 'ฝั่งขวา ช่องที่ 2: ข้อความ (ลบให้ว่าง = ไม่พิมพ์ช่องนี้)', 'area'],
        ['b2Name', 'ช่องที่ 2: ชื่อผู้ลงนาม (เว้นว่าง = เส้นจุด)', 'text'],
        ['b2Pos', 'ช่องที่ 2: ตำแหน่ง (เว้นว่าง = เส้นจุด)', 'text']
    ];
    const LS_KEY = 'pea_costsign_v1';
    let cur = Object.assign({}, DEFAULTS);
    try { Object.assign(cur, JSON.parse(localStorage.getItem(LS_KEY) || '{}')); } catch (e) { /* ignore */ }
    let loaded = null;

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const br = s => esc(String(s || '').trim()).replace(/\n/g, '<br>');

    function load() {
        if (loaded) return loaded;
        loaded = (async () => {
            if (!window.TRUI || !TRUI.getConfig) return cur;
            const doc = await TRUI.getConfig(CONFIG_ID);
            if (doc && doc.data) {
                cur = Object.assign({}, DEFAULTS, doc.data);
                try { localStorage.setItem(LS_KEY, JSON.stringify(cur)); } catch (e) { /* ignore */ }
            }
            return cur;
        })().catch(() => cur);
        return loaded;
    }

    const dots = w => `<span class="p-dotted" style="min-width:${w}px;"></span>`;
    function block(head, name, pos, top) {
        if (!String(head || '').trim()) return '';
        return `
            <div style="margin-top:${top}px;">${br(head)}</div>
            <div style="margin-top:25px;">ลงชื่อ ${dots(130)}</div>
            <div>( ${String(name || '').trim() ? esc(name.trim()) : dots(130)} )</div>
            <div>ตำแหน่ง ${String(pos || '').trim() ? esc(pos.trim()) : dots(130)}</div>`;
    }
    // ส่วนลงนามทั้งแถว (accountant = ชื่อ/ตำแหน่งผู้คิดค่าบริการจากฟอร์ม)
    function signHtml(accName, accPos) {
        const c = cur;
        return `
                <div style="display:flex; justify-content:space-between; margin-top:25px; font-size:14pt;">
                    <div class="print-signature-box" style="text-align:center; width:48%; min-width:140px;">
                        <div style="margin-bottom:5px;">ลงชื่อ ${dots(110)} ${esc(c.leftRole)}</div>
                        <div>(${accName ? esc(accName) : '....................................'})</div>
                        <div>${esc(accPos || '')}</div>
                    </div>
                    <div style="text-align:center; width:42%;">
                        ${block(c.b1Head, c.b1Name, c.b1Pos, 0)}
                        ${block(c.b2Head, c.b2Name, c.b2Pos, 20)}
                    </div>
                </div>`;
    }

    async function edit() {
        await Promise.race([load(), new Promise(r => setTimeout(r, 3000))]);
        let m = document.getElementById('cs-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'cs-modal';
            m.className = 'tr-modal';
            m.setAttribute('role', 'dialog');
            m.setAttribute('aria-modal', 'true');
            m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
            document.body.appendChild(m);
        }
        m.innerHTML = `<div class="tr-modal-box">
            <div class="tr-modal-head"><h3>ข้อความส่วนลงนาม — หน้าค่าใช้จ่าย</h3>
                <button type="button" class="tr-modal-x" aria-label="ปิด">✕</button></div>
            <div class="tr-modal-body">
                <p class="tr-muted" style="margin:0 0 .6rem">ใช้ร่วมกันทุกเครื่อง มีผลกับการพิมพ์ครั้งถัดไป (ชื่อ/ตำแหน่งผู้คิดค่าบริการ แก้ที่ช่องในฟอร์ม)</p>
                <form class="tr-edit-grid cs-form">
                    ${FIELDS.map(([k, label, type]) => `<label class="span-2">${esc(label)}
                        ${type === 'area' ? `<textarea name="${k}" rows="3">${esc(cur[k])}</textarea>` : `<input name="${k}" type="text" value="${esc(cur[k])}">`}
                    </label>`).join('')}
                </form>
            </div>
            <div class="tr-modal-foot">
                <button type="button" class="tr-btn tr-btn-ghost cs-reset" style="margin-right:auto">คืนค่าเดิม</button>
                <button type="button" class="tr-btn tr-btn-ghost cs-cancel">ยกเลิก</button>
                <button type="button" class="tr-btn tr-btn-primary cs-save">บันทึก</button>
            </div></div>`;
        const form = m.querySelector('.cs-form');
        const hide = () => m.classList.remove('show');
        m.querySelector('.tr-modal-x').onclick = hide;
        m.querySelector('.cs-cancel').onclick = hide;
        m.querySelector('.cs-reset').onclick = () => FIELDS.forEach(([k]) => { form.elements[k].value = DEFAULTS[k]; });
        m.querySelector('.cs-save').onclick = async () => {
            const data = {};
            FIELDS.forEach(([k]) => { data[k] = form.elements[k].value; });
            const btn = m.querySelector('.cs-save');
            btn.disabled = true; btn.textContent = 'กำลังบันทึก...';
            try {
                await TRUI.setConfig(CONFIG_ID, { data });
                cur = Object.assign({}, DEFAULTS, data);
                try { localStorage.setItem(LS_KEY, JSON.stringify(cur)); } catch (e) { /* ignore */ }
                hide();
                if (TRUI.toast) TRUI.toast('บันทึกข้อความส่วนลงนามแล้ว');
            } catch (e) {
                alert('บันทึกไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
            } finally { btn.disabled = false; btn.textContent = 'บันทึก'; }
        };
        m.classList.add('show');
    }

    window.TRCostSign = { load, signHtml, title: () => cur.title, edit };
    // โหลดไว้ล่วงหน้า (ตอนพิมพ์จะได้ไม่ต้องรอ)
    const start = () => setTimeout(load, 2500);
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
