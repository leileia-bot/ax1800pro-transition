'use strict';
'require baseclass';
'require ui';
'require fs';

/*
 * Bootdeck — navigation shell.
 *
 * Renders the dark recovery rail (desktop) / drawer (mobile), the page tab bar,
 * the breadcrumb category and a live boot-slot chip from fwinstaller status.
 * Data comes from ui.menu (ACL filtered) and fs.exec; all text is inserted as
 * text nodes, all links via L.url().
 */

var SVGNS = 'http://www.w3.org/2000/svg';

var ICONS = {
	status: [ [ 'path', { d: 'M3 12h3.2l2.3-6 4.8 12 2.4-6H21' } ] ],
	system: [ [ 'rect', { x: '6', y: '6', width: '12', height: '12', rx: '2' } ], [ 'rect', { x: '9.5', y: '9.5', width: '5', height: '5', rx: '.7' } ], [ 'path', { d: 'M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3' } ] ],
	services: [ [ 'rect', { x: '4', y: '4', width: '6.5', height: '6.5', rx: '1.5' } ], [ 'rect', { x: '13.5', y: '4', width: '6.5', height: '6.5', rx: '1.5' } ], [ 'rect', { x: '4', y: '13.5', width: '6.5', height: '6.5', rx: '1.5' } ], [ 'path', { d: 'M16.75 13.5v6.5M13.5 16.75h6.5' } ] ],
	network: [ [ 'rect', { x: '9', y: '3', width: '6', height: '5', rx: '1' } ], [ 'rect', { x: '3', y: '16', width: '6', height: '5', rx: '1' } ], [ 'rect', { x: '15', y: '16', width: '6', height: '5', rx: '1' } ], [ 'path', { d: 'M12 8v4M6 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2' } ] ],
	statistics: [ [ 'path', { d: 'M5 20v-8M10 20V5M15 20v-5M20 20V9M3 20.5h18' } ] ],
	vpn: [ [ 'path', { d: 'M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6z' } ], [ 'path', { d: 'm9 12 2 2 4-4' } ] ],
	logs: [ [ 'path', { d: 'M3 5h18v14H3zM6.5 9l3 3-3 3m6.5 0h4' } ] ],
	reboot: [ [ 'path', { d: 'M5 8a8.5 8.5 0 1 1-1 7M4 3v6h6' } ] ],
	storage: [ [ 'ellipse', { cx: '12', cy: '6', rx: '7', ry: '2.5' } ], [ 'path', { d: 'M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5' } ] ],
	dashboard: [ [ 'rect', { x: '3.5', y: '3.5', width: '7', height: '9', rx: '1.5' } ], [ 'rect', { x: '13.5', y: '3.5', width: '7', height: '5', rx: '1.5' } ], [ 'rect', { x: '13.5', y: '11.5', width: '7', height: '9', rx: '1.5' } ], [ 'rect', { x: '3.5', y: '15.5', width: '7', height: '5', rx: '1.5' } ] ],
	generic: [ [ 'circle', { cx: '12', cy: '12', r: '8' } ], [ 'circle', { cx: '12', cy: '12', r: '2.2' } ] ],
	chevron: [ [ 'path', { d: 'm7 10 5 5 5-5' } ] ],
	home: [ [ 'path', { d: 'M3.5 10.5 12 3.5l8.5 7' } ], [ 'path', { d: 'M5.5 9.5V20h13V9.5' } ], [ 'path', { d: 'M9.5 20v-5.5h5V20' } ] ]
};

function iconFor(name) {
	name = String(name || '').toLowerCase();
	if (name === 'home') return 'home';
	if (/status|overview|dashboard/.test(name)) return 'status';
	if (/system|admin|upgrade|reboot/.test(name)) return 'system';
	if (/service|fwinstaller|daed|clash|app/.test(name)) return 'services';
	if (/network|wireless|interface|firewall|routes/.test(name)) return 'network';
	if (/statistic|graph|monitor/.test(name)) return 'statistics';
	if (/vpn/.test(name)) return 'vpn';
	if (/log|terminal/.test(name)) return 'logs';
	if (/storage|disk|mount/.test(name)) return 'storage';
	return 'generic';
}

