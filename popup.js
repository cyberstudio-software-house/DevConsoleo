let errors = [];
let requests = [];
let refreshTimer = null;
const expandedNetItems = new Set();
const activeDetailTabs = new Map();
const expandedErrors = new Set();

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
}

function fmtSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function fmtDuration(ms) {
  if (!ms && ms !== 0) return '';
  if (ms < 1000) return ms + 'ms';
  return (ms / 1000).toFixed(2) + 's';
}

function methodClass(m) {
  const v = (m || 'get').toLowerCase();
  return ['get', 'post', 'put', 'delete', 'patch'].includes(v) ? v : 'other';
}

function statusClass(status, error) {
  if (error) return 'err';
  if (!status) return 'pending';
  if (status < 300) return 's2xx';
  if (status < 400) return 's3xx';
  if (status < 500) return 's4xx';
  return 's5xx';
}

function fmtArgs(args) {
  if (!args?.length) return '';
  return args
    .map((a) => {
      if (a.type === 'error') return a.message || 'Error';
      if (a.type === 'object') return a.value;
      return a.value;
    })
    .join(' ');
}

function getStack(args) {
  return args?.find((a) => a.type === 'error' && a.stack)?.stack || null;
}

function prettyJson(body) {
  if (!body) return null;
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

function renderHeaders(headers) {
  if (!headers) return '<span class="muted">—</span>';
  const obj =
    typeof headers === 'string'
      ? (() => {
          try {
            return JSON.parse(headers);
          } catch {
            return null;
          }
        })()
      : headers;
  if (!obj) return esc(headers);
  return Object.entries(obj)
    .map(([k, v]) => `<span class="hkey">${esc(k)}</span><span class="hval">${esc(v)}</span>`)
    .join('');
}

function renderErrors() {
  const list = document.getElementById('list-errors');
  const empty = document.getElementById('empty-errors');
  const badge = document.getElementById('badge-errors');
  badge.textContent = errors.length;
  badge.className = 'badge' + (errors.length ? ' red' : '');

  if (!errors.length) {
    empty.style.display = 'flex';
    list.innerHTML = '';
    return;
  }
  empty.style.display = 'none';

  list.innerHTML = errors
    .map((err, i) => {
      const msg = esc(fmtArgs(err.args));
      const stack = getStack(err.args);
      return `
      <div class="error-item">
        <div class="error-row" data-idx="${i}">
          <span class="level-badge ${err.level}">${err.level}</span>
          <span class="error-msg">${msg}</span>
          <span class="error-time">${fmtTime(err.timestamp)}</span>
        </div>
        ${
          stack
            ? `<div class="error-expand" id="ee-${i}">
            <div class="stack-trace">${esc(stack)}</div>
          </div>`
            : ''
        }
      </div>`;
    })
    .join('');

  list.querySelectorAll('.error-row[data-idx]').forEach((row) => {
    const idx = Number(row.dataset.idx);
    const expand = document.getElementById(`ee-${idx}`);
    if (expand && expandedErrors.has(idx)) expand.classList.add('open');
    row.addEventListener('click', () => {
      if (!expand) return;
      expand.classList.toggle('open');
      if (expand.classList.contains('open')) expandedErrors.add(idx);
      else expandedErrors.delete(idx);
    });
  });
}

function splitUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return { host: u.host, path: u.pathname + u.search };
  } catch {
    return { host: '', path: rawUrl };
  }
}

