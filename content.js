(function () {
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('injected.js');
  (document.head || document.documentElement).prepend(script);
  script.addEventListener('load', () => script.remove());

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (!event.data?.__devMonitor) return;
    chrome.runtime.sendMessage({
      type: 'CONSOLE_EVENT',
      level: event.data.level,
      args: event.data.args,
      timestamp: event.data.timestamp,
    });
  });
})();
