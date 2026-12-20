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
	'.is-failed .fwi-detail{color:#b91c1c;}'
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
function layoutLabel(l) {
	switch (l) {
	case 'fnos-new': return 'fnOS：p27 15GiB 系统 + p28 212.48GiB 存储';
	case 'legacy': return 'iNextOS：p27 3GiB 下载区 + p28 224.48GiB 系统';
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
		var statusEl, stepEl, layoutEl, kernelEl, logEl, taskListEl, emptyEl, logDetails;
		var btnFnosGpt, btnInxGpt, btnFnosFw, btnInxFw, tagFnos, tagInx;
		var taskNodes = {}, currentJobKey = null;

		function applyStatus(st) {
			var state = st.state || 'idle';
			var busy = (st.running === '1') || state === 'starting' || state === 'running';
			var layout = st.layout || 'unknown';
			if (statusEl) {
				statusEl.textContent = stateLabel(state);
				statusEl.style.color = (state === 'failed') ? '#b91c1c' : (state === 'done') ? '#15803d' : (busy ? '#b45309' : '#1f2937');
			}
			if (stepEl) stepEl.textContent = st.step || '等待操作';
			if (layoutEl) layoutEl.textContent = layoutLabel(layout);
			if (kernelEl) kernelEl.textContent = st.kernel || '';
			if (tagFnos) tagFnos.textContent = st.fnos_tag || 'latest';
			if (tagInx) tagInx.textContent = st.inextos_tag || 'latest';
			if (btnFnosGpt) btnFnosGpt.disabled = busy;
			if (btnInxGpt) btnInxGpt.disabled = busy;
			if (btnFnosFw) btnFnosFw.disabled = busy || layout !== 'fnos-new';
			if (btnInxFw) btnInxFw.disabled = busy || layout !== 'legacy';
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

		function refresh() {
			return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
				applyStatus(res[0]);
				renderTasks(res[1]);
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
		function startGpt(sys) {
			var name = sys === 'fnos' ? 'fnOS' : 'iNextOS';
			runCmd([ 'gpt', sys ], '确认写入 ' + name + ' GPT？\n\n只写 GPT，不会自动重启；p27/p28 原有数据会失效。重启后仍进入本过渡固件，再点击第二步刷入系统固件。');
		}
		function startFw(sys, tag) {
			var name = sys === 'fnos' ? 'fnOS' : 'iNextOS';
			var ver = (tag && tag !== 'latest') ? tag : 'latest';
			var target = sys === 'fnos' ? 'p16 内核和 p27 系统' : 'p16 内核和 p28 系统';
			runCmd([ 'start', sys, (tag && tag !== 'latest') ? tag : '' ], '确认刷入 ' + name + ' ' + ver + '？\n\n将下载 Release 并覆盖 ' + target + '，不会修改 p18 过渡系统，不会自动重启。刷写期间请勿断电，完成后手动重启。');
		}
		function mkBtn(label, handler) {
			return E('button', { 'class': 'cbi-button cbi-button-apply', 'type': 'button', 'style': 'padding:6px 14px;margin-right:8px;', 'click': handler }, label);
		}
		function card(sys, title, desc, tagSetter, gptBtnSetter, fwBtnSetter) {
			var tagEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '…');
			tagSetter(tagEl);
			var b1 = mkBtn('1. 刷入 GPT（需重启）', function() { startGpt(sys); });
			var b2 = mkBtn('2. 刷入系统固件', function() { startFw(sys, tagEl.textContent); });
			gptBtnSetter(b1); fwBtnSetter(b2);
			return E('div', { 'style': 'border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;' }, [
				E('div', { 'style': 'font-size:16px;font-weight:600;margin-bottom:4px;' }, title),
				E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:6px;' }, desc),
				E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:10px;' }, [ '最新 Release: ', tagEl ]),
				E('div', {}, [ b1, b2 ])
			]);
		}

		return Promise.all([ loadStatus(), loadTasks(), loadLog() ]).then(function(res) {
			statusEl = E('span', { 'style': 'font-weight:700;' }, '…');
			stepEl = E('span', { 'style': 'margin-left:12px;color:#334155;' }, '');
			layoutEl = E('span', { 'style': 'color:#334155;' }, '…');
			kernelEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '');
			emptyEl = E('div', { 'class': 'fwi-empty' }, '点击上方按钮开始；执行后这里会逐条显示下载、校验、格式化与刷写进度。');
			taskListEl = E('div', { 'class': 'fwi-list' });
			logEl = E('pre', { 'style': 'margin:10px 0 0;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;max-height:320px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:12px;line-height:1.45;' }, res[2] || '(暂无日志)');
			logDetails = E('details', { 'style': 'margin-top:14px;' }, [
				E('summary', { 'style': 'cursor:pointer;font-size:13px;color:#475569;' }, '原始日志（排错用）'),
				logEl
			]);

			var root = E('div', { 'class': 'cbi-map' }, [
				E('style', {}, TASK_CSS),
				E('h2', {}, 'AX1800 Pro 过渡固件安装器'),
				E('div', { 'style': 'padding:12px 14px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:13px;margin-bottom:12px;' }, '本固件位于 p16 内核 + p18 rootfs。流程：先点「1. 刷入 GPT」→ 手动重启仍进入本固件 → 回到此页点「2. 刷入系统固件」。想刷 fnOS 就选 fnOS GPT + fnOS 固件；想刷 iNextOS 就选 iNextOS GPT + iNextOS 固件。刷 GPT 不改 p16/p18；刷系统固件会覆盖 p16 及目标系统分区。'),
				E('div', { 'style': 'padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;' }, [
					E('div', { 'style': 'font-size:14px;' }, [ '状态：', statusEl, stepEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:6px;' }, [ '当前 GPT：', layoutEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:4px;' }, [ '内核：', kernelEl ])
				]),
				card('fnos', 'fnOS', 'p27 15GiB ext4 rootfs，p28 212.48GiB 存储；下载临时放 p28。第二步仅在当前 GPT 为 fnOS 时可点。', function(el) { tagFnos = el; }, function(el) { btnFnosGpt = el; }, function(el) { btnFnosFw = el; }),
				card('inextos', 'iNextOS', 'p27 3GiB 下载区，p28 224.48GiB ext4 rootfs；下载放 p27。第二步仅在当前 GPT 为 iNextOS 时可点。', function(el) { tagInx = el; }, function(el) { btnInxGpt = el; }, function(el) { btnInxFw = el; }),
				E('div', { 'style': 'display:flex;align-items:baseline;justify-content:space-between;margin:18px 0 6px;' }, [
					E('h3', { 'style': 'margin:0;' }, '执行进度'),
					E('span', { 'style': 'font-size:12px;color:#64748b;' }, '每秒刷新')
				]),
				emptyEl,
				taskListEl,
				logDetails
			]);
			applyStatus(res[0]);
			renderTasks(res[1]);
			poll.add(refresh, 1);
			return root;
		});
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});