function renderNetwork() {
  const list = document.getElementById('list-network');
  const empty = document.getElementById('empty-network');
  const badge = document.getElementById('badge-network');
  badge.textContent = requests.length;

  if (!requests.length) {
    empty.style.display = 'flex';
    list.innerHTML = '';
    return;
  }
  empty.style.display = 'none';

  list.innerHTML = requests
    .map((req, i) => {
      const { host, path } = splitUrl(req.url);
      const sc = statusClass(req.status, req.error);
      const statusLabel = req.error ? 'ERR' : req.status ? req.status : '···';
      const hasReqBody = !!req.requestBody;
      const savedTab = activeDetailTabs.get(req.id) ?? `np-rh-${i}`;

      return `
      <div class="net-item">
        <div class="net-row" data-idx="${i}" data-reqid="${esc(req.id)}">
          <span class="method-badge ${methodClass(req.method)}">${esc(req.method || 'GET')}</span>
          <span class="net-url" title="${esc(req.url)}">
            <span class="url-host">${esc(host)}</span>${esc(path)}
          </span>
          <span class="status-code ${sc}">${statusLabel}</span>
          <span class="net-meta">${fmtSize(req.size)} ${fmtDuration(req.duration)}</span>
        </div>
        <div class="net-expand ${expandedNetItems.has(req.id) ? 'open' : ''}" id="ne-${i}" data-reqid="${esc(req.id)}">
          <div class="detail-tabs">
            <span class="dtab ${savedTab === `np-rh-${i}` ? 'active' : ''}" data-panel="np-rh-${i}">Req Headers</span>
            ${hasReqBody ? `<span class="dtab ${savedTab === `np-rb-${i}` ? 'active' : ''}" data-panel="np-rb-${i}">Req Body</span>` : ''}
            <span class="dtab ${savedTab === `np-sh-${i}` ? 'active' : ''}" data-panel="np-sh-${i}">Res Headers</span>
            <span class="dtab ${savedTab === `np-sb-${i}` ? 'active' : ''}" data-panel="np-sb-${i}">Res Body</span>
          </div>
          <div class="dpanel ${savedTab === `np-rh-${i}` ? 'active' : ''}" id="np-rh-${i}">
            <div class="headers-grid">${renderHeaders(req.requestHeaders)}</div>
          </div>
          ${
            hasReqBody
              ? `<div class="dpanel ${savedTab === `np-rb-${i}` ? 'active' : ''}" id="np-rb-${i}">
              <div class="body-toolbar">
                <button class="btn-copy" data-reqid="${esc(req.id)}" data-bodytype="request">Copy</button>
              </div>
              <pre class="body-content">${esc(prettyJson(req.requestBody) || req.requestBody)}</pre>
            </div>`
              : ''
          }
          <div class="dpanel ${savedTab === `np-sh-${i}` ? 'active' : ''}" id="np-sh-${i}">
            ${
              req.responseHeaders
                ? `<div class="headers-grid">${renderHeaders(req.responseHeaders)}</div>`
                : `<span class="muted">Waiting for response…</span>`
            }
          </div>
          <div class="dpanel ${savedTab === `np-sb-${i}` ? 'active' : ''}" id="np-sb-${i}">
            ${
              req.error
                ? `<span class="muted">${esc(req.error)}</span>`
                : req.responseBody !== null && req.responseBody !== undefined
                ? req.base64Encoded
                  ? `<span class="muted">[Binary / base64 encoded]</span>`
                  : `<div class="body-toolbar">
                      <button class="btn-copy" data-reqid="${esc(req.id)}" data-bodytype="response">Copy</button>
                    </div>
                    <pre class="body-content">${esc(prettyJson(req.responseBody) || req.responseBody)}</pre>`
                : `<span class="muted">Loading…</span>`
            }
          </div>
        </div>
      </div>`;
    })
    .join('');

  list.querySelectorAll('.btn-copy').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const req = requests.find((r) => r.id === btn.dataset.reqid);
      if (!req) return;
      const raw = btn.dataset.bodytype === 'response' ? req.responseBody : req.requestBody;
      const text = prettyJson(raw) || raw || '';
      navigator.clipboard.writeText(text).then(() => {
        btn.textContent = 'Copied!';
        btn.classList.add('copied');
        setTimeout(() => {
          btn.textContent = 'Copy';
          btn.classList.remove('copied');
        }, 1500);
      });
    });
  });

  list.querySelectorAll('.net-row[data-reqid]').forEach((row) => {
    row.addEventListener('click', () => {
      const reqId = row.dataset.reqid;
      const expand = document.getElementById(`ne-${row.dataset.idx}`);
      expand.classList.toggle('open');
      if (expand.classList.contains('open')) expandedNetItems.add(reqId);
      else expandedNetItems.delete(reqId);
    });
  });

  list.querySelectorAll('.dtab').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.stopPropagation();
      const netItem = tab.closest('.net-item');
      const reqId = netItem.querySelector('.net-row').dataset.reqid;
      netItem.querySelectorAll('.dtab').forEach((t) => t.classList.remove('active'));
      netItem.querySelectorAll('.dpanel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(tab.dataset.panel).classList.add('active');
      activeDetailTabs.set(reqId, tab.dataset.panel);
    });
  });
}

function loadData() {
  chrome.runtime.sendMessage({ type: 'GET_TAB_DATA' }, (resp) => {
    if (chrome.runtime.lastError || !resp) return;
    errors = resp.errors || [];
    requests = resp.requests || [];
    const btn = document.getElementById('btn-toggle');
    btn.textContent = resp.monitoringEnabled ? '■ Stop' : '▶ Start';
    btn.className = 'btn-toggle' + (resp.monitoringEnabled ? ' active' : '');
    renderErrors();
    renderNetwork();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`panel-${tab.dataset.tab}`).classList.add('active');
    });
  });

  document.getElementById('btn-toggle').addEventListener('click', () => {
    const btn = document.getElementById('btn-toggle');
    const enabling = btn.className === 'btn-toggle';
    chrome.runtime.sendMessage({ type: 'SET_MONITORING', enabled: enabling }, loadData);
  });

  document.getElementById('btn-clear').addEventListener('click', () => {
    expandedNetItems.clear();
    activeDetailTabs.clear();
    expandedErrors.clear();
    chrome.runtime.sendMessage({ type: 'CLEAR_TAB_DATA' }, loadData);
  });

  loadData();
  refreshTimer = setInterval(loadData, 1500);
});

window.addEventListener('unload', () => {
  clearInterval(refreshTimer);
});
