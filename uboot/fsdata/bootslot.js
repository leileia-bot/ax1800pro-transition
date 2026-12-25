(function () {
    'use strict';

    var UPLOAD_PAGES = {
        firmware: 1, uboot: 1, art: 1, cdt: 1, ptable: 1,
        simg: 1, initramfs: 1, mibib: 1
    };

    function getPage() {
        return (document.body && document.body.getAttribute('data-page')) || '';
    }

    function slotName(slot) {
        return slot === 1 ? '槽 B（p17）' : '槽 A（p16）';
    }

    function setMessage(text, isError) {
        var el = document.getElementById('uboot-slot-msg');
        if (!el) return;
        el.textContent = text;
        el.classList.toggle('is-error', !!isError);
    }

    function applySlotUI(slot) {
        var current = document.getElementById('uboot-slot-current');
        if (current) current.textContent = slotName(slot);

        [0, 1].forEach(function (i) {
            var btn = document.getElementById('uboot-boot-' + i);
            if (!btn) return;
            var active = i === slot;
            btn.classList.toggle('is-current', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            var tag = btn.querySelector('[data-slot-tag]');
            if (tag) tag.textContent = active ? '当前启动' : '下次从此启动';
        });

        var sel = document.getElementById('uboot-target-slot');
        if (sel && !sel.getAttribute('data-touched'))
            sel.value = String(slot);
    }

    function refreshSlot() {
        var current = document.getElementById('uboot-slot-current');
        return fetch('/bootslot', { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (!j || j.status !== 'success') {
                    if (current) current.textContent = '不可读（BOOTCONFIG 不可用）';
                    return;
                }
                var slot = j.slot === 1 ? 1 : 0;
                applySlotUI(slot);
            })
            .catch(function () {
                if (current) current.textContent = '读取失败';
            });
    }

    function chooseSlot(slot) {
        if (!confirm('确认切换到 ' + slotName(slot) + ' 作为下次启动槽？\n只修改 U-Boot 启动配置，重启后生效。'))
            return;

        setMessage('正在写入启动配置...', false);
        var fd = new FormData();
        fd.append('slot', String(slot));
        fetch('/bootslot', { method: 'POST', body: fd })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (j && j.status === 'success') {
                    applySlotUI(slot);
                    setMessage('已设置：下次从 ' + slotName(slot) + ' 启动', false);
                } else {
                    setMessage('写入失败：' + ((j && j.info && j.info.type) || '未知错误'), true);
                }
            })
            .catch(function (e) {
                setMessage('写入失败：' + e, true);
            });
    }

    function ensureTopbar() {
        if (document.querySelector('.uboot-topbar'))
            return true;

        var main = document.querySelector('.main');
        if (!main)
            return false;

        var bar = document.createElement('div');
        bar.className = 'uboot-topbar';
        bar.innerHTML =
            '<span class="uboot-brand-mark">UB</span>' +
            '<div class="uboot-topbar-text">' +
                '<strong>AX1800 Pro</strong>' +
                '<span>U-Boot Web Failsafe</span>' +
            '</div>' +
            '<div class="uboot-topbar-right"><span class="uboot-online-dot"></span>Web Failsafe</div>';
        main.insertBefore(bar, main.firstChild);
        return true;
    }

    function makeCard(isFirmwarePage) {
        var wrap = document.createElement('div');
        wrap.className = 'card-main-section';
        wrap.id = 'uboot-slot-card';

        var html = '';
        html += '<div class="card-main-inner">';
        html += '<div class="uboot-slot-head">';
        html += '<div class="uboot-slot-heading">';
        html += '<span class="uboot-eyebrow">DUAL BOOT CONTROL</span>';
        html += '<h3>U-Boot 双启动</h3>';
        html += '</div>';
        html += '<span class="uboot-current-chip">当前启动槽 <strong id="uboot-slot-current">读取中...</strong></span>';
        html += '</div>';

        html += '<p class="uboot-slot-desc">槽 A（p16 内核 + p18 rootfs）给普通 OpenWrt / ImmortalWrt / IMWrt；槽 B（p17 内核 + p27 rootfs_1）专供过渡固件。切换只修改 U-Boot 启动配置，重启后生效。</p>';

        html += '<div class="uboot-slot-grid">';
        html += '<button type="button" class="uboot-slot-option" id="uboot-boot-0" data-slot="0">';
        html += '<span class="uboot-slot-top"><span class="uboot-slot-badge">槽 A</span><span class="uboot-slot-tag" data-slot-tag>下次从此启动</span></span>';
        html += '<span class="uboot-slot-title">p16 内核 + p18 rootfs</span>';
        html += '<span class="uboot-slot-meta">普通固件 / IMWrt</span>';
        html += '</button>';
        html += '<button type="button" class="uboot-slot-option" id="uboot-boot-1" data-slot="1">';
        html += '<span class="uboot-slot-top"><span class="uboot-slot-badge">槽 B</span><span class="uboot-slot-tag" data-slot-tag>下次从此启动</span></span>';
        html += '<span class="uboot-slot-title">p17 内核 + p27 rootfs_1</span>';
        html += '<span class="uboot-slot-meta">过渡固件专用</span>';
        html += '</button>';
        html += '</div>';

        if (isFirmwarePage) {
            html += '<div class="uboot-target-row">';
            html += '<label for="uboot-target-slot">刷写目标</label>';
            html += '<select id="uboot-target-slot">';
            html += '<option value="0">槽 A — 0:HLOS / rootfs（p16 + p18，普通固件 / IMWrt）</option>';
            html += '<option value="1">槽 B — 0:HLOS_1 / rootfs_1（p17 + p27，过渡固件）</option>';
            html += '</select>';
            html += '</div>';
            html += '<p class="uboot-slot-note">槽 A 写入 p16 + p18，用于普通固件 / IMWrt；槽 B 写入 p17 + p27，仅用于过渡固件。普通固件误选槽 B 会覆盖过渡固件；刷写成功后所选槽会自动设为下次启动项。</p>';
        }

        html += '<p id="uboot-slot-msg" class="uboot-slot-msg"></p>';
        html += '</div>';
        wrap.innerHTML = html;

        wrap.querySelector('#uboot-boot-0').addEventListener('click', function () { chooseSlot(0); });
        wrap.querySelector('#uboot-boot-1').addEventListener('click', function () { chooseSlot(1); });

        var sel = wrap.querySelector('#uboot-target-slot');
        if (sel) {
            sel.addEventListener('change', function () {
                sel.setAttribute('data-touched', '1');
            });
        }

        return wrap;
    }

    function ensureCard() {
        var page = getPage();
        if (page !== 'firmware' && page !== 'sysinfo')
            return true;

        if (document.getElementById('uboot-slot-card'))
            return true;

        var mount = document.getElementById('m');
        if (!mount)
            return false;

        var isFirmwarePage = page === 'firmware';
        var card = makeCard(isFirmwarePage);
        var anchor = isFirmwarePage ? document.getElementById('upload-container')
                                    : document.getElementById('partitions_info');
        if (anchor && anchor.parentNode)
            anchor.parentNode.insertBefore(card, anchor);
        else
            mount.insertBefore(card, mount.firstChild);

        return true;
    }

    var initAttempts = 0;

    function init() {
        if (initAttempts++ > 80)
            return;

        var page = getPage();

        /* Upload pages are re-rendered by FileUploadComponent; wait for it first. */
        if (UPLOAD_PAGES[page] && !document.getElementById('upload-container')) {
            setTimeout(init, 80);
            return;
        }

        if (!ensureTopbar()) {
            setTimeout(init, 100);
            return;
        }

        if (page !== 'firmware' && page !== 'sysinfo')
            return;

        if (!ensureCard()) {
            setTimeout(init, 120);
            return;
        }
        refreshSlot();
    }

    (function hookXHR() {
        var proto = XMLHttpRequest.prototype;
        if (proto.__ubootSlotHooked)
            return;
        proto.__ubootSlotHooked = true;

        var origOpen = proto.open;
        proto.open = function (method, url) {
            this.__ubootSlotUrl = url;
            return origOpen.apply(this, arguments);
        };

        var origSend = proto.send;
        proto.send = function (body) {
            try {
                if (this.__ubootSlotUrl === '/upload' && body instanceof FormData) {
                    var sel = document.getElementById('uboot-target-slot');
                    if (sel)
                        body.append('slot', sel.value);
                }
                if (this.__ubootSlotUrl === '/result' && !this.__ubootSlotHookedResult) {
                    this.__ubootSlotHookedResult = true;
                    this.addEventListener('load', function () {
                        setTimeout(refreshSlot, 300);
                    });
                }
            } catch (e) {
                /* no-op */
            }
            return origSend.apply(this, arguments);
        };
    })();

    if (document.readyState === 'complete')
        setTimeout(init, 50);
    else
        window.addEventListener('load', function () { setTimeout(init, 50); });
})();