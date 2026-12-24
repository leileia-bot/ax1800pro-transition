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
	'.fwi-result.is-failed{border:1px solid #dc2626;background:#fee2e2;color:#991b1b;}'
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
function stateLabel(s) {
	switch (s) {
	case 'idle': return '空闲';
	case 'starting': return '启动中';
	case 'running': return '执行中';
	case 'done': return '完成（请按提示手动重启）';
	case 'failed': return '失败';
	default: return s || '空闲';
	}
}
function layoutLabel(l, st) {
	switch (l) {
	case 'fnos-new': return 'fnOS：p27 15GiB 系统 + p28 212.48GiB 存储（已停止维护，请刷兼容 GPT 切换）';
	case 'legacy':
		return '兼容布局：p27 3.00GiB + p28 ' + ((st && st.p28_gib) ? st.p28_gib : '?') + 'GiB（iNextOS / FNOS / IMWrt 共用）';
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
		var statusEl, stepEl, layoutEl, kernelEl, logEl, taskListEl, emptyEl, resultEl, logDetails;
		var btnGpt, btnInx612Fw, btnInxMainlineFw, btnInx618Fw, btnFnFw, btnImwrtYesFw, btnImwrtNoFw;
		var btnReboot, btnBootA, btnBootB, btnPinA, btnPinB;
		var tagInx612, tagInxMainline, tagInx618, tagFn, tagImwrtYes, tagImwrtNo;
		var taskNodes = {}, currentJobKey = null;

		function applyStatus(st) {
			var state = st.state || 'idle';
			var busy = (st.running === '1') || state === 'starting' || state === 'running';
			var layout = st.layout || 'unknown';
			var ready = layout === 'legacy';
			if (statusEl) {
				statusEl.textContent = stateLabel(state);
				statusEl.style.color = (state === 'failed') ? '#b91c1c' : (state === 'done') ? '#15803d' : (busy ? '#b45309' : '#1f2937');
			}
			if (stepEl) stepEl.textContent = st.step || '等待操作';
			if (layoutEl) layoutEl.textContent = layoutLabel(layout, st);
			if (kernelEl) kernelEl.textContent = st.kernel || '';
			if (tagInx612) tagInx612.textContent = st.inextos_612_tag || 'latest';
			if (tagInxMainline) tagInxMainline.textContent = st.inextos_mainline_tag || 'latest';
			if (tagInx618) tagInx618.textContent = st.inextos_618_tag || 'latest';
			if (tagFn) tagFn.textContent = st.fnos_tag || '暂无可用 Release';
			if (tagImwrtYes) tagImwrtYes.textContent = st.imwrt_yes_tag || '暂无可用 Release';
			if (tagImwrtNo) tagImwrtNo.textContent = st.imwrt_no_tag || '暂无可用 Release';
			if (btnGpt) btnGpt.disabled = busy;
			if (btnInx612Fw) btnInx612Fw.disabled = busy || !ready;
			if (btnInxMainlineFw) btnInxMainlineFw.disabled = busy || !ready || !st.inextos_mainline_tag;
			if (btnInx618Fw) btnInx618Fw.disabled = busy || !ready;
			if (btnFnFw) btnFnFw.disabled = busy || !ready || !st.fnos_tag;
			if (btnImwrtYesFw) btnImwrtYesFw.disabled = busy || !ready || !st.imwrt_yes_tag;
			if (btnImwrtNoFw) btnImwrtNoFw.disabled = busy || !ready || !st.imwrt_no_tag;
			[ btnReboot, btnBootA, btnBootB, btnPinA, btnPinB ].forEach(function(b) {
				if (b) b.disabled = busy;
			});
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
					resultEl.textContent = state === 'failed' ? ('处理失败 ✕ ' + (st.step || '请查看日志')) : ('处理完成 ✅ ' + (st.step || '请按上方提示手动重启'));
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
				? ('处理完成 ✅ 共 ' + done + ' 项，已全部完成。' + (st.step || '请按上方提示手动重启。'))
				: ('处理结束：' + done + ' 项完成，' + failed + ' 项失败。请查看失败项与原始日志。');
			resultEl.style.display = 'block';
		}

		function refresh() {
			return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
				applyStatus(res[0]);
				renderTasks(res[1]);
				applyResult(res[0], res[1]);
				if (logEl && res[2] !== logEl.textContent) {
					logEl.textContent = res[2] || '(暂无日志)';
					if (logDetails && logDetails.open) logEl.scrollTop = logEl.scrollHeight;
				}
			});
		}

		function runCmd(args, confirmText) {
			if (!window.confirm(confirmText)) return;
			fs.exec('/usr/sbin/fwinstaller', args).then(function(r) {
				if (r.code !== 0) window.alert('启动失败：' + (r.stderr || r.stdout || ('exit ' + r.code)));
				refresh();
			}).catch(function(e) { window.alert('调用失败：' + e); });
		}
		function startGpt() {
			runCmd([ 'gpt', 'inextos' ], '确认按当前 eMMC 实际容量写入 GPT？\n\np1～p27 保持不变（p27=3GiB），p28 自动填满剩余空间（64/128/256G 自适应）；只写 GPT，不会自动重启；p27/p28 原有数据会失效。重启后仍进入本过渡固件，再点击第二步刷入系统固件。');
		}
		function fwName(sys) {
			if (sys === 'imwrt-yes') return 'IMWrt WiFi-YES';
			if (sys === 'imwrt-no') return 'IMWrt WiFi-NO';
			if (sys === 'fnos') return 'FNOS 主线测试版';
			if (sys === 'inextos-mainline') return 'iNextOS mainline 主线测试版';
			var is618 = sys.indexOf('-618') > 0;
			return 'iNextOS' + (is618 ? ' 6.18 快照版' : ' 6.12 稳定版');
		}
		function startFw(sys, tag) {
			var name = fwName(sys);
			var ver = (tag && tag !== 'latest' && tag.indexOf('暂无') !== 0) ? tag : '';
			var realTag = ver || '';
			var msg;
			if (sys.indexOf('imwrt-') === 0) {
				msg = '确认刷入 ' + name + ' ' + (ver || '最新版') + '？\n\n将先格式化 p27 和 p28；下载 sysupgrade 与同批 kmod；把 kmod 解压到 /mnt/mmcblk0p27/（保留 packages/）；再通过 sysupgrade 刷入 p16 内核和 p18 rootfs，完成后自动重启。刷写期间请勿断电。';
			} else if (sys === 'fnos') {
				msg = '确认刷入 ' + name + ' ' + (ver || '最新版') + '？\n\n将先格式化 p27 和 p28；下载 Release 并覆盖 p16 内核和 p28 rootfs；保留 p17 过渡内核，不会自动重启。FNOS 专用分区与数据盘布局后续再调整。刷写期间请勿断电，完成后手动重启。';
			} else {
				msg = '确认刷入 ' + name + ' ' + (ver || '最新版') + '？\n\n将先格式化 p27 和 p28；下载 Release 并覆盖 p16 内核和 p28 系统；不会修改 p18 过渡系统，不会自动重启。刷写期间请勿断电，完成后手动重启。';
			}
			runCmd([ 'start', sys, realTag ], msg);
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
			var label = slot === 0 ? '槽 A（p16 内核 + p28 rootfs）' : '槽 B（p17 内核 + p18 rootfs）';
			runAction([ 'boot', String(slot) ], '确认切换到' + label + '并立即重启？\n\n会写入主/备 BOOTCONFIG 的默认启动槽，然后重启进入该槽。', true, '已写入启动槽，设备将在 1 秒后重启进入' + label + '。');
		}
		function pinSlot(slot) {
			var label = slot === 0 ? '槽 A（p16 内核 + p28 rootfs）' : '槽 B（p17 内核 + p18 rootfs）';
			runAction([ 'set-slot', String(slot) ], '确认将默认启动槽固定为' + label + '？\n\n只写入主/备 BOOTCONFIG，不立即重启；下次重启进入该槽。', false);
		}
		function slotCard() {
			return E('div', { 'style': 'border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;' }, [
				E('div', { 'style': 'font-size:16px;font-weight:600;margin-bottom:4px;' }, '启动槽与重启'),
				E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:8px;line-height:1.55;' }, '槽 A = p16 内核 + p28 rootfs，槽 B = p17 内核 + p18 rootfs。“槽 A/B 启动”会切槽并立即重启；“固定槽 A/B 启动”只写入主备 BOOTCONFIG，不重启。安装任务运行期间这些按钮会被禁用。'),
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
			return E('button', { 'class': 'cbi-button cbi-button-apply', 'type': 'button', 'style': 'padding:6px 14px;margin-right:8px;', 'click': handler }, label);
		}
		function versionRow(sys, title, badge, badgeStyle, desc, tagSetter, btnSetter) {
			var tagEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '…');
			tagSetter(tagEl);
			var b = mkBtn('2. 刷入此版本', function() { startFw(sys, tagEl.textContent); });
			btnSetter(b);
			return E('div', { 'style': 'border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin-top:10px;background:#fff;' }, [
				E('div', { 'style': 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;' }, [
					E('span', { 'style': 'font-size:15px;font-weight:600;color:#0f172a;' }, title),
					E('span', { 'style': 'font-size:12px;padding:1px 8px;border-radius:999px;' + badgeStyle }, badge)
				]),
				E('div', { 'style': 'font-size:13px;color:#475569;line-height:1.55;' }, desc),
				E('div', { 'style': 'font-size:12px;color:#64748b;margin:8px 0;' }, [ '最新 Release: ', tagEl ]),
				E('div', {}, [ b ])
			]);
		}
		function systemCard(sys, title, desc, gptBtnSetter, rows) {
			var b1 = mkBtn('1. 刷入 GPT（iNextOS / IMWrt 共用）', function() { startGpt(sys); });
			gptBtnSetter(b1);
			return E('div', { 'style': 'border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;' }, [
				E('div', { 'style': 'font-size:16px;font-weight:600;margin-bottom:4px;' }, title),
				E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:6px;line-height:1.5;' }, desc),
				E('div', {}, [ b1 ])
			].concat(rows));
		}
		function fnosCard(rows) {
			return E('div', { 'style': 'border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;' }, [
				E('div', { 'style': 'font-size:16px;font-weight:600;margin-bottom:4px;' }, 'FNOS 系列'),
				E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:6px;line-height:1.55;' }, '与 iNextOS 共用上方 GPT：p27 3GiB 下载暂存区 + p28 剩余空间 rootfs。每次刷写先格式化 p27/p28；写入 p16 内核和 p28 rootfs，保留 p17 过渡内核，完成后自动切回槽 A，手动重启。FNOS 专用分区与数据盘布局后续再调整。'),
				E('div', { 'style': 'font-size:12px;color:#9a3412;background:#fff7ed;border:1px solid #fdba74;border-radius:6px;padding:8px 10px;margin-bottom:4px;line-height:1.5;' }, '如尚未写入兼容 GPT，请先点上方 iNextOS 系列的「1. 刷入 GPT」并重启。')
			].concat(rows));
		}
		function imwrtCard(rows) {
			return E('div', { 'style': 'border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;' }, [
				E('div', { 'style': 'font-size:16px;font-weight:600;margin-bottom:4px;' }, 'IMWrt 系列'),
				E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:6px;line-height:1.55;' }, '共用上方 GPT：p27 3GiB 离线 kmod 源，p28 剩余空间数据盘（系统启动后自动挂载）。每次安装先格式化 p27/p28；下载 sysupgrade 与同批 kmod，解压 kmod 到 /mnt/mmcblk0p27/ 并保留 packages/；再由 sysupgrade 刷入 p16+p18，完成后自动重启。'),
				E('div', { 'style': 'font-size:12px;color:#9a3412;background:#fff7ed;border:1px solid #fdba74;border-radius:6px;padding:8px 10px;margin-bottom:4px;line-height:1.5;' }, '如尚未写入兼容 GPT，请先点上方「1. 刷入 GPT」并重启。')
			].concat(rows));
		}

		return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
			statusEl = E('span', { 'style': 'font-weight:700;' }, '…');
			stepEl = E('span', { 'style': 'margin-left:12px;color:#334155;' }, '');
			layoutEl = E('span', { 'style': 'color:#334155;' }, '…');
			kernelEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '');
			emptyEl = E('div', { 'class': 'fwi-empty' }, '点击上方按钮开始；执行后这里会逐条显示格式化、下载、校验、解压与刷写进度。');
			resultEl = E('div', { 'class': 'fwi-result' }, '');
			taskListEl = E('div', { 'class': 'fwi-list' });
			logEl = E('pre', { 'style': 'margin:10px 0 0;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;max-height:320px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:12px;line-height:1.45;' }, res[2] || '(暂无日志)');
			logDetails = E('details', { 'style': 'margin-top:14px;' }, [
				E('summary', { 'style': 'cursor:pointer;font-size:13px;color:#475569;' }, '原始日志（排错用）'),
				logEl
			]);

			var root = E('div', { 'class': 'cbi-map' }, [
				E('style', {}, TASK_CSS),
				E('h2', {}, 'AX1800 Pro 过渡固件安装器'),
				E('div', { 'style': 'padding:12px 14px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:13px;margin-bottom:12px;line-height:1.55;' }, '本固件位于 p17 内核 + p18 rootfs。支持 iNextOS 6.12/6.18/主线测试版、FNOS 主线测试版与 IMWrt WiFi-YES/WiFi-NO，共用同一 GPT（p27=3GiB，p28=实际 eMMC 剩余空间，64/128/256G 自适应）。流程：先点「1. 刷入 GPT」→ 手动重启仍进入本固件 → 回到此页选择系统版本点「2. 刷入此版本」。每次安装都会先格式化 p27 和 p28；iNextOS 与 FNOS 写入 p16+p28（保留 p17），IMWrt 将 kmod 解压到 p27 后通过 sysupgrade 刷 p16+p18。'),
				E('div', { 'style': 'padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;' }, [
					E('div', { 'style': 'font-size:14px;' }, [ '状态：', statusEl, stepEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:6px;' }, [ '当前 GPT：', layoutEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:4px;' }, [ '内核：', kernelEl ])
				]),
				slotCard(),
				systemCard('inextos', 'iNextOS 系列', 'GPT 布局：p27 3GiB 下载暂存区 + p28 剩余空间 ext4 rootfs（64/128/256G 自适应）。每次刷写先格式化 p27/p28；6.12 稳定版与 6.18 快照版共用此 GPT。',
					function(el) { btnGpt = el; },
					[
						versionRow('inextos-612', 'iNextOS 6.12 稳定版', '稳定版', 'background:#dcfce7;color:#166534;',
							'基于 OpenWrt openwrt-25.12 与 Linux 6.12，叠加 iNextOS K50S ARM64 镜像与 DaeStudio，含已验证的 WiFi 兼容修复；稳定优先，适合日常使用。每月 1 日 08:00（北京时间）自动构建，只保留最新 Release。',
							function(el) { tagInx612 = el; }, function(el) { btnInx612Fw = el; }),
						versionRow('inextos-618', 'iNextOS 6.18 快照版', '快照版', 'background:#fef3c7;color:#92400e;',
							'基于 OpenWrt master 与 Linux 6.18，全量内核和 kmod 跟随上游快照；含原生 Debian hostapd 与完整 HT/VHT/HE 参数修复、roceos Web WiFi 管理兼容，适合尝鲜和验证新内核。每 7 天（每周一 08:00 北京时间）自动构建，只保留最新 Release。',
							function(el) { tagInx618 = el; }, function(el) { btnInx618Fw = el; }),
						versionRow('inextos-mainline', 'iNextOS mainline 主线测试版', '主线测试', 'background:#ede9fe;color:#5b21b6;',
							'基于 kernel.org 主线 Linux 6.18 与 iNextOS Debian 13 rootfs，独立于 OpenWrt 内核构建；板级补丁与 ath11k 固件已固化，属实验性测试版，遇到驱动/网络/WiFi 异常请保留日志继续迭代。',
							function(el) { tagInxMainline = el; }, function(el) { btnInxMainlineFw = el; })
					]
				),
				fnosCard([
					versionRow('fnos', 'FNOS 主线测试版', '主线测试', 'background:#fce7f3;color:#9d174d;',
						'基于官方 FNOS ARM64 armsr 1.2.1011 rootfs 与主线 Linux 6.18.70，移植 RE-SS-01 DTS、网络与 WiFi 驱动；当前先按 p16 内核 + p28 rootfs 方式安装，FNOS 专用分区与数据盘布局后续再调整。',
						function(el) { tagFn = el; }, function(el) { btnFnFw = el; })
				]),
				imwrtCard([
					versionRow('imwrt-yes', 'IMWrt WiFi-YES', 'WiFi-YES', 'background:#dbeafe;color:#1e40af;',
						'ImmortalWrt master 无 NSS 常规无线版；固件与同批 kmod 离线包一起发布，由过渡安装器自动解压到 p27/packages。',
						function(el) { tagImwrtYes = el; }, function(el) { btnImwrtYesFw = el; }),
					versionRow('imwrt-no', 'IMWrt WiFi-NO', 'WiFi-NO', 'background:#e0e7ff;color:#3730a3;',
						'ImmortalWrt master 无 NSS 无无线精简版；保留有线、USB、存储与代理栈，固件与同批 kmod 离线包一起发布。',
						function(el) { tagImwrtNo = el; }, function(el) { btnImwrtNoFw = el; })
				]),
				E('div', { 'style': 'display:flex;align-items:baseline;justify-content:space-between;margin:18px 0 6px;' }, [
					E('h3', { 'style': 'margin:0;' }, '执行进度'),
					E('span', { 'style': 'font-size:12px;color:#64748b;' }, '每秒刷新')
				]),
				emptyEl,
				resultEl,
				taskListEl,
				logDetails
			]);
			applyStatus(res[0]);
			renderTasks(res[1]);
			applyResult(res[0], res[1]);
			poll.add(refresh, 1);
			return root;
		});
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});