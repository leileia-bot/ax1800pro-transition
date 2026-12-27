'use strict';
'require view';
'require fs';
'require poll';

/*
 * Bootdeck Home — read-only dashboard for the AX1800 Pro transition firmware.
 * Data comes from `fwinstaller dashboard` (no network access, no partition writes).
 */

var LIFE_LABELS = {
	'0x01': '0–10%', '0x02': '10–20%', '0x03': '20–30%', '0x04': '30–40%',
	'0x05': '40–50%', '0x06': '50–60%', '0x07': '60–70%', '0x08': '70–80%',
	'0x09': '80–90%', '0x0a': '90–100%', '0x0b': '已超出寿命'
};
var EOL_LABELS = { '0x01': '正常', '0x02': '接近寿命终点', '0x03': '寿命告急' };
var STATE_LABELS = { current: '当前运行', installed: '已安装', empty: '空 / 未安装', missing: '校验失败', incomplete: '缺少引导内核', workspace: '工作区', data: '数据盘' };
var SLOT_NAMES = { A: '槽 A', B: '槽 B', unknown: '未知' };
var ROLE_KEYS = { 16: true, 17: true, 18: true, 27: true, 28: true, 29: true, 30: true };

function nodeText(tag, cls, text) {
	return E(tag, cls ? { 'class': cls } : {}, [ text == null ? '' : String(text) ]);
}

function fmtBytes(b) {
	b = Math.max(0, Number(b) || 0);
	if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GiB';
	if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MiB';
	if (b >= 1024) return (b / 1024).toFixed(1) + ' KiB';
	return Math.round(b) + ' B';
}

function fmtKiB(kb) {
	kb = Math.max(0, Number(kb) || 0);
	if (kb >= 1048576) return (kb / 1048576).toFixed(2) + ' GiB';
	if (kb >= 1024) return (kb / 1024).toFixed(1) + ' MiB';
	return Math.round(kb) + ' KiB';
}

function fmtUptime(sec) {
	sec = Math.max(0, Math.floor(Number(sec) || 0));
	var d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
	function p2(n) { return ('0' + n).slice(-2); }
	if (d > 0) return d + ' 天 ' + p2(h) + ':' + p2(m) + ':' + p2(s);
	return p2(h) + ':' + p2(m) + ':' + p2(s);
}

function pctOf(used, total) {
	used = Number(used) || 0; total = Number(total) || 0;
	if (total <= 0) return 0;
	return Math.max(0, Math.min(100, Math.round(used * 100 / total)));
}

function lifePct(code) {
	code = String(code || '').trim().toLowerCase();
	if (code === '0x0b') return 100;
	var n = parseInt(code, 16);
	if (!(n >= 1 && n <= 10)) return 0;
	return (n - 1) * 10 + 5;
}

function bar(pct, tone) {
	var fill = E('i');
	fill.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
	return E('div', { 'class': 'bdh-bar' + (tone ? ' is-' + tone : '') }, [ fill ]);
}

function pill(text, cls) {
	return E('span', { 'class': 'rcf-chip ' + (cls || 'plain') }, [ text ]);
}

function metric(label, value, sub, cls) {
	return E('div', { 'class': 'rcf-metric' + (cls ? ' ' + cls : '') }, [
		nodeText('div', 'rcf-metric-k', label),
		nodeText('div', 'rcf-metric-v', value),
		nodeText('div', 'rcf-metric-s', sub)
	]);
}

function row(label, value, extra) {
	var kids = [ nodeText('span', 'bdh-k', label), nodeText('b', 'bdh-v', value) ];
	if (extra) kids.push(nodeText('small', 'bdh-s', extra));
	return E('div', { 'class': 'bdh-row' }, kids);
}

function parseDash(text) {
	var d = { meta: {}, cpu: {}, mem: {}, root: {}, emmc: {}, therm: [], parts: [], systems: [] };
	(text || '').split(/\r?\n/).forEach(function(line) {
		if (!line) return;
		var p = line.split('|');
		switch (p[0]) {
		case 'meta': d.meta[p[1]] = p.slice(2).join('|'); break;
		case 'cpu': d.cpu[p[1]] = p.slice(2).join('|'); break;
		case 'mem': d.mem[p[1]] = p[2] || ''; break;
		case 'root': d.root[p[1]] = p[2] || ''; break;
		case 'emmc': d.emmc[p[1]] = p.slice(2).join('|'); break;
		case 'therm': d.therm.push({ type: p[1] || 'thermal', temp: parseFloat(p[2]) }); break;
		case 'part':
			d.parts.push({
				num: parseInt(p[1], 10) || 0,
				name: p[2] || '',
				bytes: parseInt(p[3], 10) || 0,
				fs: p[4] || '',
				label: p[5] || '',
				mount: p[6] || '',
				usedKb: parseInt(p[7], 10) || 0,
				totalKb: parseInt(p[8], 10) || 0,
				role: p[9] || ''
			});
			break;
		case 'system':
			d.systems.push({ slot: p[1] || '', name: p[2] || '', state: p[3] || '', desc: p[4] || '', parts: p[5] || '' });
			break;
		}
	});
	d.parts.sort(function(a, b) { return a.num - b.num; });
	return d;
}