function makeIcon(name) {
	var svg = document.createElementNS(SVGNS, 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('width', '17');
	svg.setAttribute('height', '17');
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '1.8');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	svg.setAttribute('aria-hidden', 'true');
	(ICONS[name] || ICONS.generic).forEach(function (spec) {
		var el = document.createElementNS(SVGNS, spec[0]);
		Object.keys(spec[1]).forEach(function (k) { el.setAttribute(k, spec[1][k]); });
		svg.appendChild(el);
	});
	return svg;
}

function pathOf() {
	var p = (L.env && (L.env.dispatchpath || L.env.requestpath)) || [];
	return Array.isArray(p) ? p.map(String) : [];
}

function isActivePath(catName, childName) {
	var p = pathOf();
	/* dispatchpath usually starts with "admin"; tolerate both forms */
	if (p[0] === 'admin') p = p.slice(1);
	if (childName) return p[0] === catName && p[1] === childName;
	return p[0] === catName;
}

function titleOf(node) {
	var t = node && node.title != null ? String(node.title) : '';
	try { return t ? _(t) : ''; } catch (e) { return t; }
}

function appendLink(box, label, href, iconName, active) {
	var children = [];
	if (iconName) children.push(makeIcon(iconName));
	children.push(E('span', { 'class': 'bd-nav-text' }, [ label ]));
	var a = E('a', {
		'class': 'bd-nav-link' + (active ? ' active' : ''),
		'href': href,
		'aria-current': active ? 'page' : null,
		'title': label
	}, children);
	box.appendChild(a);
	return a;
}

var NAV_EXPANDED_KEY = 'bd.nav.expanded';

function loadExpanded() {
	try {
		var v = JSON.parse(window.localStorage.getItem(NAV_EXPANDED_KEY) || '[]');
		return Array.isArray(v) ? v.map(String) : [];
	} catch (e) { return []; }
}

function saveExpanded(list) {
	try { window.localStorage.setItem(NAV_EXPANDED_KEY, JSON.stringify(list)); } catch (e) {}
}

function renderNav(tree) {
	var nav = document.getElementById('bd-nav');
	if (!nav) return;
	nav.textContent = '';
	var modes = ui.menu.getChildren(tree);
	if (!modes.length) {
		nav.appendChild(E('div', { 'class': 'bd-nav-label' }, [ '无可用菜单' ]));
		return;
	}
	var req = (L.env && L.env.requestpath) || [];
	var mode = modes.find(function (m) { return m.name === req[0]; }) || modes[0];
	var cats = ui.menu.getChildren(mode);
	var base = mode.name;
	var expandedList = loadExpanded();

	cats.forEach(function (cat) {
		var catTitle = titleOf(cat) || cat.name;
		var children = ui.menu.getChildren(cat);
		var group = E('div', { 'class': 'bd-nav-group' });

		if (!children.length) {
			appendLink(group, catTitle, L.url(base, cat.name), iconFor(cat.name), isActivePath(cat.name));
		} else {
			var hasActive = children.some(function (child) { return isActivePath(cat.name, child.name); });
			/* 首次进入默认全部折叠；仅保留用户手动展开过的分类 */
			var collapsed = expandedList.indexOf(cat.name) < 0;
			if (hasActive) {
				var catEl = document.getElementById('bd-crumb-cat');
				if (catEl) catEl.textContent = catTitle;
			}
			var toggle = E('button', {
				'type': 'button',
				'class': 'bd-nav-label bd-nav-toggle',
				'aria-expanded': collapsed ? 'false' : 'true',
				'title': (collapsed ? '展开 ' : '折叠 ') + catTitle
			}, [
				makeIcon(iconFor(cat.name)),
				E('span', { 'class': 'bd-nav-label-text' }, [ catTitle ]),
				E('span', { 'class': 'bd-nav-chevron', 'aria-hidden': 'true' }, [ makeIcon('chevron') ])
			]);
			toggle.addEventListener('click', function () {
				var nowExpanded = group.classList.contains('is-collapsed');
				var saved = loadExpanded().filter(function (n) { return n !== cat.name; });
				if (nowExpanded) saved.push(cat.name);
				saveExpanded(saved);
				group.classList.toggle('is-collapsed', !nowExpanded);
				toggle.setAttribute('aria-expanded', nowExpanded ? 'true' : 'false');
				toggle.setAttribute('title', (nowExpanded ? '折叠 ' : '展开 ') + catTitle);
			});
			if (collapsed) group.classList.add('is-collapsed');
			group.appendChild(toggle);
			var list = E('div', { 'class': 'bd-nav-list' });
			children.forEach(function (child) {
				var cTitle = titleOf(child) || child.name;
				var href = L.url(base, cat.name, child.name);
				var isCurrent = isActivePath(cat.name, child.name);
				var item = E('div', { 'class': 'bd-nav-item' });
				appendLink(item, cTitle, href, null, isCurrent);
				list.appendChild(item);
			});
			group.appendChild(list);
		}
		nav.appendChild(group);
	});
}

