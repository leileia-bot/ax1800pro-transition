'use strict';
'require view';
'require fs';
'require poll';
'require ui';

/*
 * AX1800 Pro transition firmware — Bootdeck installer view.
 *
 * The page is arranged like a recovery bootloader:
 *   1. System install deck (iNextOS / IMWrt / generic OpenWrt)
 *   2. Boot slot deck (slot A / slot B)
 *   3. Maintenance deck (progress, logs, backups)
 *
 * All backend commands and status/task formats are unchanged.
 */

var TASK_CSS = [
	'.fwi-list{display:flex;flex-direction:column;gap:8px;}',
	'.fwi-empty{padding:16px 14px;border:1px dashed var(--bd-border-strong,#2b5267);border-radius:11px;background:var(--bd-bg-soft,#0a1721);color:var(--bd-muted,#7b98a8);font-size:12.5px;text-align:center;line-height:1.55;}',
	'.fwi-task{border:1px solid var(--bd-border,#1d3848);border-radius:11px;padding:11px 12px;margin:0;background:var(--bd-surface-2,#122634);transition:border-color .2s,background .2s;}',
	'.fwi-task.is-running{border-color:rgba(45,212,191,.5);background:rgba(45,212,191,.06);box-shadow:0 0 0 1px rgba(45,212,191,.1);}',
	'.fwi-task.is-done{border-color:rgba(52,211,153,.4);background:rgba(52,211,153,.055);}',
	'.fwi-task.is-failed{border-color:rgba(251,113,133,.45);background:rgba(251,113,133,.07);}',
	'.fwi-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;}',
	'.fwi-name{display:flex;align-items:center;gap:8px;min-width:0;font-size:12.5px;font-weight:650;color:var(--bd-text,#e8f3f7);word-break:break-word;line-height:1.4;}',
	'.fwi-icon{flex:0 0 auto;width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:750;color:#04221f;background:var(--bd-muted,#7b98a8);}',
	'.is-running .fwi-icon{background:var(--bd-accent,#2dd4bf);animation:fwi-spin 1.8s linear infinite;}',
	'.is-done .fwi-icon{background:var(--bd-ok,#34d399);}',
	'.is-failed .fwi-icon{background:var(--bd-danger,#fb7185);color:#2a0710;}',
	'.fwi-right{flex:0 0 auto;font-size:11.5px;color:var(--bd-text-2,#b3c8d3);font-variant-numeric:tabular-nums;white-space:nowrap;padding-top:2px;font-family:var(--bd-mono,ui-monospace,monospace);}',
	'.fwi-track{position:relative;height:8px;border-radius:999px;background:var(--bd-surface-3,#183140);overflow:hidden;}',
	'.fwi-fill{height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,var(--bd-accent,#2dd4bf),#38bdf8);transition:width .35s ease;}',
	'.is-done .fwi-fill{background:linear-gradient(90deg,#34d399,#10b981);}',
	'.is-failed .fwi-fill{background:linear-gradient(90deg,#fb7185,#e11d48);}',
	'.fwi-track.is-indet .fwi-fill{width:100%!important;background:repeating-linear-gradient(45deg,rgba(45,212,191,.85) 0 10px,rgba(45,212,191,.28) 10px 20px);background-size:28px 28px;animation:fwi-slide 1s linear infinite;transition:none;}',
	'@keyframes fwi-slide{from{background-position:0 0;}to{background-position:28px 0;}}',
	'@keyframes fwi-spin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}',
	'.rcf-loading-icon{animation:fwi-spin 1.2s linear infinite;font-size:15px;font-weight:700;}',
	'.rcf-loading-msg{margin:0 0 11px;color:var(--bd-text,#e8f3f7);font-size:13px;font-weight:600;line-height:1.55;white-space:normal;}',
	'.rcf-loading-track{margin:0 0 8px;}',
	'.rcf-loading-elapsed{font-size:11.5px;color:var(--bd-muted,#7b98a8);font-variant-numeric:tabular-nums;line-height:1.5;white-space:normal;}',
	'.fwi-meta{margin-top:6px;font-size:11.5px;color:var(--bd-text-2,#b3c8d3);font-variant-numeric:tabular-nums;line-height:1.45;word-break:break-word;font-family:var(--bd-mono,ui-monospace,monospace);}',
	'.fwi-detail{margin-top:3px;font-size:11.5px;color:var(--bd-muted,#7b98a8);line-height:1.5;word-break:break-word;}',
	'.is-failed .fwi-detail{color:var(--bd-danger,#fb7185);}',
	'.fwi-result{display:none;margin:0 0 10px;padding:11px 13px;border-radius:10px;font-size:13px;font-weight:650;line-height:1.55;}',
	'.fwi-result.is-done{border:1px solid rgba(52,211,153,.42);background:rgba(52,211,153,.09);color:var(--bd-ok,#34d399);}',
	'.fwi-result.is-failed{border:1px solid rgba(251,113,133,.45);background:rgba(251,113,133,.09);color:var(--bd-danger,#fb7185);}',
	'.fwi-pre{margin:0;padding:11px 12px;max-height:280px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-family:var(--bd-mono,ui-monospace,monospace);font-size:11.5px;line-height:1.55;background:var(--bd-code-bg,#050d13);color:var(--bd-text-2,#b3c8d3);border:1px solid var(--bd-border,#1d3848);border-radius:10px;}'
].join('\n');

var LIFE_LABELS = {
	'0x01': '0–10%', '0x02': '10–20%', '0x03': '20–30%', '0x04': '30–40%',
	'0x05': '40–50%', '0x06': '50–60%', '0x07': '60–70%', '0x08': '70–80%',
	'0x09': '80–90%', '0x0a': '90–100%'
};
var EOL_LABELS = { '0x01': '正常', '0x02': '接近寿命终点', '0x03': '寿命告急' };

function parseKV(text) {
	var out = {};
	(text || '').split(/\r?\n/).forEach(function(line) {
		var i = line.indexOf('=');
		if (i > 0) out[line.substring(0, i)] = line.substring(i + 1);
	});
	return out;
}
function loadStatus() {
	var tries = 0;
	function run() {
		return fs.exec('/usr/sbin/fwinstaller', [ 'status' ]).then(function(r) {
			return parseKV(r.stdout || '');
		}).catch(function() {
			if (tries++ < 1) {
				return new Promise(function(resolve) { setTimeout(resolve, 600); }).then(run);
			}
			/* 中性降级：不能把状态读取超时误报成“安装任务失败” */
			return { state: 'idle', step: '后台状态读取超时，请点击刷新重试', running: '0', layout: 'unknown', load_error: '1' };
		});
	}
	return run();
}
function loadTasks() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'tasks' ]).then(function(r) {
		return (r.stdout || '').split(/\r?\n/).filter(function(line) { return line.length > 0; }).map(function(line) {
			var p = line.split('|');
			if (p.length < 10) return null;
			return {
				id: p[0],
				state: p[1],
				percent: parseInt(p[2], 10),
				bytes: parseInt(p[3], 10) || 0,
				total: parseInt(p[4], 10) || 0,
				speed: parseInt(p[5], 10) || 0,
				start: parseInt(p[6], 10) || 0,
				end: parseInt(p[7], 10) || 0,
				title: p[8] || '',
				detail: p.slice(9).join('|')
			};
		}).filter(function(t) { return t !== null; });
	}).catch(function() { return []; });
}
function loadLog() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'log' ]).then(function(r) { return r.stdout || ''; }).catch(function() { return ''; });
}
function loadHistory() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'history' ]).then(function(r) { return r.stdout || ''; }).catch(function() { return ''; });
}
function loadBackups() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'backups' ]).then(function(r) { return r.stdout || ''; }).catch(function() { return ''; });
}
function stateLabel(s) {
	switch (s) {
	case 'idle': return '空闲';
	case 'starting': return '启动中';
	case 'running': return '执行中';
	case 'done': return '已完成';
	case 'failed': return '失败';
	default: return s || '空闲';
	}
}
function fmtBytes(b) {
	b = Math.max(0, Number(b) || 0);
	if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GiB';
	if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MiB';
	if (b >= 1024) return (b / 1024).toFixed(1) + ' KiB';
	return Math.round(b) + ' B';
}
function fmtSpeed(bps) {
	if (!bps || bps <= 0) return '';
	return fmtBytes(bps) + '/s';
}
function fmtDuration(sec) {
	sec = Math.max(0, Math.floor(Number(sec) || 0));
	var m = Math.floor(sec / 60), s = sec % 60;
	if (m >= 60) {
		var h = Math.floor(m / 60);
		m = m % 60;
		return h + ':' + ('0' + m).slice(-2) + ':' + ('0' + s).slice(-2);
	}
	return ('0' + m).slice(-2) + ':' + ('0' + s).slice(-2);
}