function loadDash() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'dashboard' ]).then(function(r) {
		return parseDash(r.stdout || '');
	}).catch(function() {
		return parseDash('');
	});
}

function buildHero(d, onRefresh) {
	var slot = d.meta.slot || 'unknown';
	var layout = d.meta.layout || 'unknown';
	var layoutKnown = layout === 'legacy' || layout === 'fnos';
	var layoutLabel = layout === 'legacy' ? 'GPT 兼容布局' : (layout === 'fnos' ? 'GPT fnOS 专用布局' : 'GPT 其他布局');
	var slotTxt = slot === 'B' ? '槽 B' : (slot === 'A' ? '槽 A' : '未知');
	var slotSub = slot === 'B' ? '过渡固件 · p17 + p27' : (slot === 'A' ? '目标系统 · 槽 A' : '未识别启动槽');

	var memTotal = Number(d.mem.total_kb) || 0, memAvail = Number(d.mem.available_kb) || 0;
	var memUsed = Math.max(0, memTotal - memAvail);
	var memPct = pctOf(memUsed, memTotal);

	var temp = parseFloat(d.cpu.temp_c);
	var hasTemp = !isNaN(temp) && temp > 0;
	var tempTxt = hasTemp ? temp.toFixed(1) + '°C' : '—';
	var tempCls = hasTemp ? (temp >= 85 ? 'rcf-metric-warn' : '') : '';

	var lifeA = String(d.emmc.life_a || '').trim().toLowerCase();
	var lifeTxt = LIFE_LABELS[lifeA] ? '寿命已用 ' + LIFE_LABELS[lifeA] : '寿命未知';
	var eolOk = (d.emmc.pre_eol || '') === '0x01';
	var errs = parseInt(d.emmc.dmesg_errors, 10) || 0;
	var emmcCls = (eolOk && errs === 0 && lifePct(lifeA) < 80) ? '' : 'rcf-metric-warn';

	var chips = [];
	chips.push(pill(layoutLabel, layoutKnown ? 'ok' : 'warn'));
	chips.push(pill('运行 ' + fmtUptime(d.meta.uptime_s), 'plain'));
	chips.push(pill('内核 ' + (d.meta.kernel || '未知'), 'plain'));
	chips.push(pill('主机 ' + (d.meta.hostname || 'OpenWrt'), 'plain'));
	if (d.meta.arch) chips.push(pill(d.meta.arch, 'plain'));
	if (d.meta.release) {
		var rel = E('span', { 'class': 'rcf-chip plain bdh-chip-wide', 'title': d.meta.release }, [ d.meta.release ]);
		chips.push(rel);
	}

	var refreshBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ghost small', 'click': onRefresh }, [ '刷新' ]);

	return E('section', { 'class': 'rcf-card rcf-hero bdh-hero' }, [
		E('div', { 'class': 'rcf-hero-top' }, [
			E('div', {}, [
				nodeText('div', 'rcf-eyebrow', 'AX1800 PRO · BOOTDECK HOME'),
				E('h2', {}, [ '系统主页' ]),
				nodeText('p', 'rcf-hero-sub', '当前运行环境、eMMC 健康、分区占用与已安装系统总览；只读采集，不修改分区。')
			]),
			E('div', { 'class': 'bdh-hero-actions' }, [ pill('实时', 'info'), refreshBtn ])
		]),
		E('div', { 'class': 'rcf-metrics bdh-metrics' }, [
			metric('当前启动槽', slotTxt, slotSub, slot === 'unknown' ? 'rcf-metric-warn' : ''),
			metric('CPU 温度', tempTxt, (d.cpu.count || '?') + ' 核 · 负载 ' + (d.cpu.load || '—'), tempCls),
			metric('内存使用', memPct + '%', '已用 ' + fmtKiB(memUsed) + ' / ' + fmtKiB(memTotal), ''),
			metric('eMMC 寿命', lifeTxt, 'Life A ' + (lifeA || '—') + ' · Pre-EOL ' + (EOL_LABELS[d.emmc.pre_eol] || (d.emmc.pre_eol || '未知')), emmcCls)
		]),
		E('div', { 'class': 'rcf-slot-validity bdh-chips' }, chips)
	]);
}