function renderTabMenu(node, url, level) {
	var container = document.getElementById('tabmenu');
	if (!container) return;
	var ul = container.querySelector('ul.tabs');
	if (!ul) {
		ul = E('ul', { 'class': 'tabs' });
		container.appendChild(ul);
	}
	var children = ui.menu.getChildren(node);
	var activeNode = null;
	children.forEach(function (child) {
		var isActive = (pathOf()[3 + (level || 0)] === child.name) || (L.env.dispatchpath && L.env.dispatchpath[3 + (level || 0)] === child.name);
		ul.appendChild(E('li', { 'class': 'tabmenu-item-' + child.name + (isActive ? ' active' : '') }, [
			E('a', { 'href': L.url(url, child.name) }, [ titleOf(child) || child.name ])
		]));
		if (isActive) activeNode = child;
	});
	if (ul.children.length) {
		container.hidden = false;
		container.style.display = '';
	}
	if (activeNode) renderTabMenu(activeNode, url + '/' + activeNode.name, (level || 0) + 1);
}

function setupTabs(tree) {
	var modes = ui.menu.getChildren(tree);
	var mode = modes.find(function (m) { return m.name === ((L.env && L.env.requestpath) || [])[0]; }) || modes[0];
	if (!mode) return;
	var node = mode;
	var url = mode.name;
	var p = (L.env && L.env.dispatchpath) || [];
	if (p.length >= 3) {
		for (var i = 1; i < 3 && node; i++) {
			var children = ui.menu.getChildren(node);
			var found = children.find(function (c) { return c.name === p[i]; });
			if (!found) { node = null; break; }
			node = found;
			url += '/' + p[i];
		}
		if (node) {
			var kids = ui.menu.getChildren(node);
			if (kids.length) renderTabMenu(node, url, 0);
		}
	}
}

function parseStatus(text) {
	var out = {};
	String(text || '').split(/\r?\n/).forEach(function (line) {
		var i = line.indexOf('=');
		if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
	});
	return out;
}

function updateSlotUI(st) {
	var slot = st.slot_current || 'unknown';
	var busy = st.running === '1' || st.state === 'starting' || st.state === 'running';
	var state = busy ? 'running' : (st.state === 'failed' ? 'failed' : 'ok');
	var slotText = slot === 'B' ? '槽 B · 过渡固件' : (slot === 'A' ? '槽 A · 目标系统' : '当前槽未知');
	var layoutOk = st.layout === 'legacy';
	var small = (layoutOk ? 'GPT 兼容布局' : 'GPT 未初始化') + (busy ? ' · 执行中' : (st.state === 'failed' ? ' · 上次失败' : ' · 空闲'));

	var chip = document.getElementById('bd-slot-chip');
	if (chip) {
		chip.hidden = false;
		chip.setAttribute('data-slot', slot);
		chip.textContent = slotText;
		chip.setAttribute('title', slotText + ' · ' + small + '（点击打开固件安装器）');
	}
	var card = document.getElementById('bd-slot-card');
	if (card) {
		card.setAttribute('data-state', state);
		var b = card.querySelector('[data-slot-title]');
		var s = card.querySelector('[data-slot-sub]');
		if (b) b.textContent = slotText;
		if (s) s.textContent = small;
	}
	document.documentElement.setAttribute('data-bd-slot', slot);
}

function refreshSlot() {
	fs.exec('/usr/sbin/fwinstaller', [ 'quick-status' ]).then(function (r) {
		updateSlotUI(parseStatus(r.stdout || ''));
	}).catch(function () { /* keep conservative defaults */ });
}

return baseclass.extend({
	__init__: function () {
		ui.menu.load().then(function (tree) {
			renderNav(tree);
			setupTabs(tree);
		}).catch(function () {
			var nav = document.getElementById('bd-nav');
			if (nav) nav.textContent = '';
		});
		refreshSlot();
		/* cheap: one status probe on load, then refresh when the tab returns */
		document.addEventListener('visibilitychange', function () {
			if (!document.hidden) refreshSlot();
		});
	}
});