function slotLabel(slot) {
	if (slot === 'A') return '槽 A';
	if (slot === 'B') return '槽 B';
	return '未知';
}
function slotDetail(slot) {
	if (slot === 'B') return 'p17 内核 · p27 rootfs_1（过渡固件）';
	if (slot === 'A') return 'p16 内核 · p18 rootfs 或 p29（目标系统）';
	return 'cmdline 未匹配到 p18/p27/p29';
}
function parseEmmc(raw) {
	var out = { life: 'unknown', eol: 'unknown', errs: '0' };
	String(raw || '').split(';').forEach(function(part) {
		var i = part.indexOf('=');
		if (i < 0) return;
		var k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
		if (k === 'life') out.life = (v.split(/\s+/)[0] || 'unknown').toLowerCase();
		else if (k === 'pre_eol') out.eol = v.toLowerCase();
		else if (k === 'dmesg_errors') out.errs = v || '0';
	});
	return out;
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	render: function() {
		/* ------------------------------------------------------------ refs */
		var statusEl, stepEl, refreshBtn, btnRefreshTags;
		var slotMetricValue, slotMetricSub, layoutMetricValue, layoutMetricSub, layoutMetricBox, kernelMetricValue, emmcMetricValue, emmcMetricSub, emmcMetricBox, slotValidityEl;
		var setupBar, setupTitle, setupSub, setupBadge, setupCard, btnGpt;
		var fnosSetupTitle, fnosSetupSub, fnosSetupBadge, fnosSetupCard, btnGptFnos;
		var slotAEl, slotBEl;
		var slotFactEls = {};
		var btnBootA, btnBootB, btnPinA, btnPinB, btnReboot;
		var emptyEl, resultEl, taskListEl, preflightEl, logEl, logDetails, progressStatusEl;
		var historyEl, backupsEl, btnReloadHist, btnRestoreInx, btnRestoreFnos, btnRestoreImwrt;
		var mirrorInput, btnSaveMirror;
		var openwrtFile, openwrtFileHint, btnOpenwrtUpload, openwrtUrl, btnOpenwrtUrl;
		var btnInxMainlineFw, btnFnosMainlineFw, btnImwrtYesFw, btnImwrtNoFw;
		var dock, dockIcon, dockTitle, dockPct, dockStep, dockBar, dockFill, dockViewBtn, dockCloseBtn;
		var tabsEl, tabButtons = [], tabPanels = [];
		var tagInfoInx, tagInfoFnos, tagInfoYes, tagInfoNo;
		var tagFetching = false;

		/* ------------------------------------------------------------ state */
		var activeTab = 'install';
		var lastStatus = { state: 'idle', running: '0', layout: 'unknown' };
		var lastTasks = [];
		var lastLog = '';
		var slotOk = { a: true, b: true };
		var taskNodes = {};
		var currentJobKey = null;
		var dockDismissed = false;
		var preflightButtons = [];
		var preflightBusy = false;
		var gptPending = null;

		/* ------------------------------------------------------------ modal */
		function confirmDialog(opts) {
			opts = opts || {};
			return new Promise(function(resolve) {
				var finished = false;
				var scrim = E('div', { 'class': 'rcf-modal-scrim' });
				function close(value) {
					if (finished) return;
					finished = true;
					document.removeEventListener('keydown', onKey, true);
					if (scrim.parentNode) scrim.parentNode.removeChild(scrim);
					resolve(value);
				}
				function onKey(ev) {
					if (ev.key === 'Escape') { ev.preventDefault(); close(false); }
				}
				var cancelBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ghost', 'click': function() { close(false); } }, [ opts.cancelLabel || '取消' ]);
				var okBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ' + (opts.single ? 'primary' : (opts.danger ? 'danger' : 'primary')), 'click': function() { close(true); } }, [ opts.confirmLabel || (opts.single ? '知道了' : '确认') ]);
				var modal = E('div', { 'class': 'rcf-modal' + (opts.danger ? ' danger' : ''), 'role': 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || '确认' }, [
					E('div', { 'class': 'rcf-modal-head' }, [
						E('div', { 'class': 'rcf-modal-icon', 'aria-hidden': 'true' }, [ opts.danger ? '!' : (opts.single ? 'i' : '?') ]),
						E('h3', {}, [ opts.title || '确认操作' ])
					]),
					E('div', { 'class': 'rcf-modal-body' }, [ opts.message || '' ]),
					E('div', { 'class': 'rcf-modal-foot' }, opts.single ? [ okBtn ] : [ cancelBtn, okBtn ])
				]);
				scrim.appendChild(modal);
				scrim.addEventListener('click', function(ev) { if (ev.target === scrim) close(false); });
				document.addEventListener('keydown', onKey, true);
				document.body.appendChild(scrim);
				window.setTimeout(function() { try { okBtn.focus(); } catch (e) {} }, 20);
			});
		}
		function alertDialog(title, message) {
			return confirmDialog({ title: title || '提示', message: message || '', single: true, confirmLabel: '知道了' });
		}
		function loadingDialog(opts) {
			opts = opts || {};
			var startedAt = Date.now();
			var finished = false;
			var msgEl = E('div', { 'class': 'rcf-loading-msg' }, [ opts.message || '正在处理，请稍候…' ]);
			var elapsedEl = E('div', { 'class': 'rcf-loading-elapsed' }, [ '已等待 0 秒' ]);
			var track = E('div', { 'class': 'fwi-track is-indet rcf-loading-track', 'role': 'progressbar', 'aria-label': opts.title || '正在处理' }, [
				E('div', { 'class': 'fwi-fill' })
			]);
			var scrim = E('div', { 'class': 'rcf-modal-scrim' });
			var modal = E('div', { 'class': 'rcf-modal', 'role': 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || '正在处理' }, [
				E('div', { 'class': 'rcf-modal-head' }, [
					E('div', { 'class': 'rcf-modal-icon rcf-loading-icon', 'aria-hidden': 'true' }, [ '↻' ]),
					E('h3', {}, [ opts.title || '正在处理' ])
				]),
				E('div', { 'class': 'rcf-modal-body' }, [ msgEl, track, elapsedEl ])
			]);
			function tick() {
				if (finished) return;
				var sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
				elapsedEl.textContent = '已等待 ' + sec + ' 秒 · ' + (opts.hint || '预检完成后会自动弹出确认框');
			}
			function close() {
				if (finished) return;
				finished = true;
				window.clearInterval(timer);
				if (scrim.parentNode) scrim.parentNode.removeChild(scrim);
			}
			scrim.appendChild(modal);
			document.body.appendChild(scrim);
			var timer = window.setInterval(tick, 500);
			tick();
			return { close: close };
		}

		/* ------------------------------------------------------------ helpers */
		function nodeText(tag, cls, text) {
			return E(tag, cls ? { 'class': cls } : {}, [ text == null ? '' : String(text) ]);
		}
		function fmtTagTime(tag) {
			var m = /-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(tag || '');
			if (!m) return '';
			return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + m[6];
		}

		function setGitInfo(el, tag, state) {
			if (!el) return;
			el.textContent = '';
			el.classList.remove('is-missing', 'is-error');
			if (state === 'running' || tagFetching && !tag) {
				el.classList.add('is-missing');
				el.textContent = 'Git 当前固件：正在连接 GitHub 获取最新 Release 信息…';
				return;
			}
			if (state === 'timeout') {
				el.classList.add('is-error');
				el.textContent = 'Git 当前固件：拉取超时（GitHub 直连不可达，请检查网络或代理）';
				return;
			}
			if (!tag) {
				el.classList.add('is-missing');
				el.textContent = 'Git 当前固件：尚未获取（点右上角「刷新 Git 信息」）';
				return;
			}
			el.appendChild(document.createTextNode('Git 当前固件：'));
			el.appendChild(E('b', {}, [ tag ]));
			var t = fmtTagTime(tag);
			if (t) el.appendChild(document.createTextNode(' · 构建时间：' + t));
		}

		function aggregatePct(tasks) {
			if (!tasks || !tasks.length) return -1;
			var values = [];
			tasks.forEach(function(t) {
				if (t.state === 'done') values.push(100);
				else if (t.state === 'failed') values.push(t.percent >= 0 ? Math.max(0, Math.min(100, t.percent)) : 100);
				else if (t.percent >= 0) values.push(Math.max(0, Math.min(100, t.percent)));
			});
			if (!values.length) return -1;
			var sum = values.reduce(function(a, b) { return a + b; }, 0);
			return Math.round(sum / values.length);
		}

		function switchTab(name, scroll) {
			activeTab = name;
			tabButtons.forEach(function(b) {
				var on = b.getAttribute('data-tab') === name;
				b.classList.toggle('is-active', on);
				b.setAttribute('aria-selected', on ? 'true' : 'false');
				b.tabIndex = on ? 0 : -1;
			});
			tabPanels.forEach(function(p) { p.hidden = p.getAttribute('data-panel') !== name; });
			if (scroll) {
				var target = document.getElementById('rcf-deck-tabs');
				if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
			updateDock(lastStatus, lastTasks);
		}

		/* ------------------------------------------------------------ status */
		function applyStatus(st) {
			lastStatus = st || lastStatus;
			st = lastStatus;
			var state = st.state || 'idle';
			var busy = (st.running === '1') || state === 'starting' || state === 'running';
			var legacyOk = st.layout === 'legacy';
			var fnosOk = st.layout === 'fnos';
			var layoutKnown = legacyOk || fnosOk;
			var slot = st.slot_current || 'unknown';
			slotOk.a = st.slot_a_ok !== '0';
			slotOk.b = st.slot_b_ok !== '0';

			if (statusEl) {
				statusEl.setAttribute('data-state', busy ? 'running' : (state === 'failed' ? 'failed' : (state === 'done' ? 'done' : 'idle')));
				statusEl.textContent = stateLabel(state);
			}
			if (stepEl) stepEl.textContent = '状态：' + stateLabel(state) + ' · ' + (st.step || '等待操作');
			if (progressStatusEl) {
				progressStatusEl.textContent = '状态：' + stateLabel(state) + ' · ' + (st.step || '等待操作');
			}

			/* hero metrics */
			if (slotMetricValue) slotMetricValue.textContent = slot === 'unknown' ? '未知' : slotLabel(slot);
			if (slotMetricSub) slotMetricSub.textContent = slotDetail(slot);
			if (kernelMetricValue) kernelMetricValue.textContent = st.kernel || '未知';
			if (layoutMetricValue) {
				layoutMetricValue.textContent = legacyOk ? '兼容布局' : (fnosOk ? 'fnOS 专用布局' : '其他布局');
				layoutMetricValue.classList.toggle('rcf-good', layoutKnown);
				layoutMetricValue.classList.toggle('rcf-warn', !layoutKnown);
			}
			if (layoutMetricSub) {
				if (legacyOk) {
					layoutMetricSub.textContent = 'p27 1 GiB · p28 3 GiB · p29 ' + (st.p29_gib || '?') + ' GiB';
				} else if (fnosOk) {
					layoutMetricSub.textContent = 'p27 1 GiB · p28 3 GiB · p29 10 GiB 系统 · p30 ' + (st.p30_gib || '?') + ' GiB 存储';
				} else {
					layoutMetricSub.textContent = '需要先写入兼容 GPT 或 fnOS GPT 布局';
				}
			}
			if (layoutMetricBox) layoutMetricBox.classList.toggle('rcf-metric-warn', !layoutKnown);
			if (emmcMetricValue && emmcMetricSub) {
				var em = parseEmmc(st.emmc_health);
				var lifeTxt = LIFE_LABELS[em.life] || null;
				var eolTxt = EOL_LABELS[em.eol] || null;
				var errs = parseInt(em.errs, 10) || 0;
				emmcMetricValue.textContent = lifeTxt ? ('寿命已用 ' + lifeTxt) : '寿命未知';
				emmcMetricValue.classList.remove('rcf-good', 'rcf-warn', 'rcf-bad');
				emmcMetricValue.classList.add((em.eol === '0x03' || errs > 0) ? 'rcf-bad' : (em.eol === '0x02' || em.life >= '0x07') ? 'rcf-warn' : 'rcf-good');
				var subParts = [];
				subParts.push('Pre-EOL ' + (eolTxt || '未知'));
				if (errs > 0) subParts.push('dmesg 错误 ' + errs);
				else subParts.push('内核日志无 MMC 错误');
				emmcMetricSub.textContent = subParts.join(' · ');
			}

			/* setup deck: compatible GPT / fnOS GPT layout cards */
			if (setupBar && setupTitle && setupSub && btnGpt) {
				if (legacyOk) {
					setupTitle.textContent = '兼容 GPT 已就绪';
					setupSub.textContent = 'p27 过渡 1 GiB · p28 下载区 3 GiB · p29 ' + (st.p29_gib || '?') + ' GiB（iNextOS 系统 / IMWrt 数据盘）。适用于 iNextOS、IMWrt 与普通 OpenWrt。';
					btnGpt.textContent = '重写兼容 GPT';
					btnGpt.className = 'rcf-btn ghost';
					if (setupBadge) { setupBadge.textContent = '当前布局'; setupBadge.className = 'rcf-badge teal'; }
					if (setupCard) { setupCard.classList.add('is-current'); setupCard.classList.remove('is-muted'); }
				} else {
					setupTitle.textContent = fnosOk ? '兼容 GPT 未切换' : '兼容 GPT 布局';
					setupSub.textContent = fnosOk
						? '当前为 fnOS 布局。安装 iNextOS、IMWrt 或普通 OpenWrt 前需先切回兼容 GPT 并重启。'
						: 'p27 1 GiB 过渡 · p28 3 GiB 数据区 · p29 自动填满剩余空间。写入后需重启回到过渡固件再安装。';
					btnGpt.textContent = fnosOk ? '切换到兼容 GPT' : '刷入兼容 GPT';
					btnGpt.className = fnosOk ? 'rcf-btn' : 'rcf-btn primary';
					if (setupBadge) { setupBadge.textContent = fnosOk ? '需切换' : '未初始化'; setupBadge.className = 'rcf-badge ' + (fnosOk ? 'plain' : 'amber'); }
					if (setupCard) { setupCard.classList.remove('is-current'); setupCard.classList.toggle('is-muted', fnosOk); }
				}
			}
			if (fnosSetupCard && fnosSetupTitle && fnosSetupSub && btnGptFnos) {
				if (fnosOk) {
					fnosSetupTitle.textContent = 'fnOS GPT 已就绪';
					fnosSetupSub.textContent = 'p27 过渡 1 GiB · p28 下载区 3 GiB · p29 ' + (st.p29_gib || '10.00') + ' GiB 系统 · p30 ' + (st.p30_gib || '?') + ' GiB 存储（/vol1）。';
					btnGptFnos.textContent = '重写 fnOS GPT';
					btnGptFnos.className = 'rcf-btn ghost';
					if (fnosSetupBadge) { fnosSetupBadge.textContent = '当前布局'; fnosSetupBadge.className = 'rcf-badge blue'; }
					fnosSetupCard.classList.add('is-current');
					fnosSetupCard.classList.remove('is-muted');
				} else {
					fnosSetupTitle.textContent = 'fnOS 专用 GPT 布局';
					fnosSetupSub.textContent = 'p29 固定 10 GiB 作为 fnOS 系统 rootfs，p30 使用剩余空间作为 /vol1 存储。写入后需重启回到过渡固件，再安装 fnOS。';
					btnGptFnos.textContent = '刷入 fnOS GPT';
					btnGptFnos.className = legacyOk ? 'rcf-btn primary' : 'rcf-btn';
					if (fnosSetupBadge) { fnosSetupBadge.textContent = legacyOk ? '可切换' : '未初始化'; fnosSetupBadge.className = 'rcf-badge ' + (legacyOk ? 'blue' : 'amber'); }
					fnosSetupCard.classList.remove('is-current');
					fnosSetupCard.classList.toggle('is-muted', !legacyOk);
				}
			}

			/* validity chips under hero */
			if (slotValidityEl) {
				slotValidityEl.textContent = '';
				slotValidityEl.appendChild(E('span', { 'class': 'rcf-chip ' + (slotOk.a ? 'ok' : 'bad') }, [ '槽 A ' + (slotOk.a ? '可启动' : '校验失败') ]));
				slotValidityEl.appendChild(E('span', { 'class': 'rcf-chip ' + (slotOk.b ? 'ok' : 'bad') }, [ '槽 B ' + (slotOk.b ? '可启动' : '校验失败') ]));
				if (slot === 'A' || slot === 'B') slotValidityEl.appendChild(E('span', { 'class': 'rcf-chip info' }, [ '当前运行：' + slotLabel(slot) ]));
				slotValidityEl.appendChild(E('span', { 'class': 'rcf-chip plain ' + (layoutKnown ? 'ok' : 'warn') }, [ layoutKnown ? (legacyOk ? 'GPT 兼容布局' : 'GPT fnOS 专用布局') : 'GPT 其他布局' ]));
				slotValidityEl.appendChild(E('span', { 'class': 'rcf-chip plain' + (state === 'failed' ? ' bad' : '') }, [ state === 'failed' ? '上次任务失败' : (busy ? '任务执行中' : '安装器空闲') ]));
			}

			/* slot cards */
			[ [ slotAEl, 'A' ], [ slotBEl, 'B' ] ].forEach(function(pair) {
				var el = pair[0], key = pair[1];
				if (!el) return;
				var current = (slot === key);
				var ok = (key === 'A') ? slotOk.a : slotOk.b;
				el.classList.toggle('is-current', current);
				el.classList.toggle('is-invalid', !ok);
				var curChip = el.querySelector('[data-current-chip]');
				if (curChip) curChip.hidden = !current;
				var validChip = el.querySelector('[data-valid-chip]');
				if (validChip) {
					validChip.textContent = ok ? '校验通过' : '校验失败';
					validChip.className = 'rcf-chip ' + (ok ? 'ok' : 'bad');
				}
			});
			var slotBFactData = slotFactEls.B && slotFactEls.B['下载 / 数据'];
			if (slotBFactData) {
				slotBFactData.textContent = fnosOk
					? ('p28 3 GiB · p29 10 GiB 系统 · p30 ' + (st.p30_gib || '—') + ' GiB 存储')
					: ('p28 3 GiB · p29 ' + (st.p29_gib || '—') + ' GiB');
			}

			/* Git 当前固件与构建时间 */
			setGitInfo(tagInfoInx, st.inextos_mainline_tag || '', st.inextos_tag_state || '');
			setGitInfo(tagInfoFnos, st.fnos_mainline_tag || '', st.fnos_tag_state || '');
			setGitInfo(tagInfoYes, st.imwrt_yes_tag || '', st.imwrt_yes_tag_state || '');
			setGitInfo(tagInfoNo, st.imwrt_no_tag || '', st.imwrt_no_tag_state || '');

			/* inputs */
			if (mirrorInput && mirrorInput.dataset.edited !== '1' && st.mirror !== undefined) mirrorInput.value = st.mirror || '';

			/* buttons */
			var installDisabled = busy || !legacyOk;
			var fnosInstallDisabled = busy || !fnosOk;
			if (refreshBtn) refreshBtn.disabled = busy;
			if (btnRefreshTags) btnRefreshTags.disabled = busy;
			if (btnGpt) btnGpt.disabled = busy;
			if (btnGptFnos) btnGptFnos.disabled = busy;
			if (btnInxMainlineFw) btnInxMainlineFw.disabled = installDisabled;
			if (btnFnosMainlineFw) btnFnosMainlineFw.disabled = fnosInstallDisabled;
			if (btnImwrtYesFw) btnImwrtYesFw.disabled = installDisabled;
			if (btnImwrtNoFw) btnImwrtNoFw.disabled = installDisabled;
			if (btnOpenwrtUpload) btnOpenwrtUpload.disabled = installDisabled;
			if (btnOpenwrtUrl) btnOpenwrtUrl.disabled = installDisabled;
			preflightButtons.forEach(function(b) { b.disabled = busy; });
			if (btnBootA) btnBootA.disabled = busy || !slotOk.a;
			if (btnPinA) btnPinA.disabled = busy || !slotOk.a;
			if (btnBootB) btnBootB.disabled = busy || !slotOk.b;
			if (btnPinB) btnPinB.disabled = busy || !slotOk.b;
			if (btnReboot) btnReboot.disabled = busy;
			if (btnRestoreInx) btnRestoreInx.disabled = installDisabled;
			if (btnRestoreFnos) btnRestoreFnos.disabled = fnosInstallDisabled;
			if (btnRestoreImwrt) btnRestoreImwrt.disabled = installDisabled;
			if (btnSaveMirror) btnSaveMirror.disabled = busy;
		}

		/* ------------------------------------------------------------ tasks */
		function createTaskNode(t) {
			var icon = E('span', { 'class': 'fwi-icon' }, [ '↻' ]);
			var title = E('span', { 'class': 'fwi-title' }, [ t.title ]);
			var right = E('span', { 'class': 'fwi-right' }, [ '' ]);
			var fill = E('div', { 'class': 'fwi-fill' });
			var track = E('div', { 'class': 'fwi-track' }, [ fill ]);
			var meta = E('div', { 'class': 'fwi-meta' }, [ '' ]);
			var detail = E('div', { 'class': 'fwi-detail' }, [ '' ]);
			var card = E('div', { 'class': 'fwi-task is-running' }, [
				E('div', { 'class': 'fwi-head' }, [
					E('div', { 'class': 'fwi-name' }, [ icon, title ]),
					right
				]),
				track,
				meta,
				detail
			]);
			taskListEl.appendChild(card);
			var node = { card: card, icon: icon, title: title, right: right, fill: fill, track: track, meta: meta, detail: detail };
			taskNodes[t.id] = node;
			return node;
		}

		function updateTaskNode(t) {
			var node = taskNodes[t.id] || createTaskNode(t);
			var state = (t.state === 'done' || t.state === 'failed') ? t.state : 'running';
			var pct = (typeof t.percent === 'number' && !isNaN(t.percent)) ? t.percent : -1;
			var clamped = Math.max(0, Math.min(100, pct));
			var dur = Math.max(0, (t.end || 0) - (t.start || 0));
			var durText = dur > 0 ? fmtDuration(dur) : '';

			node.card.className = 'fwi-task is-' + state;
			node.icon.textContent = state === 'done' ? '✓' : (state === 'failed' ? '✕' : '↻');
			node.title.textContent = t.title || '任务';

			if (state === 'running') {
				node.right.textContent = pct >= 0 ? Math.floor(clamped) + '%' : '进行中';
				if (pct < 0) {
					node.track.classList.add('is-indet');
					node.fill.style.width = '100%';
				} else {
					node.track.classList.remove('is-indet');
					node.fill.style.width = clamped + '%';
				}
			} else if (state === 'done') {
				node.right.textContent = '完成' + (durText ? ' · ' + durText : '');
				node.track.classList.remove('is-indet');
				node.fill.style.width = '100%';
			} else {
				node.right.textContent = '失败' + (durText ? ' · ' + durText : '');
				node.track.classList.remove('is-indet');
				node.fill.style.width = (pct >= 0 ? clamped : 100) + '%';
			}

			var metaParts = [];
			if (state === 'running') {
				if (t.total > 0) {
					metaParts.push('已下载 ' + fmtBytes(t.bytes) + ' / ' + fmtBytes(t.total));
					if (t.speed > 0) metaParts.push(fmtSpeed(t.speed));
				} else if (t.bytes > 0) {
					metaParts.push('已下载 ' + fmtBytes(t.bytes));
					if (t.speed > 0) metaParts.push(fmtSpeed(t.speed));
				}
				if (metaParts.length && durText) metaParts.push('已用时 ' + durText);
			} else if (state === 'done') {
				if (t.total > 0) metaParts.push('大小 ' + fmtBytes(t.total));
				else if (t.bytes > 0) metaParts.push('大小 ' + fmtBytes(t.bytes));
			} else if (state === 'failed') {
				if (t.total > 0) metaParts.push('已下载 ' + fmtBytes(t.bytes) + ' / ' + fmtBytes(t.total));
				else if (t.bytes > 0) metaParts.push('已下载 ' + fmtBytes(t.bytes));
			}
			node.meta.textContent = metaParts.join(' · ');
			node.meta.style.display = metaParts.length ? 'block' : 'none';
			node.detail.textContent = t.detail || '';
			node.detail.style.display = t.detail ? 'block' : 'none';
		}

		function renderTasks(tasks) {
			lastTasks = tasks || [];
			if (!taskListEl) return;
			if (!lastTasks.length) {
				if (taskListEl.children.length) taskListEl.textContent = '';
				taskNodes = {};
				currentJobKey = null;
				if (emptyEl) emptyEl.style.display = 'block';
				return;
			}
			if (emptyEl) emptyEl.style.display = 'none';
			var jobKey = lastTasks[0].id + '@' + lastTasks[0].start;
			if (currentJobKey && currentJobKey !== jobKey) {
				taskListEl.textContent = '';
				taskNodes = {};
				dockDismissed = false;
			}
			currentJobKey = jobKey;
			lastTasks.forEach(updateTaskNode);
		}

		function applyResult(st, tasks) {
			if (!resultEl) return;
			var state = st.state || 'idle';
			if (!tasks || !tasks.length) {
				if (state === 'done' || state === 'failed') {
					resultEl.className = 'fwi-result ' + (state === 'failed' ? 'is-failed' : 'is-done');
					resultEl.textContent = state === 'failed' ? ('处理失败 ✕ ' + (st.step || '请查看日志')) : ('处理完成 ✅ ' + (st.step || '请按提示操作'));
					resultEl.style.display = 'block';
				} else {
					resultEl.style.display = 'none';
				}
				return;
			}
			var active = tasks.some(function(t) { return t.state !== 'done' && t.state !== 'failed'; });
			if (active) { resultEl.style.display = 'none'; return; }
			var failed = tasks.filter(function(t) { return t.state === 'failed'; }).length;
			var done = tasks.filter(function(t) { return t.state === 'done'; }).length;
			var ok = failed === 0 && state !== 'failed';
			resultEl.className = 'fwi-result ' + (ok ? 'is-done' : 'is-failed');
			resultEl.textContent = ok
				? ('处理完成 ✅ 共 ' + done + ' 项，已全部完成。' + (st.step || '请按提示操作。'))
				: ('处理结束：' + done + ' 项完成，' + failed + ' 项失败。请查看失败项与原始日志。');
			resultEl.style.display = 'block';
		}

		function updateDock(st, tasks) {
			if (!dock) return;
			st = st || lastStatus;
			tasks = tasks || lastTasks;
			var state = st.state || 'idle';
			var busy = (st.running === '1') || state === 'starting' || state === 'running';
			if (busy) dockDismissed = false;
			var show = (busy || state === 'done' || state === 'failed') && !dockDismissed && activeTab !== 'maint';
			dock.classList.toggle('is-visible', show);
			if (!show) return;

			var pct = busy ? aggregatePct(tasks) : (state === 'failed' ? aggregatePct(tasks) : 100);
			dock.classList.toggle('is-done', state === 'done' && !busy);
			dock.classList.toggle('is-failed', state === 'failed' && !busy);
			dockIcon.textContent = busy ? '↻' : (state === 'failed' ? '✕' : '✓');
			dockTitle.textContent = busy ? '正在执行安装任务' : (state === 'failed' ? '任务失败' : '任务完成');
			dockPct.textContent = busy ? (pct >= 0 ? pct + '%' : '进行中') : (state === 'failed' ? '请查看日志' : '100%');
			dockStep.textContent = st.step || (busy ? '请勿断电或关闭页面' : '请按提示操作');
			if (pct >= 0 && !(busy && pct < 0)) {
				dockBar.classList.remove('is-indet');
				dockFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
			} else {
				dockBar.classList.add('is-indet');
				dockFill.style.width = '100%';
			}
		}

		/* ------------------------------------------------------------ refresh */
		function refresh() {
			return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
				applyStatus(res[0]);
				renderTasks(res[1]);
				applyResult(res[0], res[1]);
				updateDock(res[0], res[1]);
				checkGptJob(res[0], res[1]);
				lastLog = res[2] || '';
				if (logEl && lastLog !== logEl.textContent) {
					logEl.textContent = lastLog || '(暂无日志)';
					if (logDetails && logDetails.open) logEl.scrollTop = logEl.scrollHeight;
				}
			});
		}

		function refreshTags() {
			if (preflightBusy) return;
			preflightBusy = true;
			if (stepEl) stepEl.textContent = '正在连接 GitHub 获取最新固件信息…';
			var loading = loadingDialog({
				title: '正在获取最新 Git 信息',
				message: '正在通过 GitHub 直连检查各固件最新 Release，请稍候…',
				hint: '完成后自动关闭此提示'
			});
			fs.exec('/usr/sbin/fwinstaller', [ 'refresh-tags' ]).then(function(r) {
				loading.close();
				preflightBusy = false;
				if (r.code !== 0) alertDialog('启动获取失败', r.stderr || r.stdout || ('exit ' + r.code));
				return refresh();
			}).catch(function(e) {
				loading.close();
				preflightBusy = false;
				alertDialog('调用失败', String(e));
				refresh();
			});
		}

		function prefetchTagsSilent() {
			if (tagFetching) return;
			tagFetching = true;
			fs.exec('/usr/sbin/fwinstaller', [ 'refresh-tags' ]).then(function() {
				tagFetching = false;
				refresh();
			}).catch(function() { tagFetching = false; });
		}

		function showPreflight(text) {
			if (!preflightEl) return;
			preflightEl.textContent = text || '(无输出)';
			preflightEl.style.display = 'block';
		}
		function doPreflight(sys, tag) {
			if (stepEl) stepEl.textContent = '正在执行安装前预检…';
			showPreflight('正在执行安装前预检，请稍候（会检查 GitHub Release 可达性）…');
			return fs.exec('/usr/sbin/fwinstaller', [ 'preflight', sys, tag || '' ]).then(function(r) {
				var out = r.stdout || '';
				if (r.stderr) out += '\n' + r.stderr;
				var ok = (r.code === 0 && out.indexOf('result=pass') >= 0);
				showPreflight(out);
				return { ok: ok, out: out };
			}).catch(function(e) {
				showPreflight('预检调用失败：' + e);
				return { ok: false, out: String(e) };
			});
		}
		function preflightOnly(sys, tag) {
			if (preflightBusy) return;
			preflightBusy = true;
			if (stepEl) stepEl.textContent = '正在执行安装前预检…';
			var loading = loadingDialog({
				title: '正在执行安装前预检',
				message: '正在连接 GitHub 检查 ' + fwName(sys) + ' 的最新 Release、GPT 布局与槽位容量…'
			});
			doPreflight(sys, tag).then(function(pf) {
				loading.close();
				preflightBusy = false;
				alertDialog(pf.ok ? '安装前预检通过' : '安装前预检未通过', pf.out || (pf.ok ? '预检通过' : '预检失败'));
			}).catch(function(e) {
				loading.close();
				preflightBusy = false;
				alertDialog('预检调用失败', String((e && e.message) || e));
				refresh();
			});
		}

		function runCmd(args, confirmOpts) {
			confirmDialog(confirmOpts).then(function(ok) {
				if (!ok) return;
				fs.exec('/usr/sbin/fwinstaller', args).then(function(r) {
					if (r.code !== 0) alertDialog('启动失败', r.stderr || r.stdout || ('exit ' + r.code));
					refresh();
				}).catch(function(e) { alertDialog('调用失败', String(e)); });
			});
		}
		function gptDoneDialog(target, ok, step) {
			var isFnos = target === 'fnos';
			var label = isFnos ? 'fnOS GPT' : '兼容 GPT';
			if (!ok) {
				alertDialog(label + ' 写入失败', step || '后台任务失败，请打开维护与日志查看详情。');
				return;
			}
			var detail = isFnos
				? 'fnOS 专用 GPT 已写入完成：p29 固定 10 GiB 系统 rootfs，p30 剩余空间作为 fnOS 存储（/vol1）。'
				: '兼容 GPT 已写入完成：p27 过渡 1 GiB、p28 下载区 3 GiB、p29 自动填满剩余空间。';
			detail += '\n\n主/备 BOOTCONFIG 已强制设为槽 B，重启固定回到本过渡固件。';
			confirmDialog({
				title: label + ' 写入完成，需要重启',
				message: detail + '\n\nGPT 分区表需要重启回到本过渡固件后才能生效；重启前请不要安装目标系统。',
				cancelLabel: '稍后重启',
				confirmLabel: '立即重启',
				single: false
			}).then(function(doReboot) {
				if (!doReboot) return;
				fs.exec('/usr/sbin/fwinstaller', [ 'reboot' ]).then(function(r) {
					if (r.code !== 0) alertDialog('重启失败', r.stderr || r.stdout || ('exit ' + r.code));
				}).catch(function(e) { alertDialog('重启调用失败', String(e)); });
			});
		}
		function checkGptJob(st, tasks) {
			if (!gptPending) return;
			var state = (st && st.state) || 'idle';
			if (state === 'starting' || state === 'running' || (st && st.running === '1')) return;
			if (state !== 'done' && state !== 'failed') return;
			var pending = gptPending;
			gptPending = null;
			gptDoneDialog(pending.target, state === 'done', st && st.step);
		}
		function runGptCmd(target, confirmOpts) {
			confirmDialog(confirmOpts).then(function(ok) {
				if (!ok) return;
				gptPending = { target: target, startedAt: Date.now() };
				fs.exec('/usr/sbin/fwinstaller', [ 'gpt', target ]).then(function(r) {
					if (r.code !== 0) {
						gptPending = null;
						alertDialog('启动失败', r.stderr || r.stdout || ('exit ' + r.code));
						return;
					}
					refresh();
				}).catch(function(e) {
					gptPending = null;
					alertDialog('调用失败', String(e));
				});
			});
		}
		function startGptFnos() {
			runGptCmd('fnos', {
				title: '写入 fnOS 专用 GPT？',
				confirmLabel: '写入 fnOS GPT',
				danger: true,
				message: '按当前 eMMC 实际容量重写为 fnOS 专用 GPT：\n\n• p1～p26 保持不变\n• p27 = 1 GiB 过渡固件（rootfs_1）\n• p28 = 3 GiB 下载区\n• p29 = 固定 10 GiB fnOS 系统 rootfs\n• p30 = 自动填满剩余空间，作为 fnOS 存储（/vol1）\n\n使用过渡固件内置的 fnOS GPT 模板与统一 fwgpt 工具；p27～p30 原有数据会失效。写入完成后会弹窗提示重启，重启回到本过渡固件后再安装 fnOS。'
			});
		}
		function startGpt() {
			runGptCmd('inextos', {
				title: '写入兼容 GPT？',
				confirmLabel: '写入 GPT',
				danger: true,
				message: '按当前 eMMC 实际容量重写 GPT：\n\n• p1～p26 保持不变\n• p27 = 1 GiB 过渡固件（rootfs_1）\n• p28 = 3 GiB 下载 / kmod 区\n• p29 = 自动填满剩余空间（64/128/256G 自适应）\n• p18 保留给普通固件 / IMWrt rootfs\n\nU-Boot 与 GPT 必须成对使用，请确认已刷入配套新版双启动 U-Boot。p27～p29 原有数据会失效。写入完成后会弹窗提示重启，重启回到本过渡固件后再安装系统。'
			});
		}
		function fwName(sys) {
			if (sys === 'imwrt-yes') return 'IMWrt WiFi-YES';
			if (sys === 'imwrt-no') return 'IMWrt WiFi-NO';
			if (sys === 'inextos-mainline' || sys.indexOf('inextos') === 0) return 'iNextOS 主线测试版';
			if (sys === 'fnos-mainline' || sys.indexOf('fnos') === 0) return 'fnOS 主线测试版';
			return sys;
		}
		function startFw(sys) {
			if (preflightBusy) return;
			preflightBusy = true;
			var name = fwName(sys);
			if (stepEl) stepEl.textContent = '正在执行安装前预检…';
			var loading = loadingDialog({
				title: '正在准备刷入 ' + name,
				message: '第 1/2 步：正在连接 GitHub 检查最新 Release、GPT 布局与槽位容量…'
			});
			doPreflight(sys, '').then(function(pf) {
				loading.close();
				preflightBusy = false;
				if (!pf.ok) {
					alertDialog('预检未通过，已取消安装', pf.out || '请检查网络、GPT 布局与槽位容量后重试。');
					refresh();
					return;
				}
				var msg, title;
				if (sys.indexOf('imwrt-') === 0) {
					title = '刷入 ' + name + '？';
					msg = '版本：最新 Release\n\n将先格式化 p28 并挂载，再尝试把旧 /etc/config 备份到 p28/fwinstaller-backup，然后格式化 p29；下载 sysupgrade 与同批 kmod，将 kmod 解压到 /mnt/mmcblk0p28/packages/，然后把 kernel/root 直接写入 p16 内核与 p18 rootfs。\n\n完成后自动切回槽 A 并重启；p27 过渡固件保留。刷写期间请勿断电。';
				} else if (sys.indexOf('fnos') === 0) {
					title = '刷入 ' + name + '？';
					msg = '版本：最新 Release（实验性移植，仅用于测试）\n\n将先格式化 p28 并挂载，再尝试备份旧 /etc 到 p28/fwinstaller-backup，然后格式化 p29 与 p30；下载 fnOS 内核与 rootfs 并写入 p16 内核与 p29 系统（p29 固定 10 GiB 系统 rootfs，p30 作为 fnOS 存储 /vol1）。\n\n不会修改 p18 与 p27 过渡固件，也不会自动重启；完成后请手动重启。系统为只开放 wan 单网口的轻 NAS（首次启动由上级路由器 DHCP 分配 IPv4/IPv6），lan1/lan2/lan3 与 eth0 仅在 fnOS 原生网络设置页展示状态、不参与网口设置；无 WiFi AP、无 NAT、无 DHCP 服务，不再固定 192.168.1.1；请在主路由 DHCP 客户端列表查看 fnOS 的 IP。异常请回退槽 B。刷写期间请勿断电。';
				} else {
					title = '刷入 ' + name + '？';
					msg = '版本：最新 Release\n\n将先格式化 p28 并挂载，再尝试备份旧 /etc 到 p28/fwinstaller-backup，然后格式化 p29；下载 Release 并写入 p16 内核与 p29 系统。\n\n不会修改 p18 与 p27 过渡固件，也不会自动重启；完成后请手动重启。刷写期间请勿断电。';
				}
				runCmd([ 'start', sys, '' ], { title: title, message: msg, confirmLabel: '开始刷写', danger: true });
			}).catch(function(e) {
				loading.close();
				preflightBusy = false;
				alertDialog('预检调用失败', String((e && e.message) || e));
				refresh();
			});
		}
		function submitOpenwrtFlash(file) {
			if (stepEl) stepEl.textContent = '正在启动普通固件刷写任务…';
			return fs.exec('/usr/sbin/fwinstaller', [ 'start-openwrt', file ]).then(function(r) {
				if (r.code !== 0) {
					alertDialog('刷写任务启动失败', (r.stderr || r.stdout || ('exit ' + r.code)).trim());
					refresh();
					return;
				}
				refresh();
			}).catch(function(e) {
				alertDialog('调用失败', String(e));
				refresh();
			});
		}

		function startOpenwrtUpload() {
			var f = (openwrtFile && openwrtFile.files && openwrtFile.files[0]) || null;
			if (!f) {
				alertDialog('未选择固件', '请先选择一个普通 OpenWrt / ImmortalWrt 固件文件（sysupgrade tar 或 factory.bin）。');
				return;
			}
			confirmDialog({
				title: '上传并刷入槽 A？',
				confirmLabel: '上传并刷入',
				danger: true,
				message: '文件：' + f.name + '（' + (f.size / 1048576).toFixed(1) + ' MiB）\n\n浏览器会先把固件上传到 p28/upload/openwrt-upload.bin，上传完成后立即拆分/解包并写入 p16 内核 + p18 rootfs，保留 p17/p27 过渡固件与 p28 数据；p29 若尚无文件系统会先创建 ext4 数据盘。完成后自动切槽 A 并重启，刷写期间请勿断电或锁屏。'
			}).then(function(ok) {
				if (!ok) return;
				if (stepEl) stepEl.textContent = '正在准备 p28 上传目录…';
				return fs.exec('/usr/sbin/fwinstaller', [ 'prepare-upload' ]).then(function(r) {
					if (r.code !== 0) throw new Error((r.stderr || r.stdout || ('exit ' + r.code)).trim());
					var dir = (r.stdout || '').trim().split(/\r?\n/).filter(function(x) { return x.length > 0; }).pop();
					if (!dir) throw new Error('无法获取 p28 上传目录');
					var dest = dir.replace(/\/+$/, '') + '/openwrt-upload.bin';
					return ui.uploadFile(dest, null, '上传完成后将自动启动槽 A 刷写').then(function() {
						return submitOpenwrtFlash(dest);
					});
				}).catch(function(e) {
					alertDialog('上传失败', String((e && e.message) || e));
					if (stepEl) stepEl.textContent = '';
					refresh();
				});
			});
		}

		function startOpenwrtUrl() {
			var url = (openwrtUrl && openwrtUrl.value || '').trim();
			if (!url) {
				alertDialog('缺少下载地址', '请输入普通 OpenWrt / ImmortalWrt 固件的 http:// 或 https:// 下载地址。');
				return;
			}
			if (!/^https?:\/\//i.test(url)) {
				alertDialog('地址格式错误', '下载地址必须以 http:// 或 https:// 开头。');
				return;
			}
			confirmDialog({
				title: '从网址下载并刷入槽 A？',
				confirmLabel: '下载并刷入',
				danger: true,
				message: '地址：' + url + '\n\n后台会让路由器直接下载固件到 p28/upload/，下载完成后自动识别 sysupgrade tar 或 QCA factory.bin，拆分/解包写入 p16 内核 + p18 rootfs；保留 p17/p27 过渡固件与 p28 数据，p29 若尚无文件系统会先创建 ext4 数据盘。完成后自动切槽 A 并重启，刷写期间请勿断电。'
			}).then(function(ok) {
				if (!ok) return;
				if (stepEl) stepEl.textContent = '正在启动固件下载与刷写任务…';
				return fs.exec('/usr/sbin/fwinstaller', [ 'start-openwrt-url', url ]).then(function(r) {
					if (r.code !== 0) {
						alertDialog('启动下载任务失败', (r.stderr || r.stdout || ('exit ' + r.code)).trim());
						refresh();
						return;
					}
					refresh();
				}).catch(function(e) {
					alertDialog('调用失败', String(e));
					refresh();
				});
			});
		}

		function startKernelOnly() {
			runCmd([ 'start-kernel-only', '' ], {
				title: '仅更新 iNextOS 内核与模块？',
				confirmLabel: '更新内核',
				message: '只更新 p16 内核和 p29 中的 lib/modules/，不格式化 p28/p29，不改 /etc 与其他文件。完成后切回槽 A，需要手动重启。\n\n将使用最新 Release；请确认当前 iNextOS 根文件系统版本与目标 Release 匹配，避免内核与模块版本不一致。'
			});
		}
	function runAction(args, confirmOpts, rebooting, okMsg) {
			confirmDialog(confirmOpts).then(function(ok) {
				if (!ok) return;
				fs.exec('/usr/sbin/fwinstaller', args).then(function(r) {
					if (r.code !== 0) {
						alertDialog('操作失败', r.stderr || r.stdout || ('exit ' + r.code));
						refresh();
						return;
					}
					alertDialog(rebooting ? '命令已提交' : '操作完成', (r.stdout || okMsg || '操作完成').trim());
					if (!rebooting) refresh();
				}).catch(function(e) {
					if (rebooting) alertDialog('设备正在重启', okMsg || '设备正在重启，请稍后刷新页面。');
					else alertDialog('调用失败', String(e));
				});
			});
		}
		function slotFullLabel(slot) {
			return slot === 0
				? '槽 A（p16 内核 + p18 rootfs / iNextOS、fnOS 使用 p29）'
				: '槽 B（p17 内核 + p27 rootfs_1 过渡固件）';
		}
		function rebootNow() {
			runAction([ 'reboot' ], {
				title: '立即重启设备？',
				confirmLabel: '重启',
				danger: true,
				message: '不会改变当前启动槽，设备将按当前 BOOTCONFIG 槽位重新启动。请确保没有安装任务在运行。'
			}, true, '设备将在 1 秒后重启。');
		}
		function bootSlot(slot) {
			runAction([ 'boot', String(slot) ], {
				title: '切换到' + (slot === 0 ? '槽 A' : '槽 B') + '并重启？',
				confirmLabel: '切换并重启',
				danger: true,
				message: '目标：' + slotFullLabel(slot) + '\n\n会先校验目标槽内核与 rootfs 有效性，通过后写入主/备 BOOTCONFIG 并立即重启进入该槽。'
			}, true, '已写入启动槽，设备将在 1 秒后重启进入' + slotFullLabel(slot) + '。');
		}
		function pinSlot(slot) {
			runAction([ 'set-slot', String(slot) ], {
				title: '把默认启动槽固定为' + (slot === 0 ? '槽 A' : '槽 B') + '？',
				confirmLabel: '设为默认',
				message: '目标：' + slotFullLabel(slot) + '\n\n会先校验目标槽有效性，只写入主/备 BOOTCONFIG，不立即重启；下次重启进入该槽。'
			}, false);
		}
		function restoreConfig(mode) {
			var label = mode === 'inextos' ? 'iNextOS /etc 配置' : (mode === 'fnos' ? 'fnOS /etc 配置' : 'IMWrt /etc/config 配置');
			runAction([ 'restore-config', mode ], {
				title: '恢复 ' + label + '？',
				confirmLabel: '恢复配置',
				danger: true,
				message: '将使用 p28/fwinstaller-backup/ 中最新一份对应备份，直接解压/覆盖到目标系统的配置目录。\n\n请确认当前确实需要回退配置；此操作不会重启。'
			}, false);
		}
		function saveMirror() {
			var val = (mirrorInput && mirrorInput.value || '').trim();
			fs.exec('/usr/sbin/fwinstaller', [ 'set-mirror', val ]).then(function(r) {
				alertDialog(r.code === 0 ? '已保存' : '保存失败', (r.stdout || r.stderr || (r.code === 0 ? '镜像前缀已更新' : ('exit ' + r.code))).trim());
				if (mirrorInput) mirrorInput.dataset.edited = '0';
				refresh();
			}).catch(function(e) { alertDialog('调用失败', String(e)); });
		}
		function reloadHistoryAndBackups() {
			if (btnReloadHist) btnReloadHist.disabled = true;
			Promise.all([ loadHistory(), loadBackups() ]).then(function(res) {
				if (historyEl) historyEl.textContent = res[0] || '(暂无安装历史)';
				if (backupsEl) backupsEl.textContent = res[1] || '(暂无配置备份)';
				if (btnReloadHist) btnReloadHist.disabled = false;
			}).catch(function() {
				if (btnReloadHist) btnReloadHist.disabled = false;
			});
		}
		function downloadLog() {
			try {
				var blob = new Blob([ lastLog || '' ], { type: 'text/plain' });
				var a = document.createElement('a');
				a.href = URL.createObjectURL(blob);
				a.download = 'fwinstaller.log';
				document.body.appendChild(a);
				a.click();
				document.body.removeChild(a);
				setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
			} catch (e) {
				alertDialog('导出日志失败', String(e));
			}
		}

		/* ------------------------------------------------------------ UI builders */
		function metric(label, value, sub, mono, warn) {
			var v = nodeText('div', 'rcf-metric-v' + (mono ? ' mono' : '') + (warn ? ' rcf-warn' : ''), value || '—');
			var s = nodeText('div', 'rcf-metric-s', sub || '');
			var box = E('div', { 'class': 'rcf-metric' }, [
				nodeText('div', 'rcf-metric-k', label),
				v,
				s
			]);
			return { box: box, value: v, sub: s };
		}

		function makeTabs() {
			function tab(name, label) {
				var b = E('button', { 'type': 'button', 'class': 'rcf-tab' + (name === activeTab ? ' is-active' : ''), 'role': 'tab', 'aria-selected': name === activeTab ? 'true' : 'false', 'click': function() { switchTab(name); } }, [
					E('span', {}, [ label ])
				]);
				b.setAttribute('data-tab', name);
				tabButtons.push(b);
				return b;
			}
			tabsEl = E('div', { 'class': 'rcf-tabbar', id: 'rcf-deck-tabs', 'role': 'tablist', 'aria-label': '安装器分区' }, [
				tab('install', '系统安装'),
				tab('boot', '启动与槽位'),
				tab('maint', '维护与日志')
			]);
			tabsEl.addEventListener('keydown', function(ev) {
				if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
				var idx = tabButtons.indexOf(document.activeElement);
				if (idx < 0) return;
				var next = tabButtons[(idx + (ev.key === 'ArrowRight' ? 1 : tabButtons.length - 1)) % tabButtons.length];
				next.focus();
				switchTab(next.getAttribute('data-tab'));
			});
			return tabsEl;
		}

		function versionControls(cfg) {
			var gitInfo = E('div', { 'class': 'rcf-git-info' }, [ 'Git 当前固件：正在读取最新 Release 信息…' ]);
			if (cfg.infoSetter) cfg.infoSetter(gitInfo);

			var preBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ghost small', 'click': function() { preflightOnly(cfg.sys, ''); } }, [ '预检' ]);
			preflightButtons.push(preBtn);
			var installBtn = E('button', { 'type': 'button', 'class': 'rcf-btn primary', 'click': function() { startFw(cfg.sys); } }, [ cfg.installLabel || '刷入此版本' ]);
			cfg.btnSetter(installBtn);

			return [
				gitInfo,
				E('div', { 'class': 'rcf-actions-row' }, [ preBtn, installBtn ])
			];
		}


		function osCard(cfg) {
			var titleKids = [ cfg.title ];
			if (cfg.badge) titleKids.push(nodeText('span', 'rcf-badge ' + (cfg.badgeClass || 'teal'), cfg.badge));
			return E('article', { 'class': 'rcf-os-card', 'data-accent': cfg.accent || 'teal' }, [
				E('div', { 'class': 'rcf-os-head' }, [
					nodeText('div', 'rcf-os-mark', cfg.mark || 'OS'),
					E('div', { 'class': 'rcf-os-titles' }, [
						E('h3', {}, titleKids),
						nodeText('p', '', cfg.subtitle || '')
					])
				]),
				nodeText('p', 'rcf-os-desc', cfg.desc || ''),
				E('div', { 'class': 'rcf-os-body' }, (cfg.controls || []).concat(cfg.extra || []))
			]);
		}

		function imwrtCard() {
			var yes = E('div', { 'class': 'rcf-variant' }, [
				E('div', { 'class': 'rcf-variant-head' }, [
					nodeText('h4', '', 'IMWrt WiFi-YES'),
					nodeText('span', 'rcf-badge blue', 'WiFi-YES')
				]),
				nodeText('p', '', 'ImmortalWrt master 无 NSS 常规无线版；固件与同批 kmod 离线包一起发布，由过渡安装器自动解压到 p28/packages。'),
				E('div', { 'class': 'rcf-stack' }, versionControls({
					sys: 'imwrt-yes',
					title: 'IMWrt WiFi-YES',
					infoSetter: function(el) { tagInfoYes = el; },
					btnSetter: function(el) { btnImwrtYesFw = el; }
				}))
			]);
			var no = E('div', { 'class': 'rcf-variant' }, [
				E('div', { 'class': 'rcf-variant-head' }, [
					nodeText('h4', '', 'IMWrt WiFi-NO'),
					nodeText('span', 'rcf-badge purple', 'WiFi-NO')
				]),
				nodeText('p', '', 'ImmortalWrt master 无 NSS 无无线精简版；保留有线、USB、存储与基础网络栈，固件与同批 kmod 离线包一起发布。'),
				E('div', { 'class': 'rcf-stack' }, versionControls({
					sys: 'imwrt-no',
					title: 'IMWrt WiFi-NO',
					infoSetter: function(el) { tagInfoNo = el; },
					btnSetter: function(el) { btnImwrtNoFw = el; }
				}))
			]);
			var head = E('div', { 'class': 'rcf-card-head' }, [
				E('div', { 'class': 'rcf-card-title' }, [
					nodeText('div', 'rcf-os-mark', 'W'),
					E('div', {}, [
						E('h3', {}, [ 'IMWrt 系列', nodeText('span', 'rcf-badge blue', '槽 A') ]),
						nodeText('p', 'rcf-os-titles', '')
					])
				])
			]);
			var rows = [
				nodeText('p', 'rcf-card-desc', '共用兼容 GPT：每次安装先格式化 p28 并挂载，尝试备份旧 /etc/config 到 p28/fwinstaller-backup，再格式化 p29；下载 sysupgrade 与同批 kmod，把 kmod 解压到 /mnt/mmcblk0p28/packages/，再将 kernel/root 直接写入 p16 内核与 p18 rootfs，完成后切回槽 A 并自动重启。p27 过渡固件保留，p29 保留为数据盘（目标系统首次启动后自动挂载）。'),
				E('div', { 'class': 'rcf-variant-grid' }, [ yes, no ])
			];
			return E('section', { 'class': 'rcf-card' }, [ head ].concat(rows));
		}

		function buildHero() {
			statusEl = E('span', { 'class': 'rcf-state-pill', 'data-state': 'idle' }, [ '空闲' ]);
			refreshBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ghost small', 'click': refresh }, [ '刷新' ]);
			btnRefreshTags = E('button', { 'type': 'button', 'class': 'rcf-btn ghost small', 'click': refreshTags }, [ '刷新 Git 信息' ]);

			var mSlot = metric('当前启动槽', '…', '读取中…', false, false);
			slotMetricValue = mSlot.value; slotMetricSub = mSlot.sub;
			var mLayout = metric('GPT 布局', '…', '读取中…', false, false);
			layoutMetricValue = mLayout.value; layoutMetricSub = mLayout.sub; layoutMetricBox = mLayout.box;
			var mKernel = metric('过渡内核', '…', 'p17 槽引导内核', true, false);
			kernelMetricValue = mKernel.value;
			var mEmmc = metric('eMMC 健康', '…', '读取中…', false, false);
			emmcMetricValue = mEmmc.value; emmcMetricSub = mEmmc.sub; emmcMetricBox = mEmmc.box;

			slotValidityEl = E('div', { 'class': 'rcf-slot-validity' }, []);

			return E('section', { 'class': 'rcf-card rcf-hero' }, [
				E('div', { 'class': 'rcf-hero-top' }, [
					E('div', {}, [
						nodeText('div', 'rcf-eyebrow', 'AX1800 Pro · Slot B Recovery'),
						E('h2', {}, [ '过渡固件控制台' ]),
						nodeText('p', 'rcf-hero-sub', '双启动维护环境：安装目标系统、切换启动槽、恢复配置都在这里完成。当前位于槽 B（p17 内核 + p27 rootfs_1），不会覆盖槽 A 目标系统，除非你主动刷入。')
					]),
					E('div', { 'class': 'rcf-state-wrap' }, [ statusEl, refreshBtn, btnRefreshTags ])
				]),
				E('div', { 'class': 'rcf-metrics' }, [ mSlot.box, mLayout.box, mKernel.box, mEmmc.box ]),
				slotValidityEl
			]);
		}

		function buildSetupBar() {
			setupTitle = E('b', {}, [ '检查 GPT 布局…' ]);
			setupSub = E('span', {}, [ '' ]);
			setupBadge = E('span', { 'class': 'rcf-badge' }, [ '检查中' ]);
			btnGpt = E('button', { 'type': 'button', 'class': 'rcf-btn primary', 'click': startGpt }, [ '刷入兼容 GPT' ]);
			setupCard = E('div', { 'class': 'rcf-gpt-card' }, [
				E('div', { 'class': 'rcf-gpt-card-head' }, [
					E('div', { 'class': 'rcf-gpt-card-title' }, [
						nodeText('span', 'rcf-gpt-card-mark', 'GPT'),
						setupTitle
					]),
					setupBadge
				]),
				E('div', { 'class': 'rcf-setup-copy' }, [ setupSub ]),
				E('div', { 'class': 'rcf-gpt-card-foot' }, [ btnGpt ])
			]);

			fnosSetupTitle = E('b', {}, [ 'fnOS 专用 GPT 布局' ]);
			fnosSetupSub = E('span', {}, [ 'p29 固定 10 GiB 系统 rootfs；p30 剩余空间作为 /vol1 存储。' ]);
			fnosSetupBadge = E('span', { 'class': 'rcf-badge blue' }, [ 'fnOS' ]);
			btnGptFnos = E('button', { 'type': 'button', 'class': 'rcf-btn primary', 'click': startGptFnos }, [ '刷入 fnOS GPT' ]);
			fnosSetupCard = E('div', { 'class': 'rcf-gpt-card is-fnos' }, [
				E('div', { 'class': 'rcf-gpt-card-head' }, [
					E('div', { 'class': 'rcf-gpt-card-title' }, [
						nodeText('span', 'rcf-gpt-card-mark fn', 'fn'),
						fnosSetupTitle
					]),
					fnosSetupBadge
				]),
				E('div', { 'class': 'rcf-setup-copy' }, [ fnosSetupSub ]),
				E('div', { 'class': 'rcf-gpt-card-foot' }, [ btnGptFnos ])
			]);

			setupBar = E('section', { 'class': 'rcf-gpt-deck', 'aria-live': 'polite' }, [
				setupCard,
				fnosSetupCard
			]);
			return setupBar;
		}

		function buildInstallPanel() {
			var inxControls = versionControls({
				sys: 'inextos-mainline',
				title: 'iNextOS 主线测试版',
				infoSetter: function(el) { tagInfoInx = el; },
				btnSetter: function(el) { btnInxMainlineFw = el; }
			});
			var inxPartial = E('details', { 'class': 'rcf-details' }, [
				E('summary', {}, [ '局部升级：仅更新内核 + 模块（保留 p29）' ]),
				E('div', { 'class': 'rcf-details-body' }, [
					nodeText('span', 'rcf-hint', '只更新 p16 内核与 p29 的 lib/modules/，不格式化、不动 /etc 与其他文件；完成后切回槽 A，需要手动重启。请确认当前根文件系统版本与目标 Release 匹配。'),
					E('div', { 'class': 'rcf-actions-row' }, [
						E('button', { 'type': 'button', 'class': 'rcf-btn small', 'click': startKernelOnly }, [ '仅更新内核 + 模块' ])
					])
				])
			]);
			var inxCard = osCard({
				accent: 'teal',
				mark: 'i',
				title: 'iNextOS 主线测试版',
				badge: '主线测试',
				badgeClass: 'purple',
				subtitle: 'Linux 6.18 · Debian 13 rootfs · p16 + p29',
				desc: '基于 kernel.org 主线 Linux 6.18 与 iNextOS Debian 13 rootfs，独立于 OpenWrt 内核构建；板级补丁、ath11k 2.5 固件、L2TP 与 rootfs 修复已固化。每次刷写先格式化 p28 并挂载，尝试备份旧 /etc 到 p28/fwinstaller-backup，再格式化 p29；只写入 p16 内核与 p29 系统，保留 p18 与 p27 过渡固件。属于实验性测试版，遇到驱动/网络/WiFi 异常请保留日志继续迭代。',
				controls: inxControls,
				extra: [ inxPartial ]
			});

			var fnosControls = versionControls({
				sys: 'fnos-mainline',
				title: 'fnOS 主线测试版',
				infoSetter: function(el) { tagInfoFnos = el; },
				btnSetter: function(el) { btnFnosMainlineFw = el; }
			});
			var fnosCard = osCard({
				accent: 'blue',
				mark: 'fn',
				title: 'fnOS 主线测试版',
				badge: '主线测试',
				badgeClass: 'purple',
				subtitle: 'Linux 6.18 · fnOS 1.2.1011 Debian 12 rootfs · p16 + p29',
				desc: '实验性移植：基于官方 fnOS ARM64 1.2.1011 rootfs 适配亚瑟板级网络与主线内核，定位为只开放 wan 单网口的轻 NAS（无 WiFi AP、无 NAT、无 DHCP 服务）。需要先在上方卡片写入 fnOS 专用 GPT（p29 固定 10 GiB 系统 rootfs + p30 剩余空间 /vol1 存储）并重启回过渡固件，才能刷入。安装先格式化 p28 并挂载，尝试备份旧 /etc 到 p28/fwinstaller-backup，再格式化 p29 与 p30；只写入 p16 内核与 p29 系统，保留 p18 与 p27 过渡固件，完成后切回槽 A，需手动重启。首次启动自动扩容 p29，默认 SSH root/root；首次启动由上级路由器 DHCP 分配 IPv4/IPv6，lan1/lan2/lan3 与 eth0 只在 fnOS 原生网络设置页展示状态、不参与网口设置（不再固定 192.168.1.1，无 8099 WiFi 管理页），请在主路由 DHCP 客户端列表查看 fnOS 的 IP。异常请保留日志并回退槽 B。',
				controls: fnosControls
			});

			openwrtFile = E('input', {
				'type': 'file',
				'class': 'rcf-file',
				'accept': '.bin,.tar,.gz,.img,application/octet-stream',
				'aria-label': '选择普通 OpenWrt 或 ImmortalWrt 固件文件'
			});
			openwrtFileHint = nodeText('span', 'rcf-hint rcf-file-hint', '尚未选择文件；支持 sysupgrade tar 与 QCA factory.bin。');
			openwrtFile.addEventListener('change', function() {
				var f = openwrtFile.files && openwrtFile.files[0];
				openwrtFileHint.textContent = f ? ('已选择：' + f.name + '（' + (f.size / 1048576).toFixed(1) + ' MiB）') : '尚未选择文件；支持 sysupgrade tar 与 QCA factory.bin。';
			});
			btnOpenwrtUpload = E('button', { 'type': 'button', 'class': 'rcf-btn primary', 'click': startOpenwrtUpload }, [ '上传并刷入槽 A' ]);
			openwrtUrl = E('input', {
				'type': 'url',
				'class': 'rcf-input',
				'placeholder': 'https://example.com/immortalwrt-...-sysupgrade.bin 或 factory.bin',
				'autocomplete': 'off',
				'aria-label': '普通 OpenWrt 或 ImmortalWrt 固件下载网址'
			});
			btnOpenwrtUrl = E('button', { 'type': 'button', 'class': 'rcf-btn primary', 'click': startOpenwrtUrl }, [ '下载并刷入槽 A' ]);
			var owCard = osCard({
				accent: 'amber',
				mark: 'A',
				title: '普通 OpenWrt / ImmortalWrt',
				badge: '写入槽 A',
				badgeClass: 'amber',
				subtitle: 'p16 内核 + p18 rootfs · 支持 factory.bin',
				desc: '支持标准 sysupgrade tar（含 kernel/root）或 QCA factory.bin（FIT 内核 + squashfs rootfs，例如 VIKINGYFY / ImmortalWrt 构建）。可以浏览器直接上传，也可以填写 http/https 网址让路由器拉取下载；固件会先存到 p28/upload/，再直接拆分/解包写入 p16 内核与 p18 rootfs，不依赖 sysupgrade 分区选择；保留 p17/p27 过渡固件与 p28 数据。p29 若尚无文件系统会先格式化为 ext4 数据盘（已有文件系统保留），过渡固件会自动挂载到 /mnt/mmcblk0p29，目标系统需手动挂载。完成后自动切槽 A 并重启。',
				controls: [
					E('div', { 'class': 'rcf-actions-row' }, [
						nodeText('span', 'rcf-chip plain', 'sysupgrade tar'),
						nodeText('span', 'rcf-chip plain', 'factory.bin'),
						nodeText('span', 'rcf-chip plain', '浏览器上传 / 网址下载'),
						nodeText('span', 'rcf-chip plain', 'p29 自动准备')
					]),
					nodeText('label', 'rcf-field-label', '上传本地固件（浏览器传到 p28/upload/openwrt-upload.bin）'),
					E('div', { 'class': 'rcf-input-row' }, [ openwrtFile ]),
					openwrtFileHint,
					E('div', { 'class': 'rcf-actions-row' }, [ btnOpenwrtUpload ]),
					nodeText('label', 'rcf-field-label', '从网址下载固件（路由器直接下载到 p28/upload/）'),
					E('div', { 'class': 'rcf-input-row' }, [ openwrtUrl ]),
					E('div', { 'class': 'rcf-actions-row' }, [ btnOpenwrtUrl ])
				]
			});

			var notice = E('div', { 'class': 'rcf-notice info' }, [
				E('div', { 'class': 'rcf-notice-body' }, [
					E('strong', {}, [ '刷写前请确认网络与供电。' ]),
					nodeText('span', '', '固件较大，请确保路由器能访问 GitHub；iNextOS、fnOS 与 IMWrt 均通过 GitHub 直连从最新 Release 拉取安装，下载支持重试、断点续传与进度/已用时；普通 OpenWrt / ImmortalWrt 可上传本地固件或填写网址由路由器下载。刷写期间不要断电或关闭页面。')
				])
			]);

			return E('div', { 'class': 'rcf-panel', 'data-panel': 'install' }, [
				notice,
				inxCard,
				fnosCard,
				imwrtCard(),
				owCard
			]);
		}

		function buildSlotCard(letter, title, subtitle) {
			var currentChip = nodeText('span', 'rcf-chip info', '当前运行');
			currentChip.setAttribute('data-current-chip', '1');
			currentChip.hidden = true;
			var validChip = nodeText('span', 'rcf-chip ok', '校验通过');
			validChip.setAttribute('data-valid-chip', '1');
			var isA = letter === 'A';
			var bootBtn = E('button', { 'type': 'button', 'class': 'rcf-btn primary', 'click': function() { bootSlot(isA ? 0 : 1); } }, [ '切到 ' + letter + ' 并重启' ]);
			var pinBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ghost', 'click': function() { pinSlot(isA ? 0 : 1); } }, [ '设为默认启动槽' ]);
			if (isA) { btnBootA = bootBtn; btnPinA = pinBtn; } else { btnBootB = bootBtn; btnPinB = pinBtn; }
			var layoutIsFnos = lastStatus.layout === 'fnos';
			var facts = isA ? [
				[ '引导内核', 'p16 · 64 MiB 槽' ],
				[ '根文件系统', 'p18（普通固件 / IMWrt）或 p29（iNextOS / fnOS）' ],
				[ '分区用途', 'IMWrt 数据盘 p29；fnOS 存储 p30（/vol1）；iNextOS 下载分区 p28' ]
			] : [
				[ '引导内核', 'p17 · 64 MiB 槽' ],
				[ '根文件系统', 'p27 rootfs_1 · 1 GiB' ],
				layoutIsFnos
					? [ '下载 / 数据', 'p28 3 GiB · p29 10 GiB 系统 · p30 ' + (lastStatus.p30_gib || '—') + ' GiB 存储' ]
					: [ '下载 / 数据', 'p28 3 GiB · p29 ' + (lastStatus.p29_gib || '—') + ' GiB' ]
			];
			var factEls = {};
			var factNodes = facts.map(function(f) {
				var valEl = nodeText('b', '', f[1]);
				factEls[f[0]] = valEl;
				return E('div', { 'class': 'rcf-slot-fact' }, [ nodeText('span', '', f[0]), valEl ]);
			});
			slotFactEls[letter] = factEls;
			return E('article', { 'class': 'rcf-slot', 'data-slot': letter }, [
				E('div', { 'class': 'rcf-slot-head' }, [
					nodeText('div', 'rcf-slot-letter', letter),
					E('div', { 'class': 'rcf-slot-title' }, [ E('h3', {}, [ title ]), nodeText('p', '', subtitle) ]),
					E('div', { 'class': 'rcf-slot-tags' }, [ currentChip, validChip ])
				]),
				E('div', { 'class': 'rcf-slot-facts' }, factNodes),
				E('div', { 'class': 'rcf-slot-actions' }, [ bootBtn, pinBtn ])
			]);
		}

		function buildBootPanel() {
			slotAEl = buildSlotCard('A', '目标系统', 'p16 内核 · p18 rootfs / p29');
			slotBEl = buildSlotCard('B', '过渡固件（本环境）', 'p17 内核 · p27 rootfs_1');

			var intro = E('div', { 'class': 'rcf-notice' }, [
				E('div', { 'class': 'rcf-notice-body' }, [
					E('strong', {}, [ '切槽前会自动校验。' ]),
					nodeText('span', '', '“切到 X 并重启”会先检查目标槽内核魔数与 rootfs 文件系统，通过后写入主/备 BOOTCONFIG 并立即重启；“设为默认启动槽”只写配置不重启。校验不通过的槽位按钮会被禁用。')
				])
			]);

			var rebootCopy = E('div', { 'class': 'rcf-reboot-copy' }, [
				E('b', {}, [ '只重启，不切换启动槽' ]),
				E('span', {}, [ '按当前 BOOTCONFIG 重新启动设备。请确保没有安装任务在运行；如果刚刷完 iNextOS、fnOS 或普通 OpenWrt，重启后就会进入槽 A。' ])
			]);
			btnReboot = E('button', { 'type': 'button', 'class': 'rcf-btn danger', 'click': rebootNow }, [ '立即重启设备' ]);
			var rebootCard = E('section', { 'class': 'rcf-card rcf-reboot-card' }, [ rebootCopy, btnReboot ]);

			return E('div', { 'class': 'rcf-panel', 'data-panel': 'boot', hidden: true }, [
				intro,
				E('div', { 'class': 'rcf-slot-grid' }, [ slotAEl, slotBEl ]),
				rebootCard
			]);
		}

		function buildMaintPanel() {
			progressStatusEl = nodeText('div', 'rcf-summary-step', '状态：空闲 · 等待操作');
			resultEl = E('div', { 'class': 'fwi-result' }, [ '' ]);
			emptyEl = E('div', { 'class': 'fwi-empty' }, [ '点击其他标签页中的安装或启动按钮；执行后，这里会逐条显示格式化、下载、校验、解压与刷写进度。' ]);
			taskListEl = E('div', { 'class': 'fwi-list' }, []);

			preflightEl = E('pre', { 'class': 'rcf-pre', 'style': 'display:none' }, [ '' ]);
			var preflightDetails = E('details', { 'class': 'rcf-details', 'style': 'margin-top:10px' }, [
				E('summary', {}, [ '最近一次预检输出' ]),
				E('div', { 'class': 'rcf-details-body' }, [ preflightEl ])
			]);

			logEl = E('pre', { 'class': 'rcf-pre' }, [ '(暂无日志)' ]);
			logDetails = E('details', { 'class': 'rcf-details', 'style': 'margin-top:10px' }, [
				E('summary', {}, [ '原始日志（排错用）' ]),
				E('div', { 'class': 'rcf-details-body' }, [ logEl ])
			]);
			var exportBtn = E('button', { 'type': 'button', 'class': 'rcf-btn ghost small', 'click': downloadLog }, [ '导出当前日志' ]);

			var progressHead = E('div', { 'class': 'rcf-card-head' }, [
				E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ '执行进度' ]) ]),
				nodeText('span', 'rcf-muted', '每秒刷新')
			]);
			var progressCard = E('section', { 'class': 'rcf-card', id: 'rcf-progress' }, [
				progressHead,
				progressStatusEl,
				resultEl,
				emptyEl,
				taskListEl,
				preflightDetails,
				logDetails,
				E('div', { 'class': 'rcf-log-tools' }, [ exportBtn ])
			]);

			historyEl = E('pre', { 'class': 'rcf-pre compact' }, [ '(加载中…)' ]);
			backupsEl = E('pre', { 'class': 'rcf-pre compact' }, [ '(加载中…)' ]);
			btnReloadHist = E('button', { 'type': 'button', 'class': 'rcf-btn ghost small', 'click': reloadHistoryAndBackups }, [ '刷新历史 / 备份' ]);
			btnRestoreInx = E('button', { 'type': 'button', 'class': 'rcf-btn', 'click': function() { restoreConfig('inextos'); } }, [ '恢复 iNextOS 配置' ]);
			btnRestoreFnos = E('button', { 'type': 'button', 'class': 'rcf-btn', 'click': function() { restoreConfig('fnos'); } }, [ '恢复 fnOS 配置' ]);
			btnRestoreImwrt = E('button', { 'type': 'button', 'class': 'rcf-btn', 'click': function() { restoreConfig('imwrt'); } }, [ '恢复 IMWrt 配置' ]);
			var backupCard = E('section', { 'class': 'rcf-card' }, [
				E('div', { 'class': 'rcf-card-head' }, [
					E('div', { 'class': 'rcf-card-title' }, [ E('h3', {}, [ '配置备份与安装历史' ]) ]),
					btnReloadHist
				]),
				nodeText('p', 'rcf-card-desc', '每次安装前会尝试只读备份旧系统配置到 p28/fwinstaller-backup/：iNextOS 与 fnOS 备份 /etc（tar.gz），IMWrt 备份 /etc/config（tar.gz）；安装历史追加到 p28/fwinstaller-history.log。恢复按钮使用最新一份对应备份，覆盖目标系统配置前请确认。'),
				E('div', { 'class': 'rcf-history-label' }, [ nodeText('span', '', '最近安装历史') ]),
				historyEl,
				E('div', { 'class': 'rcf-history-label' }, [ nodeText('span', '', 'p28 配置备份文件') ]),
				backupsEl,
				E('div', { 'class': 'rcf-card-actions' }, [ btnRestoreInx, btnRestoreFnos, btnRestoreImwrt ])
			]);

			mirrorInput = null;
			btnSaveMirror = null;

			return E('div', { 'class': 'rcf-panel', 'data-panel': 'maint', hidden: true }, [
				progressCard,
				backupCard
			]);
		}

		function buildDock() {
			dockIcon = nodeText('div', 'rcf-dock-icon', '↻');
			dockTitle = E('span', {}, [ '正在执行安装任务' ]);
			dockPct = nodeText('span', '', '');
			dockStep = nodeText('div', 'rcf-dock-step', '');
			dockFill = E('i');
			dockBar = E('div', { 'class': 'rcf-dock-bar' }, [ dockFill ]);
			dockViewBtn = E('button', { 'type': 'button', 'class': 'rcf-btn small rcf-dock-btn', 'click': function() { switchTab('maint', true); } }, [ '详情' ]);
			dockCloseBtn = E('button', { 'type': 'button', 'class': 'bd-icon-btn', 'title': '关闭任务提示', 'aria-label': '关闭任务提示', 'click': function(ev) { ev.stopPropagation(); dockDismissed = true; dock.classList.remove('is-visible'); } }, [ '×' ]);
			dock = E('div', { 'class': 'rcf-dock', id: 'rcf-dock', 'role': 'status', 'aria-live': 'polite' }, [
				dockIcon,
				E('div', { 'class': 'rcf-dock-copy' }, [
					E('div', { 'class': 'rcf-dock-title' }, [ dockTitle, dockPct ]),
					dockStep,
					dockBar
				]),
				dockViewBtn,
				dockCloseBtn
			]);
			return dock;
		}

		/* ------------------------------------------------------------ initial load */
			var spin = document.querySelector('#view .spinning');
		if (spin) spin.textContent = '正在读取固件安装器…';
		return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
			lastStatus = res[0];
			lastTasks = res[1];
			lastLog = res[2] || '';

			var hero = buildHero();
			var setup = buildSetupBar();
			var tabbar = makeTabs();
			var installPanel = buildInstallPanel();
			var bootPanel = buildBootPanel();
			var maintPanel = buildMaintPanel();
			bootPanel.hidden = true;
			maintPanel.hidden = true;
			tabPanels = [ installPanel, bootPanel, maintPanel ];
			var dockNode = buildDock();

			var root = E('div', { 'class': 'rcf-deck' }, [
				E('style', {}, [ TASK_CSS ]),
				hero,
				setup,
				tabbar,
				installPanel,
				bootPanel,
				maintPanel,
				dockNode
			]);
			dock = dockNode;
			if (logEl) logEl.textContent = lastLog || '(暂无日志)';

			applyStatus(lastStatus);
			renderTasks(lastTasks);
			applyResult(lastStatus, lastTasks);
			updateDock(lastStatus, lastTasks);
			reloadHistoryAndBackups();
			poll.add(refresh, 1);
			if (!lastStatus.inextos_mainline_tag || !lastStatus.fnos_mainline_tag || !lastStatus.imwrt_yes_tag || !lastStatus.imwrt_no_tag || [ 'inextos_tag_state', 'fnos_tag_state', 'imwrt_yes_tag_state', 'imwrt_no_tag_state' ].some(function(k) { return lastStatus[k] !== 'ok' && lastStatus[k] !== 'running'; })) prefetchTagsSilent();
			return root;
		});
	}
});