function buildCpuCard(d) {
	var freqs = String(d.cpu.freqs || '').trim().split(/\s+/).filter(function(x) { return x.length > 0; });
	var freqTxt = '—';
	var freqEls = [];
	if (freqs.length) {
		var allSame = freqs.every(function(v) { return v === freqs[0]; });
		freqTxt = allSame ? (freqs[0] + ' MHz × ' + freqs.length) : (freqs.length + ' 核独立调频');
		if (!allSame) freqEls = freqs.map(function(v, i) { return pill('CPU' + i + ' ' + v + ' MHz', 'plain'); });
	}
	var tempEls = [];
	d.therm.forEach(function(t) {
		if (!isNaN(t.temp)) tempEls.push(pill(t.type + ' ' + t.temp.toFixed(1) + '°C', t.temp >= 85 ? 'bad' : (t.temp >= 75 ? 'warn' : 'ok')));
	});
	if (!tempEls.length) tempEls.push(pill('未检测到温度节点', 'plain'));

	var rows = [
		row('CPU 型号', d.cpu.model || d.meta.board || '未知'),
		row('平台 / 设备', (d.meta.board || '未知') + (d.meta.arch ? ' · ' + d.meta.arch : '')),
		row('核心数量', (d.cpu.count || '?') + ' 核'),
		row('平均负载', d.cpu.load || '—', '1 / 5 / 15 分钟'),
		row('调频策略', d.cpu.governor || '—'),
		row('当前频率', freqTxt)
	];
	var kids = [
		E('div', { 'class': 'rcf-card-head' }, [
			E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ 'CPU 与温度' ]) ]),
			pill(d.cpu.governor || 'governor', 'plain')
		]),
		E('div', { 'class': 'bdh-rows' }, rows),
		nodeText('div', 'bdh-section-label', '各核心频率'),
		E('div', { 'class': 'bdh-chips' }, freqEls.length ? freqEls : [ pill(freqTxt, 'plain') ]),
		nodeText('div', 'bdh-section-label', '温度传感器'),
		E('div', { 'class': 'bdh-chips' }, tempEls)
	];
	return E('section', { 'class': 'rcf-card bdh-card' }, kids);
}

function buildMemCard(d) {
	var memTotal = Number(d.mem.total_kb) || 0, memAvail = Number(d.mem.available_kb) || 0;
	var memUsed = Math.max(0, memTotal - memAvail);
	var memPct = pctOf(memUsed, memTotal);
	var swapTotal = Number(d.mem.swap_total_kb) || 0, swapFree = Number(d.mem.swap_free_kb) || 0;
	var swapUsed = Math.max(0, swapTotal - swapFree);

	var rootTotal = Number(d.root.total_kb) || 0, rootUsed = Number(d.root.used_kb) || 0;
	var rootPct = pctOf(rootUsed, rootTotal);

	var rows = [
		row('内存总量', fmtKiB(memTotal)),
		row('已用（含缓存差额）', fmtKiB(memUsed)),
		row('可用', fmtKiB(memAvail)),
		row('空闲', fmtKiB(d.mem.free_kb)),
		row('Buffers / Cached', fmtKiB(d.mem.buffers_kb) + ' / ' + fmtKiB(d.mem.cached_kb)),
		row('Swap', swapTotal > 0 ? fmtKiB(swapUsed) + ' / ' + fmtKiB(swapTotal) : '未启用')
	];

	return E('section', { 'class': 'rcf-card bdh-card' }, [
		E('div', { 'class': 'rcf-card-head' }, [
			E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ '内存与存储' ]) ]),
			pill('内存 ' + memPct + '%', memPct >= 85 ? 'bad' : (memPct >= 70 ? 'warn' : 'ok'))
		]),
		nodeText('div', 'bdh-bar-label', '物理内存使用'),
		bar(memPct, memPct >= 85 ? 'bad' : (memPct >= 70 ? 'warn' : '')),
		E('div', { 'class': 'bdh-rows' }, rows),
		nodeText('div', 'bdh-section-label', '根文件系统（/，overlay）'),
		bar(rootPct, rootPct >= 85 ? 'bad' : (rootPct >= 70 ? 'warn' : '')),
		E('div', { 'class': 'bdh-rows' }, [
			row('已用 / 总量', fmtKiB(rootUsed) + ' / ' + fmtKiB(rootTotal), rootPct + '%')
		])
	]);
}

