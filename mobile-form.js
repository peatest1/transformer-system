// ===== ฟอร์มบันทึกบนมือถือ: ตารางหัวข้อ 2-4 → การ์ดทีละรายการ (ไม่ต้องเลื่อนซ้าย-ขวา) =====
// ย้ายช่องกรอกตัวจริง (id เดิม) เข้าไปในการ์ด → บันทึก/โหลด/พิมพ์ทำงานเหมือนเดิม
// จอกว้าง (PC) ย้ายกลับเข้าตารางตามเดิม
(function () {
    'use strict';
    const MQ = window.matchMedia('(max-width: 700px)');
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isNote = el => el.tagName === 'INPUT' && (/^fix-|-rem$/.test(el.id) || /หมายเหตุ|การแก้ไข/.test(el.placeholder || ''));
    let built = [];      // { wrap, mob, moves: [{el, home}] }
    let mobileOn = false;

    function splitLabel(text) {
        const s = String(text || '').replace(/\s+/g, ' ').trim();
        const m = s.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
        let title = m ? m[1] : s, std = m ? m[2] : '';
        title = title.replace(/^ตรวจสอบ/, '').replace(/^วัด/, '').trim() || title;
        return { title, std };
    }
    const unitOf = (std, title) => /MΩ/.test(std) ? 'MΩ' : /kv/i.test(std) ? 'kV' : /\(Ω\)|Ω/.test(title) ? 'Ω' : '';

    // อ่านตารางเป็นรายการ: [{group, label, controls:[el]}]
    function parse(grid) {
        const cells = Array.from(grid.children).filter(c => !c.classList.contains('table-header'));
        const rows = [];
        let cur = null;
        cells.forEach(c => {
            const ctrl = c.querySelector('input, select, textarea');
            if (ctrl) { if (cur) cur.controls.push(ctrl); return; }
            if (!cur || cur.controls.length) { cur = { texts: [], controls: [] }; rows.push(cur); }
            cur.texts.push(c);
        });
        let group = '';
        const span = c => c.classList.contains('span-2');
        return rows.filter(r => r.controls.length).map(r => {
            let labelCell;
            if (r.texts.length >= 2) {
                const g = r.texts[0].textContent.trim();
                if (g) group = g;
                labelCell = r.texts[r.texts.length - 1];
            } else {
                labelCell = r.texts[0];
                if (labelCell && span(labelCell)) group = '';
            }
            return { group, label: labelCell ? labelCell.textContent : '', controls: r.controls };
        });
    }

    function build(wrap) {
        const grid = wrap.querySelector('.grid-table, .grid-table-4');
        if (!grid) return null;
        const items = parse(grid);
        if (!items.length) return null;
        const mob = document.createElement('div');
        mob.className = 'mf-list';
        let lastGroup = null;
        const moves = [];
        // กลุ่มที่มีรายการเดียว (เช่น ขั้วต่อสายดิน → ต่อแน่น) แสดงเป็นการ์ดเดียว: ชื่อกลุ่ม + รายการเป็นบรรทัดรอง
        const count = {};
        items.forEach(it => { if (it.group) count[it.group] = (count[it.group] || 0) + 1; });
        items.forEach(it => {
            if (it.group && count[it.group] === 1) { it.label = it.group + ' (' + it.label.trim() + ')'; it.group = ''; }
        });
        items.forEach(it => {
            if (it.group !== lastGroup) {
                if (it.group) mob.insertAdjacentHTML('beforeend', `<div class="mf-grp">${esc(it.group)}</div>`);
                lastGroup = it.group;
            }
            const { title, std } = splitLabel(it.label);
            const card = document.createElement('div');
            card.className = 'mf-item';
            card.innerHTML = `<div class="mf-t">${esc(title)}</div>${std ? `<div class="mf-std">${esc(std)}</div>` : ''}
                <div class="mf-line"></div><div class="mf-note"></div>`;
            const line = card.querySelector('.mf-line'), noteBox = card.querySelector('.mf-note');
            const sel = it.controls.find(c => c.tagName === 'SELECT');
            const note = it.controls.find(isNote);
            const values = it.controls.filter(c => c !== sel && c !== note);
            values.forEach(v => {
                moves.push({ el: v, home: v.parentNode, next: v.nextSibling });
                line.appendChild(v);
                const u = unitOf(std, title);
                if (u) line.insertAdjacentHTML('beforeend', `<span class="mf-unit">${u}</span>`);
            });
            if (sel) {
                moves.push({ el: sel, home: sel.parentNode, next: sel.nextSibling });
                const seg = document.createElement('div');
                seg.className = 'mf-seg' + (values.length ? '' : ' mf-seg-full');
                seg.setAttribute('role', 'radiogroup');
                Array.from(sel.options).forEach((o, i) => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.textContent = o.value === 'ต่ำกว่ามาตรฐาน' && values.length ? 'ต่ำกว่า' : o.textContent;
                    b.dataset.v = o.value;
                    b.dataset.bad = i > 0 ? '1' : '';
                    b.addEventListener('click', () => {
                        sel.value = o.value;
                        sel.dispatchEvent(new Event('change', { bubbles: true }));
                        sync(card);
                        if (i > 0 && note && !note.value.trim()) setTimeout(() => note.focus(), 30);
                    });
                    seg.appendChild(b);
                });
                line.appendChild(seg);
                line.appendChild(sel);             // ซ่อนไว้ (ยังอยู่ในฟอร์ม → บันทึกได้)
                sel.classList.add('mf-hidden-sel');
            }
            if (note) {
                moves.push({ el: note, home: note.parentNode, next: note.nextSibling });
                noteBox.appendChild(note);
                const add = document.createElement('button');
                add.type = 'button'; add.className = 'mf-add'; add.textContent = '+ ' + (note.placeholder || 'หมายเหตุ');
                add.addEventListener('click', () => { card.dataset.open = '1'; sync(card); note.focus(); });
                card.appendChild(add);
            }
            card._sel = sel; card._note = note;
            mob.appendChild(card);
        });
        wrap.parentNode.insertBefore(mob, wrap.nextSibling);
        return { wrap, mob, moves };
    }

    function sync(card) {
        const sel = card._sel, note = card._note;
        if (sel) card.querySelectorAll('.mf-seg button').forEach(b => {
            const on = b.dataset.v === sel.value;
            b.classList.toggle('on', on && !b.dataset.bad);
            b.classList.toggle('onbad', on && !!b.dataset.bad);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (note) {
            const bad = sel && sel.selectedIndex > 0;
            const show = bad || note.value.trim() || card.dataset.open === '1' || document.activeElement === note;
            card.classList.toggle('mf-show-note', !!show);
            card.classList.toggle('mf-bad', !!bad);
        }
    }
    const syncAll = () => built.forEach(b => b.mob.querySelectorAll('.mf-item').forEach(sync));

    function toMobile() {
        if (mobileOn) return;
        if (!built.length) {
            built = Array.from(document.querySelectorAll('#step-1 .table-scroll-wrapper')).map(build).filter(Boolean);
        } else {
            // ย้ายเข้าการ์ดอีกรอบ (เคยย้ายกลับตอนขยายจอ)
            built.forEach(b => { b.mob.innerHTML = ''; b.mob.remove(); });
            built.forEach(b => b.moves.forEach(m => m.el.classList.remove('mf-hidden-sel')));
            built = Array.from(document.querySelectorAll('#step-1 .table-scroll-wrapper')).map(build).filter(Boolean);
        }
        built.forEach(b => { b.wrap.style.display = 'none'; });
        mobileOn = true;
        syncAll();
    }
    function toDesktop() {
        if (!mobileOn) return;
        built.forEach(b => {
            b.moves.slice().reverse().forEach(m => { m.home.insertBefore(m.el, m.next && m.next.parentNode === m.home ? m.next : null); m.el.classList.remove('mf-hidden-sel'); });
            b.mob.style.display = 'none';
            b.wrap.style.display = '';
        });
        mobileOn = false;
    }
    const apply = () => (MQ.matches ? toMobile() : toDesktop());

    function init() {
        apply();
        if (MQ.addEventListener) MQ.addEventListener('change', apply); else MQ.addListener(apply);
        // ค่าที่ระบบเติมให้ (โหลดบันทึกเก่า / ล้างฟอร์ม) ไม่ส่ง event → อัปเดตปุ่มเป็นระยะ ตอนหน้าฟอร์มเปิดอยู่
        setInterval(() => {
            if (!mobileOn) return;
            const fp = document.getElementById('form-page');
            if (fp && fp.style.display !== 'none') syncAll();
        }, 600);
        document.addEventListener('focusout', e => { if (mobileOn && e.target.closest && e.target.closest('.mf-item')) setTimeout(syncAll, 0); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    window.TRMobileForm = { refresh: syncAll };
})();
