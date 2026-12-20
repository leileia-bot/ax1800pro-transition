'use strict';
'require view';
'require fs';
'require poll';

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
	case 'fnos-new': return '新 GPT（fnOS）：p27 15GiB 系统 + p28 212.48GiB 存储';
	case 'legacy': return '旧 GPT（iNextOS）：p27 3GiB 下载区 + p28 224.48GiB 系统';
	default: return '未识别的 GPT 布局';
	}
}

return view.extend({
	render: function() {
		var statusEl, stepEl, layoutEl, kernelEl, logEl, btnFnosGpt, btnInxGpt, btnFnosFw, btnInxFw, tagFnos, tagInx;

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
		function refresh() {
			return Promise.all([ loadStatus(), loadLog() ]).then(function(res) {
				applyStatus(res[0]);
				if (logEl && res[1] !== logEl.textContent) { logEl.textContent = res[1]; logEl.scrollTop = logEl.scrollHeight; }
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
			var name = sys === 'fnos' ? 'fnOS 新布局' : 'iNextOS 旧布局';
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

		return Promise.all([ loadStatus(), loadLog() ]).then(function(res) {
			statusEl = E('span', { 'style': 'font-weight:700;' }, '…');
			stepEl = E('span', { 'style': 'margin-left:12px;color:#334155;' }, '');
			layoutEl = E('span', { 'style': 'color:#334155;' }, '…');
			kernelEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '');
			logEl = E('pre', { 'style': 'margin:12px 0 0;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;max-height:360px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:12px;line-height:1.45;' }, res[1] || '(暂无日志)');

			var root = E('div', { 'class': 'cbi-map' }, [
				E('h2', {}, 'AX1800 Pro 过渡固件安装器'),
				E('div', { 'style': 'padding:12px 14px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:13px;margin-bottom:12px;' }, '本固件位于 p16 内核 + p18 rootfs。流程：先点「1. 刷入 GPT」→ 手动重启仍进入本固件 → 回到此页点「2. 刷入系统固件」。想刷 fnOS 就选 fnOS GPT + fnOS 固件；想刷 iNextOS 就选 iNextOS GPT + iNextOS 固件。刷 GPT 不改 p16/p18；刷系统固件会覆盖 p16 及目标系统分区。'),
				E('div', { 'style': 'padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;' }, [
					E('div', { 'style': 'font-size:14px;' }, [ '状态：', statusEl, stepEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:6px;' }, [ '当前 GPT：', layoutEl ]),
					E('div', { 'style': 'font-size:13px;margin-top:4px;' }, [ '内核：', kernelEl ])
				]),
				card('fnos', 'fnOS（新布局）', 'p27 15GiB ext4 rootfs，p28 212.48GiB 存储；下载临时放 p28。第二步仅在当前为新 GPT 时可点。', function(el) { tagFnos = el; }, function(el) { btnFnosGpt = el; }, function(el) { btnFnosFw = el; }),
				card('inextos', 'iNextOS（旧布局）', 'p27 3GiB 下载区，p28 224.48GiB ext4 rootfs；下载放 p27。第二步仅在当前为旧 GPT 时可点。', function(el) { tagInx = el; }, function(el) { btnInxGpt = el; }, function(el) { btnInxFw = el; }),
				E('h3', { 'style': 'margin:18px 0 6px;' }, '执行日志'),
				logEl
			]);
			applyStatus(res[0]);
			poll.add(refresh, 5);
			return root;
		});
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