function buildEmmcCard(d) {
	var lifeA = String(d.emmc.life_a || '').trim().toLowerCase();
	var lifeB = String(d.emmc.life_b || '').trim().toLowerCase();
	var pct = lifePct(lifeA);
	var eol = d.emmc.pre_eol || 'unknown';
	var eolOk = eol === '0x01';
	var errs = parseInt(d.emmc.dmesg_errors, 10) || 0;
	var tone = (eol === '0x03' || errs > 0 || pct >= 90) ? 'bad' : ((eol === '0x02' || pct >= 70) ? 'warn' : '');
	var cap = d.emmc.size_gib ? d.emmc.size_gib + ' GiB' : '未知';
	var model = d.emmc.name || 'eMMC';
	var ids = [];
	if (d.emmc.manfid) ids.push('MAN ' + d.emmc.manfid);
	if (d.emmc.serial) ids.push('SNR ' + d.emmc.serial);

	var kids = [
		E('div', { 'class': 'rcf-card-head' }, [
			E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ 'eMMC 健康与容量' ]) ]),
			pill((LIFE_LABELS[lifeA] || lifeA || '未知'), eolOk && errs === 0 ? (tone || 'ok') : 'warn')
		]),
		nodeText('div', 'bdh-bar-label', 'Life Time A 估算占用 ' + pct + '%'),
		bar(pct, tone),
		E('div', { 'class': 'bdh-stat-grid' }, [
			E('div', { 'class': 'bdh-stat' }, [ nodeText('span', '', 'Life Time A'), nodeText('b', '', (lifeA || '—') + ' · ' + (LIFE_LABELS[lifeA] || '未知')) ]),
			E('div', { 'class': 'bdh-stat' }, [ nodeText('span', '', 'Life Time B'), nodeText('b', '', (lifeB || '—') + ' · ' + (LIFE_LABELS[lifeB] || '未使用')) ]),
			E('div', { 'class': 'bdh-stat' }, [ nodeText('span', '', 'Pre-EOL'), nodeText('b', '', (EOL_LABELS[eol] || eol || '未知') + (eol ? ' (' + eol + ')' : '')) ]),
			E('div', { 'class': 'bdh-stat' }, [ nodeText('span', '', 'dmesg MMC 报错'), nodeText('b', '', String(errs)) ]),
			E('div', { 'class': 'bdh-stat' }, [ nodeText('span', '', '总容量'), nodeText('b', '', cap) ]),
			E('div', { 'class': 'bdh-stat' }, [ nodeText('span', '', '芯片 / 标识'), nodeText('b', '', model + (ids.length ? ' · ' + ids.join(' · ') : '')) ])
		])
	];
	return E('section', { 'class': 'rcf-card bdh-card' }, kids);
}

function buildSystemsCard(d) {
	var list = [];
	d.systems.forEach(function(sys) {
		var stateCls = sys.state === 'current' ? 'current' : (sys.state === 'installed' ? 'installed' : (sys.state === 'empty' ? 'empty' : (sys.state === 'workspace' ? 'workspace' : (sys.state === 'data' ? 'data' : 'bad'))));
		var badge = sys.slot === 'DATA' ? 'p29' : (sys.slot === 'WS' ? 'p28' : (sys.slot === 'D' ? (sys.parts || 'p18') : (sys.slot === 'B' ? 'B' : 'A')));
		var meta = [];
		if (sys.slot === 'A') meta.push(pill('可变槽', 'plain'));
		meta.push(pill(sys.parts || '—', 'plain'));
		var chipCls = sys.state === 'current' ? 'ok' : ((sys.state === 'empty' || sys.state === 'workspace' || sys.state === 'data') ? 'plain' : (sys.state === 'installed' ? 'info' : 'bad'));
		meta.push(pill(STATE_LABELS[sys.state] || sys.state || '未知', chipCls));
		list.push(E('div', { 'class': 'bdh-sys is-' + stateCls }, [
			nodeText('div', 'bdh-sys-badge', badge),
			E('div', { 'class': 'bdh-sys-copy' }, [
				E('div', { 'class': 'bdh-sys-title' }, [ nodeText('b', '', sys.name), E('span', { 'class': 'bdh-sys-chips' }, meta) ]),
				nodeText('div', 'bdh-sys-desc', sys.desc || '—')
			])
		]));
	});
	if (!list.length) list.push(nodeText('div', 'bdh-empty', '未检测到系统信息'));

	return E('section', { 'class': 'rcf-card bdh-card' }, [
		E('div', { 'class': 'rcf-card-head' }, [
			E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ 'eMMC 启动槽与工作区' ]) ]),
			pill('只读探测', 'plain')
		]),
		E('div', { 'class': 'bdh-sys-list' }, list),
		nodeText('p', 'bdh-hint', '槽 A 是可变启动槽：普通固件 / IMWrt = p16 + p18（p18 rootfs，p29 为 IMWrt 数据盘）；iNextOS = p16 + p29（p29 系统 rootfs，p28 下载分区）；fnOS = p16 + p29（p29 系统 rootfs，p30 为 /vol1 存储）。槽 B = p17 内核 + p27 过渡固件；p28 为下载与安装工作区（UserData，不参与启动）。探测只读挂载，不修改分区。')
	]);
}

