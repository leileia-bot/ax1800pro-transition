/* Bootdeck — shell interactions shared by every page (theme toggle, mobile drawer). */
(function () {
	'use strict';

	var root = document.documentElement;
	var THEME_KEY = 'bd.theme';
	var ORDER = [ 'dark', 'light', 'auto' ];
	var LABELS = { dark: '深色', light: '浅色', auto: '跟随系统' };
	var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

	function stored() {
		var v = null;
		try { v = window.localStorage.getItem(THEME_KEY); } catch (e) {}
		return ORDER.indexOf(v) >= 0 ? v : 'dark';
	}

	function resolved(pref) {
		if (pref === 'auto') return (media && media.matches) ? 'light' : 'dark';
		return pref === 'light' ? 'light' : 'dark';
	}

	function paint(pref) {
		var mode = resolved(pref);
		root.setAttribute('data-bd-theme', pref);
		root.setAttribute('data-bd-mode', mode);
		root.setAttribute('data-darkmode', mode === 'dark' ? 'true' : 'false');
		var meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute('content', mode === 'dark' ? '#071017' : '#eef4f7');
		Array.prototype.forEach.call(document.querySelectorAll('[data-bd-theme-toggle]'), function (btn) {
			var label = '外观：' + LABELS[pref] + '（点击切换）';
			btn.setAttribute('title', label);
			btn.setAttribute('aria-label', label);
			btn.setAttribute('data-current', pref);
		});
	}

	function setTheme(pref) {
		if (ORDER.indexOf(pref) < 0) pref = 'dark';
		try { window.localStorage.setItem(THEME_KEY, pref); } catch (e) {}
		paint(pref);
	}

	function cycleTheme() {
		var cur = stored();
		setTheme(ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length]);
	}

	function bindTheme() {
		paint(stored());
		document.addEventListener('click', function (ev) {
			var btn = ev.target && ev.target.closest ? ev.target.closest('[data-bd-theme-toggle]') : null;
			if (btn) { ev.preventDefault(); cycleTheme(); }
		});
		if (media) {
			var onChange = function () { if (stored() === 'auto') paint('auto'); };
			if (media.addEventListener) media.addEventListener('change', onChange);
			else if (media.addListener) media.addListener(onChange);
		}
	}

	function setDrawer(open) {
		if (open) root.classList.add('bd-nav-open');
		else root.classList.remove('bd-nav-open');
		var btn = document.getElementById('bd-menu-btn');
		if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
	}

	function bindDrawer() {
		document.addEventListener('click', function (ev) {
			var t = ev.target;
			if (!t || !t.closest) return;
			if (t.closest('#bd-menu-btn')) { setDrawer(!root.classList.contains('bd-nav-open')); return; }
			if (t.closest('#bd-drawer-close') || t.closest('#bd-scrim')) { setDrawer(false); return; }
			if (t.closest('#bd-nav a')) { setDrawer(false); }
		});
		document.addEventListener('keydown', function (ev) {
			if (ev.key === 'Escape' && root.classList.contains('bd-nav-open')) setDrawer(false);
		});
	}

	function bindBottomNav() {
		var path = (window.location && window.location.pathname) || '';
		var links = Array.prototype.slice.call(document.querySelectorAll('.bd-mobile-nav a'));
		var matched = false;
		links.forEach(function (a) {
			var target = a.getAttribute('data-match') || '';
			if (target && path.indexOf(target) >= 0) { a.classList.add('active'); matched = true; }
		});
		if (!matched && links.length && /(^|\/)cgi-bin\/luci\/?(admin)?\/?$/.test(path)) links[0].classList.add('active');
	}

	function rewriteLoading(rootNode) {
		if (!rootNode || !rootNode.querySelectorAll) return;
		var isFw = /fwinstaller/.test((window.location && (window.location.pathname + window.location.hash)) || '');
		var nodes = rootNode.querySelectorAll ? rootNode.querySelectorAll(rootNode.id === 'view' ? '.spinning' : '#view .spinning') : [];
		Array.prototype.forEach.call(nodes, function (el) {
			var txt = (el.textContent || '').trim();
			if (/加载视图|Loading view/i.test(txt)) {
				el.textContent = isFw ? '正在读取固件安装器…' : '正在读取页面内容…';
			}
		});
	}

	function bindLoadingText() {
		rewriteLoading(document);
		if (!window.MutationObserver) return;
		var view = document.getElementById('view') || document.body;
		if (!view) return;
		new MutationObserver(function () { rewriteLoading(view); }).observe(view, { childList: true, subtree: true, characterData: true });
	}

	function enhanceProgressbars(rootNode) {
		if (!rootNode || !rootNode.querySelectorAll) return;
		var bars = rootNode.querySelectorAll('#maincontent .cbi-progressbar[title]');
		Array.prototype.forEach.call(bars, function (bar) {
			var txt = (bar.getAttribute('title') || '').trim();
			if (!txt) return;
			var parent = bar.parentNode;
			if (!parent) return;
			if (parent.classList) parent.classList.add('bd-progress-cell');
			var next = bar.nextElementSibling;
			if (next && next.classList && next.classList.contains('bd-progress-text')) {
				if (next.textContent !== txt) next.textContent = txt;
				return;
			}
			var span = document.createElement('div');
			span.className = 'bd-progress-text';
			span.textContent = txt;
			parent.insertBefore(span, bar.nextSibling);
		});
	}

	function bindProgressText() {
		enhanceProgressbars(document);
		if (!window.MutationObserver) return;
		var view = document.getElementById('view') || document.body;
		if (!view) return;
		var pending = false;
		new MutationObserver(function () {
			if (pending) return;
			pending = true;
			(window.requestAnimationFrame || function (fn) { setTimeout(fn, 30); })(function () {
				pending = false;
				enhanceProgressbars(document);
			});
		}).observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: [ 'title' ] });
	}

	function isFlashPage() {
		var path = (window.location && window.location.pathname) || '';
		return /\/admin\/system\/flash(?:\/|$)/.test(path);
	}

	function lockFlashSection(sec, title) {
		if (!sec || sec.getAttribute('data-bd-flash-lock') === '1') return;
		sec.setAttribute('data-bd-flash-lock', '1');
		sec.textContent = '';
		var h = document.createElement('h3');
		h.textContent = title || '更新固件';
		sec.appendChild(h);
		var box = document.createElement('div');
		box.className = 'bd-flash-lock-notice';
		var msg = document.createElement('p');
		msg.textContent = '已禁用标准固件更新入口。如要更新过渡固件请在 U-Boot 内更新，更新普通固件请在固件安装器内更新。';
		box.appendChild(msg);
		var path = (window.location && window.location.pathname) || '';
		var idx = path.indexOf('/admin/system/flash');
		var base = idx >= 0 ? path.slice(0, idx) : '';
		var link = document.createElement('a');
		link.className = 'btn cbi-button cbi-button-action important';
		link.href = base + '/admin/services/fwinstaller';
		link.textContent = '前往固件安装器';
		box.appendChild(link);
		sec.appendChild(box);
	}

	function guardFlashPage() {
		if (!isFlashPage()) return;
		var view = document.getElementById('view') || document.body;
		if (!view || !view.querySelectorAll) return;
		var heads = view.querySelectorAll('.cbi-section > h3');
		Array.prototype.forEach.call(heads, function (h) {
			var txt = (h.textContent || '').trim();
			if (/^(更新固件|Flash new firmware image)$/i.test(txt)) {
				var sec = h.parentElement;
				if (sec && sec.classList && sec.classList.contains('cbi-section')) lockFlashSection(sec, txt);
			}
		});
		var btns = view.querySelectorAll('button, input[type="button"], input[type="submit"]');
		Array.prototype.forEach.call(btns, function (btn) {
			var txt = (btn.textContent || btn.value || '').trim();
			var ident = (btn.id || '') + ' ' + (btn.name || '') + ' ' + (btn.getAttribute('data-field') || '');
			if (/刷写固件|Flash image/i.test(txt) || /sysupgrade/i.test(ident)) {
				var sec = btn.closest ? btn.closest('.cbi-section') : null;
				lockFlashSection(sec, '更新固件');
			}
		});
	}

	function bindFlashGuard() {
		if (!isFlashPage()) return;
		guardFlashPage();
		if (!window.MutationObserver) return;
		var view = document.getElementById('view') || document.body;
		if (!view) return;
		var pending = false;
		new MutationObserver(function () {
			if (pending) return;
			pending = true;
			(window.requestAnimationFrame || function (fn) { setTimeout(fn, 30); })(function () {
				pending = false;
				guardFlashPage();
			});
		}).observe(view, { childList: true, subtree: true });
	}

	function start() {
		bindTheme();
		bindDrawer();
		bindBottomNav();
		bindLoadingText();
		bindProgressText();
		bindFlashGuard();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
	else start();

	window.Bootdeck = { setTheme: setTheme, theme: stored, resolved: function () { return resolved(stored()); } };
})();