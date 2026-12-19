'use strict';
'require view';
'require fs';
'require poll';

function parseKV(text) {
	var out = {};
	(text || '').split(/\r?\n/).forEach(function(line) {
		var i = line.indexOf('=');
		if (i > 0)
			out[line.substring(0, i)] = line.substring(i + 1);
	});
	return out;
}

function loadStatus() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'status' ]).then(function(r) {
		return parseKV(r.stdout || '');
	}).catch(function() {
		return { state: 'failed', step: '无法读取后台状态', running: '0' };
	});
}

function loadLog() {
	return fs.exec('/usr/sbin/fwinstaller', [ 'log' ]).then(function(r) {
		return r.stdout || '';
	}).catch(function() {
		return '';
	});
}

function stateLabel(s) {
	switch (s) {
	case 'idle': return '空闲';
	case 'starting': return '启动中';
	case 'running': return '刷写中';
	case 'done': return '刷写完成（请手动重启）';
	case 'failed': return '失败';
	default: return s || '空闲';
	}
}

return view.extend({
	render: function() {
		var statusEl, stepEl, logEl, btnInextos, btnFnos, tagInextos, tagFnos;

		function applyStatus(st) {
			var state = st.state || 'idle';
			var busy = (st.running === '1') || state === 'starting' || state === 'running';
			if (statusEl) {
				statusEl.textContent = stateLabel(state);
				statusEl.style.color = (state === 'failed') ? '#b91c1c' :
					(state === 'done') ? '#15803d' :
					(busy ? '#b45309' : '#1f2937');
			}
			if (stepEl) stepEl.textContent = st.step || '等待操作';
			if (tagInextos) tagInextos.textContent = st.inextos_tag || 'latest';
			if (tagFnos) tagFnos.textContent = st.fnos_tag || 'latest';
			if (btnInextos) btnInextos.disabled = busy;
			if (btnFnos) btnFnos.disabled = busy;
		}

		function refresh() {
			return Promise.all([ loadStatus(), loadLog() ]).then(function(res) {
				applyStatus(res[0]);
				if (logEl && res[1] !== logEl.textContent) {
					logEl.textContent = res[1];
					logEl.scrollTop = logEl.scrollHeight;
				}
			});
		}

		function startInstall(sys, tag) {
			var name = (sys === 'inextos') ? 'iNextOS' : 'fnOS';
			var ver = (tag && tag !== 'latest') ? tag : 'latest';
			if (!window.confirm('确认刷入 ' + name + ' ' + ver + '？\n\n将下载 Release 并覆盖 p16 内核和 p28 系统（p18 过渡系统保留）。刷写期间请勿断电，完成后需手动重启。'))
				return;
			fs.exec('/usr/sbin/fwinstaller', [ 'start', sys, (tag && tag !== 'latest') ? tag : '' ]).then(function(r) {
				if (r.code !== 0) {
					window.alert('启动失败：' + (r.stderr || r.stdout || ('exit ' + r.code)));
				}
				refresh();
			}).catch(function(e) {
				window.alert('调用失败：' + e);
			});
		}

		function card(sys, title, desc, tagSetter) {
			var tagEl = E('span', { 'style': 'font-family:monospace;color:#334155;' }, '…');
			tagSetter(tagEl);
			var btn = E('button', {
				'class': 'cbi-button cbi-button-apply',
				'type': 'button',
				'style': 'padding:6px 14px;',
				'onclick': function() {
					startInstall(sys, tagEl.textContent);
				}
			}, '下载并刷入');
			if (sys === 'inextos') btnInextos = btn; else btnFnos = btn;
			return E('div', {
				'style': 'border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:12px 0;background:#f8fafc;'
			}, [
				E('div', { 'style': 'display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;' }, [
					E('div', {}, [
						E('div', { 'style': 'font-size:16px;font-weight:600;margin-bottom:4px;' }, title),
						E('div', { 'style': 'font-size:13px;color:#475569;margin-bottom:6px;' }, desc),
						E('div', { 'style': 'font-size:13px;color:#475569;' }, [ '最新 Release: ', tagEl ])
					]),
					btn
				])
			]);
		}

		return Promise.all([ loadStatus(), loadLog() ]).then(function(res) {
			statusEl = E('span', { 'style': 'font-weight:700;' }, '…');
			stepEl = E('span', { 'style': 'margin-left:12px;color:#334155;' }, '');
			logEl = E('pre', {
				'style': 'margin:12px 0 0;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;max-height:360px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:12px;line-height:1.45;'
			}, res[1] || '(暂无日志)');

			var root = E('div', { 'class': 'cbi-map' }, [
				E('h2', {}, 'AX1800 Pro 固件安装器'),
				E('div', {
					'style': 'padding:12px 14px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:13px;margin-bottom:12px;'
				}, '此固件只作为 p16+p18 维护/过渡系统使用。刷写会覆盖 p16 内核和 p28 系统，不改 p18 过渡系统；请从 p27（/mnt/p27）下载，刷写期间不要断电，完成后手动重启。'),
				E('div', { 'style': 'padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;' }, [
					E('div', { 'style': 'font-size:14px;' }, [ '状态：', statusEl, stepEl ]),
				]),
				card('inextos', 'iNextOS AX1800 Pro', 'leileia-bot/inextos-ax1800pro · p16 全量内核 + p28 ext4 rootfs', function(el) { tagInextos = el; }),
				card('fnos', 'fnOS AX1800 Pro', 'leileia-bot/ax1800pro-fnos · p16 内核 + p28 ext4 rootfs', function(el) { tagFnos = el; }),
				E('h3', { 'style': 'margin:18px 0 6px;' }, '刷写日志'),
				logEl
			]);

			applyStatus(res[0]);
			poll.add(refresh, 3);
			return root;
		});
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});