'use strict';
'require view';
'require fs';
'require poll';

var TASK_CSS = [
	'.fwi-empty{padding:14px;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;color:#64748b;font-size:13px;}',
	'.fwi-task{border:1px solid #cbd5e1;border-radius:10px;padding:12px 14px;margin:10px 0;background:#fff;transition:border-color .2s,background .2s;}',
	'.fwi-task.is-running{border-color:#60a5fa;background:#f8fbff;box-shadow:0 0 0 1px rgba(96,165,250,.15);}',
	'.fwi-task.is-done{border-color:#86efac;background:#f0fdf4;}',
	'.fwi-task.is-failed{border-color:#fca5a5;background:#fef2f2;}',
	'.fwi-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;}',
	'.fwi-name{display:flex;align-items:center;gap:8px;min-width:0;font-size:13px;font-weight:600;color:#0f172a;word-break:break-all;line-height:1.4;}',
	'.fwi-icon{flex:0 0 auto;width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#fff;background:#94a3b8;}',
	'.is-running .fwi-icon{background:#2563eb;animation:fwi-spin 1.8s linear infinite;}',
	'.is-done .fwi-icon{background:#16a34a;}',
	'.is-failed .fwi-icon{background:#dc2626;}',
	'.fwi-right{flex:0 0 auto;font-size:12px;color:#475569;font-variant-numeric:tabular-nums;white-space:nowrap;padding-top:2px;}',
	'.fwi-track{position:relative;height:10px;border-radius:999px;background:#e2e8f0;overflow:hidden;}',
	'.fwi-fill{height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#3b82f6,#06b6d4);transition:width .35s ease;}',
	'.is-done .fwi-fill{background:linear-gradient(90deg,#22c55e,#16a34a);}',
	'.is-failed .fwi-fill{background:linear-gradient(90deg,#ef4444,#dc2626);}',
	'.fwi-track.is-indet .fwi-fill{width:100%!important;background:repeating-linear-gradient(45deg,#93c5fd 0 12px,#bfdbfe 12px 24px);background-size:34px 34px;animation:fwi-slide 1s linear infinite;transition:none;}',
	'@keyframes fwi-slide{from{background-position:0 0;}to{background-position:34px 0;}}',
	'@keyframes fwi-spin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}',
	'.fwi-meta{margin-top:6px;font-size:12px;color:#334155;font-variant-numeric:tabular-nums;line-height:1.4;word-break:break-word;}',
	'.fwi-detail{margin-top:3px;font-size:12px;color:#64748b;line-height:1.45;word-break:break-word;}',
	'.is-failed .fwi-detail{color:#b91c1c;}',
	'.fwi-result{display:none;margin:10px 0;padding:12px 14px;border-radius:10px;font-size:14px;font-weight:600;line-height:1.5;}',
	'.fwi-result.is-done{border:1px solid #16a34a;background:#dcfce7;color:#166534;}',
	'.fwi-result.is-failed{border:1px solid #dc2626;background:#fee2e2;color:#991b1b;}',
	'.fwi-input{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;font-family:monospace;background:#fff;}',
	'.fwi-pre{margin:8px 0 0;padding:10px 12px;background:#0f172a;color:#e2e8f0;border-radius:8px;max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:12px;line-height:1.45;}',
	'.fwi-card{border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;}',
	'.fwi-h{font-size:16px;font-weight:600;margin-bottom:4px;}',
	'.fwi-desc{font-size:13px;color:#475569;margin-bottom:6px;line-height:1.55;}'
].join('\n');

