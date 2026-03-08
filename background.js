const tabData = new Map();
const attachedTabs = new Set();
let monitoringEnabled = false;

function ensureTabData(tabId) {
  if (!tabData.has(tabId)) {
    tabData.set(tabId, { errors: [], requests: new Map() });
  }
  return tabData.get(tabId);
}

function canAttachToTab(tab) {
  if (!tab || !tab.url) return false;
  return tab.url.startsWith('http://') || tab.url.startsWith('https://');
}

function attachDebugger(tabId) {
  if (!monitoringEnabled) return;
  if (attachedTabs.has(tabId)) return;
  chrome.debugger.attach({ tabId }, '1.3', () => {
    if (chrome.runtime.lastError) return;
    attachedTabs.add(tabId);
    chrome.debugger.sendCommand({ tabId }, 'Network.enable', {
      maxResourceBufferSize: 10 * 1024 * 1024,
      maxTotalBufferSize: 50 * 1024 * 1024,
    });
  });
}

function detachDebugger(tabId) {
  if (!attachedTabs.has(tabId)) return;
  chrome.debugger.detach({ tabId }, () => {
    chrome.runtime.lastError;
  });
  attachedTabs.delete(tabId);
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  const { tabId } = source;
  const data = ensureTabData(tabId);

  if (method === 'Network.requestWillBeSent') {
    if (params.type !== 'XHR' && params.type !== 'Fetch') return;
    data.requests.set(params.requestId, {
      id: params.requestId,
      url: params.request.url,
      method: params.request.method,
      requestHeaders: params.request.headers,
      requestBody: params.request.postData || null,
      timestamp: Date.now(),
      startTime: params.wallTime,
      status: null,
      statusText: null,
      responseHeaders: null,
      responseBody: null,
      mimeType: null,
      size: null,
      duration: null,
      error: null,
    });
  }

  if (method === 'Network.responseReceived') {
    const req = data.requests.get(params.requestId);
    if (req) {
      req.status = params.response.status;
      req.statusText = params.response.statusText;
      req.responseHeaders = params.response.headers;
      req.mimeType = params.response.mimeType;
    }
  }

  if (method === 'Network.loadingFinished') {
    const req = data.requests.get(params.requestId);
    if (!req) return;
    req.size = params.encodedDataLength;
    req.duration = Date.now() - req.timestamp;
    chrome.debugger.sendCommand(
      { tabId },
      'Network.getResponseBody',
      { requestId: params.requestId },
      (response) => {
        if (chrome.runtime.lastError || !response) return;
        req.responseBody = response.body;
        req.base64Encoded = response.base64Encoded;
      }
    );
  }

  if (method === 'Network.loadingFailed') {
    const req = data.requests.get(params.requestId);
    if (req) {
      req.error = params.errorText;
      req.duration = Date.now() - req.timestamp;
    }
  }
});

chrome.debugger.onDetach.addListener((source) => {
  attachedTabs.delete(source.tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId, (tab) => {
    if (chrome.runtime.lastError) return;
    if (canAttachToTab(tab)) attachDebugger(tabId);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading') {
    tabData.set(tabId, { errors: [], requests: new Map() });
    if (canAttachToTab(tab)) attachDebugger(tabId);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  detachDebugger(tabId);
  tabData.delete(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'CONSOLE_EVENT') {
    const tabId = sender.tab?.id;
    if (tabId) {
      const data = ensureTabData(tabId);
      data.errors.push({
        level: message.level,
        args: message.args,
        timestamp: message.timestamp,
      });
    }
    return false;
  }

  if (message.type === 'GET_TAB_DATA') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) {
        sendResponse({ errors: [], requests: [], attached: false, monitoringEnabled });
        return;
      }
      chrome.tabs.get(tabId, (tab) => {
        if (canAttachToTab(tab)) attachDebugger(tabId);
      });
      const data = ensureTabData(tabId);
      sendResponse({
        errors: data.errors,
        requests: Array.from(data.requests.values()),
        attached: attachedTabs.has(tabId),
        monitoringEnabled,
      });
    });
    return true;
  }

  if (message.type === 'SET_MONITORING') {
    monitoringEnabled = message.enabled;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) { sendResponse({ ok: true }); return; }
      if (monitoringEnabled) {
        chrome.tabs.get(tabId, (tab) => {
          if (canAttachToTab(tab)) attachDebugger(tabId);
        });
      } else {
        detachDebugger(tabId);
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === 'CLEAR_TAB_DATA') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId) {
        tabData.set(tabId, { errors: [], requests: new Map() });
      }
      sendResponse({ ok: true });
    });
    return true;
  }
});