function buildPartsCard(d) {
	var rows = d.parts.map(function(part) {
		var isKey = !!ROLE_KEYS[part.num];
		var fsTxt = part.fs || '—';
		var mountEls = [];
		if (part.mount) {
			mountEls.push(nodeText('span', 'bdh-mount', part.mount));
			if (part.totalKb > 0) {
				var p = pctOf(part.usedKb, part.totalKb);
				mountEls.push(nodeText('small', '', fmtKiB(part.usedKb) + ' / ' + fmtKiB(part.totalKb) + ' · ' + p + '%'));
				mountEls.push(bar(p, p >= 85 ? 'bad' : ''));
			}
		} else {
			mountEls.push(nodeText('span', 'bdh-muted', '—'));
		}
		var nameKids = [ nodeText('b', '', part.name || ('p' + part.num)) ];
		if (part.role) nameKids.push(nodeText('small', 'bdh-role', part.role));
		if (part.label) nameKids.push(nodeText('small', 'bdh-label', 'LABEL ' + part.label));
		return E('tr', { 'class': isKey ? 'is-key' : '' }, [
			nodeText('td', 'bdh-pnum', 'p' + part.num),
			E('td', { 'class': 'bdh-pname' }, nameKids),
			nodeText('td', 'bdh-psize', fmtBytes(part.bytes)),
			nodeText('td', 'bdh-pfs', fsTxt),
			E('td', { 'class': 'bdh-pmount' }, mountEls)
		]);
	});
	if (!rows.length) rows.push(E('tr', {}, [ E('td', { colspan: '5', 'class': 'bdh-empty' }, [ '未读取到 eMMC 分区信息' ]) ]));

	return E('section', { 'class': 'rcf-card bdh-card' }, [
		E('div', { 'class': 'rcf-card-head' }, [
			E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ 'eMMC 分区情况' ]) ]),
			pill(d.parts.length + ' 个分区', 'plain')
		]),
		E('div', { 'class': 'bdh-table-wrap' }, [
			E('table', { 'class': 'bdh-table' }, [
				E('thead', {}, [
					E('tr', {}, [ nodeText('th', '', '分区'), nodeText('th', '', '名称 / 用途'), nodeText('th', '', '容量'), nodeText('th', '', '文件系统'), nodeText('th', '', '挂载与占用') ])
				]),
				E('tbody', {}, rows)
			])
		]),
		nodeText('p', 'bdh-hint', '高亮行：p16/p17 内核槽 · p18 普通固件/IMWrt rootfs · p27 过渡固件 rootfs · p28 下载/记录区 · p29 iNextOS/fnOS rootfs 或 IMWrt 数据盘 · p30 fnOS 存储（/vol1）。容量来自当前 GPT；挂载占用来自 df。')
	]);
}

function build(d, onRefresh) {
	var body = [
		buildHero(d, onRefresh),
		E('div', { 'class': 'bdh-grid' }, [ buildCpuCard(d), buildMemCard(d) ]),
		buildEmmcCard(d),
		buildSystemsCard(d),
		buildPartsCard(d)
	];
	return E('div', { 'class': 'rcf-deck bdh-home' }, body);
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	render: function() {
		var host = E('div', { 'class': 'bdh-host' }, [
			E('div', { 'class': 'bdh-loading' }, [ '正在读取系统状态…' ])
		]);

		function paint(d) {
			host.textContent = '';
			host.appendChild(build(d, function() {
				loadDash().then(paint);
			}));
		}

		return loadDash().then(function(d) {
			paint(d);
			poll.add(function() {
				return loadDash().then(paint);
			}, 10);
			return host;
		});
	}
});