function parseKV(text) {
	var out = {};
	(text || '').split(/\r?\n/).forEach(function(line) {
		var i = line.indexOf('=');
		if (i > 0) out[line.substring(0, i)] = line.substring(i + 1);
	});
	return out;
}
function loadStatus() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'status' ]).then(function(r) {
		return parseKV(r.stdout || '');
	}).catch(function() {
		return { state: 'failed', step: '无法读取后台状态', running: '0', layout: 'unknown' };
	});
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
	case 'done': return '完成（请按提示操作）';
	case 'failed': return '失败';
	default: return s || '空闲';
	}
}
function layoutLabel(l, st) {
	switch (l) {
	case 'legacy':
		return '兼容布局：p27 过渡 1GiB + p28 3GiB + p29 ' + ((st && st.p29_gib) ? st.p29_gib : '?') + 'GiB（iNextOS / IMWrt 共用）';
	default: return '未识别的 GPT 布局';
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

return view.extend({
	render: function() {
		var statusEl, stepEl, layoutEl, kernelEl, slotInfoEl, emmcEl, logEl, taskListEl, emptyEl, resultEl, logDetails;
		var preflightEl, historyEl, backupsEl, mirrorInput, openwrtPath, lastLog = '';
		var btnGpt, btnInxMainlineFw, btnImwrtYesFw, btnImwrtNoFw, btnOpenwrt, btnRestoreInx, btnRestoreImwrt;
		var btnRefreshTags, btnReboot, btnBootA, btnBootB, btnPinA, btnPinB, btnReloadHist, btnSaveMirror;
		var tagInxMainline, tagImwrtYes, tagImwrtNo;
		var slotOk = { a: true, b: true };
		var taskNodes = {}, currentJobKey = null;

		function setTagDefault(input, val) {
			if (!input || input.dataset.edited === '1') return;
			input.value = val || '';
		}
		function applyStatus(st) {
			var state = st.state || 'idle';
			var busy = (st.running === '1') || state === 'starting' || state === 'running';
			var layout = st.layout || 'unknown';
			var ready = layout === 'legacy';
			slotOk.a = st.slot_a_ok !== '0';
			slotOk.b = st.slot_b_ok !== '0';
			if (statusEl) {
				statusEl.textContent = stateLabel(state);
				statusEl.style.color = (state === 'failed') ? '#b91c1c' : (state === 'done') ? '#15803d' : (busy ? '#b45309' : '#1f2937');
			}
			if (stepEl) stepEl.textContent = st.step || '等待操作';
			if (layoutEl) layoutEl.textContent = layoutLabel(layout, st);
			if (kernelEl) kernelEl.textContent = st.kernel || '';
			if (slotInfoEl) {
				slotInfoEl.textContent = '启动槽校验：槽 A ' + (slotOk.a ? '✓' : '✗') + ' / 槽 B ' + (slotOk.b ? '✓' : '✗') + '，当前运行槽 ' + (st.slot_current || 'unknown');
				slotInfoEl.style.color = (slotOk.a && slotOk.b) ? '#166534' : '#b45309';
			}
			if (emmcEl) emmcEl.textContent = 'eMMC 健康：' + (st.emmc_health || 'unknown');
			setTagDefault(tagInxMainline, st.inextos_mainline_tag || '');
			setTagDefault(tagImwrtYes, st.imwrt_yes_tag || '');
			setTagDefault(tagImwrtNo, st.imwrt_no_tag || '');
			if (mirrorInput && mirrorInput.dataset.edited !== '1' && st.mirror !== undefined) mirrorInput.value = st.mirror || '';
			if (btnGpt) btnGpt.disabled = busy;
			if (btnRefreshTags) btnRefreshTags.disabled = busy;
			if (btnInxMainlineFw) btnInxMainlineFw.disabled = busy || !ready;
			if (btnImwrtYesFw) btnImwrtYesFw.disabled = busy || !ready;
			if (btnImwrtNoFw) btnImwrtNoFw.disabled = busy || !ready;
			if (btnOpenwrt) btnOpenwrt.disabled = busy || !ready;
			if (btnBootA) btnBootA.disabled = busy || !slotOk.a;
			if (btnPinA) btnPinA.disabled = busy || !slotOk.a;
			if (btnBootB) btnBootB.disabled = busy || !slotOk.b;
			if (btnPinB) btnPinB.disabled = busy || !slotOk.b;
			if (btnReboot) btnReboot.disabled = busy;
			if (btnRestoreInx) btnRestoreInx.disabled = busy || !ready;
			if (btnRestoreImwrt) btnRestoreImwrt.disabled = busy || !ready;
			if (btnSaveMirror) btnSaveMirror.disabled = busy;
		}

		function createTaskNode(t) {
			var icon = E('span', { 'class': 'fwi-icon' }, '↻');
			var title = E('span', { 'class': 'fwi-title' }, t.title);
			var right = E('span', { 'class': 'fwi-right' }, '');
			var fill = E('div', { 'class': 'fwi-fill' });
			var track = E('div', { 'class': 'fwi-track' }, [ fill ]);
			var meta = E('div', { 'class': 'fwi-meta' }, '');
			var detail = E('div', { 'class': 'fwi-detail' }, '');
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
				node.right.textContent = (pct >= 0 ? Math.floor(clamped) + '%' : '进行中') + (durText ? ' · ' + durText : '');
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
					if (t.speed > 0 && t.total > t.bytes) metaParts.push('预计剩余 ' + fmtDuration((t.total - t.bytes) / t.speed));
				} else if (t.bytes > 0) {
					metaParts.push('已下载 ' + fmtBytes(t.bytes));
					if (t.speed > 0) metaParts.push(fmtSpeed(t.speed));
				}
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
			if (!taskListEl) return;
			if (!tasks.length) {
				if (taskListEl.children.length) taskListEl.innerHTML = '';
				taskNodes = {};
				currentJobKey = null;
				if (emptyEl) emptyEl.style.display = 'block';
				return;
			}
			if (emptyEl) emptyEl.style.display = 'none';
			var jobKey = tasks[0].id + '@' + tasks[0].start;
			if (currentJobKey && currentJobKey !== jobKey) {
				taskListEl.innerHTML = '';
				taskNodes = {};
			}
			currentJobKey = jobKey;
			tasks.forEach(updateTaskNode);
		}

		function applyResult(st, tasks) {
			if (!resultEl) return;
			var state = st.state || 'idle';
			if (!tasks.length) {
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

		function refresh() {
			return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
				applyStatus(res[0]);
				renderTasks(res[1]);
				applyResult(res[0], res[1]);
				lastLog = res[2] || '';
				if (logEl && lastLog !== logEl.textContent) {
					logEl.textContent = lastLog || '(暂无日志)';
					if (logDetails && logDetails.open) logEl.scrollTop = logEl.scrollHeight;
				}
			});
		}

		function refreshTags() {
			if (btnRefreshTags) btnRefreshTags.disabled = true;
			if (stepEl) stepEl.textContent = '正在重新拉取 Release 标签…';
			fs.exec('/usr/sbin/fwinstaller', [ 'refresh-tags' ]).then(function(r) {
				if (r.code !== 0) window.alert('清空 Release 缓存失败：' + (r.stderr || r.stdout || ('exit ' + r.code)));
				return refresh();
			}).catch(function(e) {
				window.alert('调用失败：' + e);
				refresh();
			});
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
				return { ok: false, out: '' };
			});
		}
		function preflightOnly(sys, tag) {
			doPreflight(sys, tag);
		}

		function runCmd(args, confirmText) {
			if (!window.confirm(confirmText)) return;
			fs.exec('/usr/sbin/fwinstaller', args).then(function(r) {
				if (r.code !== 0) window.alert('启动失败：' + (r.stderr || r.stdout || ('exit ' + r.code)));
				refresh();
			}).catch(function(e) { window.alert('调用失败：' + e); });
		}
		function startGpt() {
			runCmd([ 'gpt', 'inextos' ], '确认按当前 eMMC 实际容量写入 GPT？\n\np1～p26 保持不变；p27=1GiB 过渡固件（rootfs_1），p28=3GiB 下载区，p29 自动填满剩余空间（64/128/256G 自适应）；p18 保留给 IMWrt/普通固件 rootfs。\n\n注意：U-Boot 与 GPT 必须成对使用（二者是一套的），请确认已刷入配套新版双启动 U-Boot。只写 GPT，不会自动重启；p27～p29 原有数据会失效。重启后仍进入本过渡固件，再点击第二步刷入系统固件。');
		}
		function fwName(sys) {
			if (sys === 'imwrt-yes') return 'IMWrt WiFi-YES';
			if (sys === 'imwrt-no') return 'IMWrt WiFi-NO';
			if (sys === 'inextos-mainline' || sys.indexOf('inextos') === 0) return 'iNextOS 主线测试版';
			return sys;
		}
		function startFw(sys, tag) {
			var name = fwName(sys);
			var ver = tag || '';
			doPreflight(sys, ver).then(function(pf) {
				if (!pf.ok) {
					window.alert('安装前预检未通过，已取消安装。\n\n请查看页面中的「预检结果」并修正后重试。');
					refresh();
					return;
				}
				var msg;
				if (sys.indexOf('imwrt-') === 0) {
					msg = '预检通过。确认刷入 ' + name + ' ' + (ver || '最新版') + '？\n\n将先格式化 p28 和 p29（旧配置会尝试备份到 p28/fwinstaller-backup）；下载 sysupgrade 与同批 kmod；把 kmod 解压到 /mnt/mmcblk0p28/（覆盖旧 packages/）；再把 sysupgrade 里的 kernel/root 直接写入 p16 内核和 p18 rootfs，完成后自动重启。p27 过渡固件保留，刷写期间请勿断电。';
				} else {
					msg = '预检通过。确认刷入 ' + name + ' ' + (ver || '最新版') + '？\n\n将先格式化 p28 和 p29（旧 /etc 会尝试备份到 p28/fwinstaller-backup）；下载 Release 并覆盖 p16 内核和 p29 系统；不会修改 p18/p27 过渡系统，不会自动重启。刷写期间请勿断电，完成后手动重启。';
				}
				runCmd([ 'start', sys, ver ], msg);
			});
		}
		function startLocal(sys, dir, tag) {
			dir = (dir || '').trim();
			if (!dir) { window.alert('请填写本地固件目录路径'); return; }
			var msg = '确认从本地目录安装 ' + fwName(sys) + '？\n\n目录：' + dir + '\n标签（仅记录/校验）：' + (tag || 'latest') + '\n\n本地模式不会格式化 p28，只格式化目标 p29；请确认目录中文件齐全且名称与 Release 一致（iNextOS 需要 inextos-kernel.itb、inextos-rootfs-ax1800pro.ext4.xz、install-to-emmc.sh、sha256sums.txt；IMWrt 需要 immortalwrt-...-sysupgrade.bin 与 kmod-<tag>.zip）。';
			runCmd([ 'start-local', sys, dir, tag || '' ], msg);
		}
		function startOpenwrt() {
			var file = (openwrtPath && openwrtPath.value || '').trim();
			if (!file) { window.alert('请填写 sysupgrade 文件在设备上的路径'); return; }
			runCmd([ 'start-openwrt', file ], '确认把普通 OpenWrt/ImmortalWrt sysupgrade 写入槽 A（p16 内核 + p18 rootfs）并自动重启？\n\n文件：' + file + '\n不会改动 p17/p27 过渡固件，也不会格式化 p28/p29。请确认文件是标准 OpenWrt sysupgrade（含 kernel/root），刷写期间请勿断电。');
		}
		function startKernelOnly() {
			var tag = (tagInxMainline && tagInxMainline.value || '').trim();
			runCmd([ 'start-kernel-only', tag ], '确认仅更新 iNextOS 内核与模块？\n\n只更新 p16 内核和 p29 的 lib/modules/，不格式化 p28/p29，不改 /etc 与其他文件；完成后切回槽 A 并需要手动重启。请确认当前根文件系统版本与目标 Release 匹配。');
		}
		function startKmodOnly(sys) {
			var tagInput = (sys === 'imwrt-yes') ? tagImwrtYes : tagImwrtNo;
			var tag = (tagInput && tagInput.value || '').trim();
			runCmd([ 'start-kmod-only', sys, tag ], '确认仅更新 ' + fwName(sys) + ' 的 p28 kmod 离线源？\n\n只清空并重解压 p28/packages/，不改 p16/p18/p27/p29，也不会重启；请先刷入对应版本 sysupgrade 或确认内核/模块版本一致。');
		}
		function runAction(args, confirmText, rebooting, okMsg) {
			if (!window.confirm(confirmText)) return;
			fs.exec('/usr/sbin/fwinstaller', args).then(function(r) {
				if (r.code !== 0) {
					window.alert('操作失败：' + (r.stderr || r.stdout || ('exit ' + r.code)));
					refresh();
					return;
				}
				window.alert((r.stdout || okMsg || '操作完成').trim());
				if (!rebooting) refresh();
			}).catch(function(e) {
				if (rebooting) window.alert(okMsg || '设备正在重启，请稍后刷新页面。');
				else window.alert('调用失败：' + e);
			});
		}
		function rebootNow() {
			runAction([ 'reboot' ], '确认立即重启设备？\n\n不会改变当前启动槽，设备将按当前 BOOTCONFIG 槽位重新启动。请确保没有安装任务在运行。', true, '设备将在 1 秒后重启。');
		}
		function bootSlot(slot) {
			var label = slot === 0 ? '槽 A（p16 内核 + p18 rootfs；iNextOS 用 p29）' : '槽 B（p17 内核 + p27 rootfs_1 过渡固件）';
			runAction([ 'boot', String(slot) ], '确认切换到' + label + '并立即重启？\n\n会先校验目标槽内核/rootfs 有效性，再写入主/备 BOOTCONFIG 并重启进入该槽。', true, '已写入启动槽，设备将在 1 秒后重启进入' + label + '。');
		}
		function pinSlot(slot) {
			var label = slot === 0 ? '槽 A（p16 内核 + p18 rootfs；iNextOS 用 p29）' : '槽 B（p17 内核 + p27 rootfs_1 过渡固件）';
			runAction([ 'set-slot', String(slot) ], '确认将默认启动槽固定为' + label + '？\n\n会先校验目标槽有效性，只写入主/备 BOOTCONFIG，不立即重启；下次重启进入该槽。', false);
		}
		function restoreConfig(mode) {
			var label = mode === 'inextos' ? 'iNextOS /etc 配置' : 'IMWrt /etc/config 配置';
			runAction([ 'restore-config', mode ], '确认恢复 p28 中最新一份 ' + label + ' 备份？\n\n该操作会直接把备份解压/覆盖到目标系统的配置目录，请确认当前确实需要回退配置。', false);
		}
		function saveMirror() {
			var val = (mirrorInput && mirrorInput.value || '').trim();
			fs.exec('/usr/sbin/fwinstaller', [ 'set-mirror', val ]).then(function(r) {
				window.alert((r.stdout || r.stderr || (r.code === 0 ? '已保存' : ('exit ' + r.code))).trim());
				if (mirrorInput) mirrorInput.dataset.edited = '0';
				refresh();
			}).catch(function(e) { window.alert('调用失败：' + e); });
		}
		function reloadHistoryAndBackups() {
			Promise.all([ loadHistory(), loadBackups() ]).then(function(res) {
				if (historyEl) historyEl.textContent = res[0] || '(暂无安装历史)';
				if (backupsEl) backupsEl.textContent = res[1] || '(暂无配置备份)';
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
				window.alert('导出日志失败：' + e);
			}
		}

		function slotCard() {
			return E('div', { 'class': 'fwi-card' }, [
				E('div', { 'class': 'fwi-h' }, '启动槽与重启'),
				E('div', { 'class': 'fwi-desc' }, '槽 A = p16 内核 + p18 rootfs（普通固件 / IMWrt；iNextOS 内核固定挂 p29），槽 B = p17 内核 + p27 rootfs_1（过渡固件）。切槽前会自动校验目标槽内核魔数与 rootfs 文件系统；“槽 A/B 启动”会切槽并立即重启；“固定槽 A/B 启动”只写入主备 BOOTCONFIG，不重启。目标槽校验不通过的按钮会禁用。'),
				E('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap;' }, [
					btnReboot = E('button', { 'class': 'cbi-button cbi-button-apply', 'type': 'button', 'click': rebootNow }, '执行重启'),
					btnBootA = E('button', { 'class': 'cbi-button cbi-button-apply', 'type': 'button', 'click': function() { bootSlot(0); } }, '槽 A 启动'),
					btnBootB = E('button', { 'class': 'cbi-button cbi-button-apply', 'type': 'button', 'click': function() { bootSlot(1); } }, '槽 B 启动'),
					btnPinA = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'click': function() { pinSlot(0); } }, '固定槽 A 启动'),
					btnPinB = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'click': function() { pinSlot(1); } }, '固定槽 B 启动')
				])
			]);
		}
		function mkBtn(label, handler) {
			return E('button', { 'class': 'cbi-button cbi-button-apply', 'type': 'button', 'style': 'padding:6px 12px;margin:0 8px 6px 0;', 'click': handler }, label);
		}
		function versionRow(sys, title, badge, badgeStyle, desc, tagSetter, btnSetter) {
			var tagInput = E('input', { 'type': 'text', 'class': 'fwi-input', 'placeholder': '留空 = 最新 Release，或填写指定 tag', 'autocomplete': 'off' });
			tagInput.addEventListener('input', function() { tagInput.dataset.edited = '1'; });
			tagSetter(tagInput);
			var localInput = E('input', { 'type': 'text', 'class': 'fwi-input', 'placeholder': '/mnt/mmcblk0p28/upload/' + (sys.indexOf('inextos') === 0 ? 'inextos' : sys), 'autocomplete': 'off' });
			var b = mkBtn('2. 刷入此版本', function() { startFw(sys, (tagInput.value || '').trim()); });
			btnSetter(b);
			var preBtn = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'style': 'padding:6px 12px;margin:0 8px 6px 0;', 'click': function() { preflightOnly(sys, (tagInput.value || '').trim()); } }, '预检');
			var localBtn = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'style': 'padding:6px 12px;margin:0 8px 6px 0;', 'click': function() { startLocal(sys, localInput.value, (tagInput.value || '').trim()); } }, '本地目录安装');
			return E('div', { 'style': 'border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin-top:10px;background:#fff;' }, [
				E('div', { 'style': 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;' }, [
					E('span', { 'style': 'font-size:15px;font-weight:600;color:#0f172a;' }, title),
					E('span', { 'style': 'font-size:12px;padding:1px 8px;border-radius:999px;' + badgeStyle }, badge)
				]),
				E('div', { 'style': 'font-size:13px;color:#475569;line-height:1.55;' }, desc),
				E('div', { 'style': 'font-size:12px;color:#64748b;margin:8px 0 4px;' }, 'Release 标签（留空 = latest；可填指定 Release tag，安装前会自动预检）'),
				tagInput,
				E('div', { 'style': 'margin-top:8px;' }, [ preBtn, b ]),
				E('div', { 'style': 'font-size:12px;color:#64748b;margin:6px 0 4px;' }, '本地固件目录（可选；需先确保 p28 已挂载为 /mnt/mmcblk0p28 并放入全部 Release 文件；本地模式不会格式化 p28）'),
				localInput,
				E('div', { 'style': 'margin-top:8px;' }, [ localBtn ])
			]);
		}
		function systemCard(sys, title, desc, gptBtnSetter, rows) {
			var b1 = mkBtn('1. 刷入 GPT（iNextOS / IMWrt 共用）', function() { startGpt(sys); });
			gptBtnSetter(b1);
			return E('div', { 'class': 'fwi-card' }, [
				E('div', { 'class': 'fwi-h' }, title),
				E('div', { 'class': 'fwi-desc' }, desc),
				E('div', {}, [ b1 ])
			].concat(rows));
		}
		function imwrtCard(rows) {
			return E('div', { 'class': 'fwi-card' }, [
				E('div', { 'class': 'fwi-h' }, 'IMWrt 系列'),
				E('div', { 'class': 'fwi-desc' }, '共用上方 GPT：p28 3GiB 离线 kmod 源，p29 剩余空间数据盘（系统启动后自动挂载）。p27 过渡固件保留，p18 为普通固件 rootfs 目标。每次安装先尝试备份旧 /etc/config 到 p28/fwinstaller-backup，再格式化 p28/p29；下载 sysupgrade 与同批 kmod，解压 kmod 到 /mnt/mmcblk0p28/ 并覆盖旧 packages/；再解出 kernel/root 直接写入 p16+p18，完成后自动重启。'),
				E('div', { 'style': 'font-size:12px;color:#9a3412;background:#fff7ed;border:1px solid #fdba74;border-radius:6px;padding:8px 10px;margin-bottom:4px;line-height:1.5;' }, '如尚未写入兼容 GPT，请先点上方「1. 刷入 GPT」并重启。')
			].concat(rows));
		}

		return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
			statusEl = E('span', { 'style': 'font-weight:700;' }, '…');
			stepEl = E('span', { 'style': 'margin-left:12px;color:#334155;' }, '');
			layoutEl = E('span', { 'style': 'color:#334155;' }, '…');
			kernelEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '');
			slotInfoEl = E('span', { 'style': 'color:#334155;' }, '启动槽校验：…');
			emmcEl = E('span', { 'style': 'font-family:monospace;color:#334155;font-size:12px;' }, 'eMMC 健康：…');
			emptyEl = E('div', { 'class': 'fwi-empty' }, '点击上方按钮开始；执行后这里会逐条显示格式化、下载、校验、解压与刷写进度。');
			resultEl = E('div', { 'class': 'fwi-result' }, '');
			taskListEl = E('div', { 'class': 'fwi-list' });
			logEl = E('pre', { 'class': 'fwi-pre', 'style': 'max-height:320px;' }, res[2] || '(暂无日志)');
			logDetails = E('details', { 'style': 'margin-top:14px;' }, [
				E('summary', { 'style': 'cursor:pointer;font-size:13px;color:#475569;' }, '原始日志（排错用）'),
				logEl
			]);
			preflightEl = E('pre', { 'class': 'fwi-pre', 'style': 'display:none;' }, '');
			historyEl = E('pre', { 'class': 'fwi-pre', 'style': 'max-height:180px;' }, '(加载中…)');
			backupsEl = E('pre', { 'class': 'fwi-pre', 'style': 'max-height:140px;' }, '(加载中…)');

			var inxPartialRow = E('div', { 'style': 'margin-top:10px;padding:10px 12px;border:1px dashed #cbd5e1;border-radius:8px;background:#fff;' }, [
				E('div', { 'style': 'font-size:12px;color:#475569;margin-bottom:6px;line-height:1.5;' }, '局部升级（iNextOS）：只更新 p16 内核和 p29 的 lib/modules，不格式化、不动 /etc 与其他文件；完成后切回槽 A，手动重启。'),
				mkBtn('仅更新内核 + 模块（保留 p29）', startKernelOnly)
			]);
			var imwrtPartialRow = E('div', { 'style': 'margin-top:10px;padding:10px 12px;border:1px dashed #cbd5e1;border-radius:8px;background:#fff;' }, [
				E('div', { 'style': 'font-size:12px;color:#475569;margin-bottom:6px;line-height:1.5;' }, '局部升级（IMWrt）：只重刷 p28 的 kmod 离线源，不改系统分区、不重启；使用对应变体输入框里的 Release 标签。'),
				E('div', {}, [
					mkBtn('仅更新 WiFi-YES kmod', function() { startKmodOnly('imwrt-yes'); }),
					mkBtn('仅更新 WiFi-NO kmod', function() { startKmodOnly('imwrt-no'); })
				])
			]);

			openwrtPath = E('input', { 'type': 'text', 'class': 'fwi-input', 'placeholder': '/mnt/mmcblk0p28/upload/sysupgrade.bin', 'autocomplete': 'off' });
			btnOpenwrt = mkBtn('刷入普通 OpenWrt 到槽 A', startOpenwrt);
			btnRestoreInx = mkBtn('恢复 iNextOS 配置', function() { restoreConfig('inextos'); });
			btnRestoreImwrt = mkBtn('恢复 IMWrt 配置', function() { restoreConfig('imwrt'); });

			var root = E('div', { 'class': 'cbi-map' }, [
				E('style', {}, TASK_CSS),
				E('h2', {}, 'AX1800 Pro 过渡固件安装器'),
				E('div', { 'style': 'padding:12px 14px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:13px;margin-bottom:12px;line-height:1.55;' }, '本固件位于 p17 内核 + p27 rootfs_1（槽 B 过渡固件）。支持 iNextOS 主线测试版与 IMWrt WiFi-YES/WiFi-NO，共用同一 GPT（p18=普通固件/IMWrt rootfs，p27=过渡固件 1GiB，p28=3GiB 下载/kmod，p29=剩余空间 rootfs/data，64/128/256G 自适应）。【注意】U-Boot 与 GPT 必须成对（二者是一套的）：本页写入的新 GPT 必须搭配配套新版双启动 U-Boot，不能配旧 U-Boot 或旧布局 GPT。流程：先点「1. 刷入 GPT」→ 手动重启仍进入本固件 → 回到此页选择系统版本，可先点「预检」→ 点「2. 刷入此版本」。每次安装都会先尝试备份旧配置；iNextOS 写入 p16+p29（保留 p17/p18/p27），IMWrt 将 kmod 解压到 p28 后直接写 p16+p18，保留 p27 过渡固件。'),
				E('div', { 'style': 'padding:10px 14px;border-radius:8px;background:#eff6ff;border:1px solid #93c5fd;color:#1e40af;font-size:13px;margin-bottom:12px;line-height:1.55;' }, '固件较大，请保证网络连接到 GitHub，下载期间不要断开网络或断电。支持下载重试、镜像前缀、断点续传与进度/ETA；可在下方设置镜像前缀或使用本地目录安装。'),
				E('div', { 'style': 'padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;' }, [
					E('div', { 'style': 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;' }, [
						E('div', { 'style': 'font-size:14px;' }, [ '状态：', statusEl, stepEl ]),
						btnRefreshTags = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'click': refreshTags }, '重新拉取 Release')
					]),
					E('div', { 'style': 'font-size:13px;margin-top:6px;' }, [ '当前 GPT：', layoutEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:4px;' }, [ '内核：', kernelEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:4px;' }, [ slotInfoEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:4px;' }, [ emmcEl ]),
					E('div', { 'style': 'margin-top:8px;' }, [
						E('div', { 'style': 'font-size:12px;color:#64748b;margin-bottom:4px;' }, '下载镜像前缀（例如 https://ghproxy.net/；会作为完整 GitHub URL 的前置代理。清空并保存 = 直连 GitHub）'),
						E('div', { 'style': 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;' }, [
							(mirrorInput = E('input', { 'type': 'text', 'class': 'fwi-input', 'style': 'flex:1;min-width:240px;', 'placeholder': 'https://example-mirror/', 'autocomplete': 'off', 'input': function() { mirrorInput.dataset.edited = '1'; } })),
							btnSaveMirror = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'click': saveMirror }, '保存镜像前缀')
						])
					])
				]),
				E('div', { 'class': 'fwi-card', 'style': 'background:#fff;' }, [
					E('div', { 'class': 'fwi-h' }, '安装前预检结果'),
					E('div', { 'class': 'fwi-desc' }, '“预检”会检查当前启动环境、GPT、目标槽容量、Release 文件可达性、iNextOS p29 布局脚本与 eMMC 健康；正式刷入前也会自动预检，未通过会阻止安装。'),
					preflightEl
				]),
				slotCard(),
				systemCard('inextos', 'iNextOS 主线测试版', 'GPT 布局：p28 3GiB 下载暂存区 + p29 剩余空间 ext4 rootfs（64/128/256G 自适应）；p27 过渡固件保留。每次刷写先格式化 p28/p29，并尝试备份旧 /etc 到 p28/fwinstaller-backup；只维护主线测试版。',
					function(el) { btnGpt = el; },
					[
						versionRow('inextos-mainline', 'iNextOS 主线测试版', '主线测试', 'background:#ede9fe;color:#5b21b6;',
							'基于 kernel.org 主线 Linux 6.18 与 iNextOS Debian 13 rootfs，独立于 OpenWrt 内核构建；板级补丁、ath11k 2.5 固件、L2TP 与 rootfs 修复已固化，属实验性测试版，遇到驱动/网络/WiFi 异常请保留日志继续迭代。',
							function(el) { tagInxMainline = el; }, function(el) { btnInxMainlineFw = el; }),
						inxPartialRow
					]
				),
				imwrtCard([
					versionRow('imwrt-yes', 'IMWrt WiFi-YES', 'WiFi-YES', 'background:#dbeafe;color:#1e40af;',
						'ImmortalWrt master 无 NSS 常规无线版；固件与同批 kmod 离线包一起发布，由过渡安装器自动解压到 p28/packages。',
						function(el) { tagImwrtYes = el; }, function(el) { btnImwrtYesFw = el; }),
					versionRow('imwrt-no', 'IMWrt WiFi-NO', 'WiFi-NO', 'background:#e0e7ff;color:#3730a3;',
						'ImmortalWrt master 无 NSS 无无线精简版；保留有线、USB、存储与代理栈，固件与同批 kmod 离线包一起发布。',
						function(el) { tagImwrtNo = el; }, function(el) { btnImwrtNoFw = el; }),
					imwrtPartialRow
				]),
				E('div', { 'class': 'fwi-card' }, [
					E('div', { 'class': 'fwi-h' }, '普通 OpenWrt / ImmortalWrt 固件（写入槽 A）'),
					E('div', { 'class': 'fwi-desc' }, '从设备本地 sysupgrade 文件（标准 tar 含 kernel/root）直接解包写入 p16 内核 + p18 rootfs，不依赖 sysupgrade 的分区选择；保留 p17/p27 过渡固件与 p28/p29 数据。完成后自动切槽 A 并重启。可先用其他方式把文件放到 p28（例如 /mnt/mmcblk0p28/upload/sysupgrade.bin）。'),
					openwrtPath,
					E('div', { 'style': 'margin-top:8px;' }, [ btnOpenwrt ])
				]),
				E('div', { 'class': 'fwi-card', 'style': 'background:#fff;' }, [
					E('div', { 'style': 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;' }, [
						E('div', { 'class': 'fwi-h' }, '配置备份与安装历史'),
						btnReloadHist = E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'click': reloadHistoryAndBackups }, '刷新历史/备份')
					]),
					E('div', { 'class': 'fwi-desc' }, '每次安装前会尝试只读备份旧系统配置到 p28/fwinstaller-backup/：iNextOS 备份 /etc（tar.gz），IMWrt 备份 /etc/config（tar.gz）；安装历史追加到 p28/fwinstaller-history.log。恢复按钮使用最新一份对应备份，覆盖目标系统配置前请确认。'),
					E('div', { 'style': 'font-size:12px;color:#64748b;margin:8px 0 2px;' }, '最近安装历史'),
					historyEl,
					E('div', { 'style': 'font-size:12px;color:#64748b;margin:8px 0 2px;' }, 'p28 配置备份文件'),
					backupsEl,
					E('div', { 'style': 'margin-top:8px;' }, [ btnRestoreInx, btnRestoreImwrt ])
				]),
				E('div', { 'style': 'display:flex;align-items:baseline;justify-content:space-between;margin:18px 0 6px;' }, [
					E('h3', { 'style': 'margin:0;' }, '执行进度'),
					E('span', { 'style': 'font-size:12px;color:#64748b;' }, '每秒刷新')
				]),
				emptyEl,
				resultEl,
				taskListEl,
				logDetails,
				E('div', { 'style': 'margin-top:8px;' }, [
					E('button', { 'class': 'cbi-button cbi-button-action', 'type': 'button', 'click': downloadLog }, '导出当前日志')
				])
			]);
			applyStatus(res[0]);
			renderTasks(res[1]);
			applyResult(res[0], res[1]);
			reloadHistoryAndBackups();
			poll.add(refresh, 1);
			return root;
		});
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
