(function () {
  if (window.__devMonitorInjected) return;
  window.__devMonitorInjected = true;

  const _error = console.error.bind(console);
  const _warn = console.warn.bind(console);
  const _log = console.log.bind(console);

  function serialize(arg) {
    try {
      if (arg instanceof Error) {
        return { type: 'error', message: arg.message, stack: arg.stack };
      }
      if (typeof arg === 'object' && arg !== null) {
        return { type: 'object', value: JSON.stringify(arg, null, 2) };
      }
      return { type: 'primitive', value: String(arg) };
    } catch {
      return { type: 'primitive', value: '[Unserializable]' };
    }
  }

  function dispatch(level, args) {
    window.postMessage(
      {
        __devMonitor: true,
        level,
        args: Array.from(args).map(serialize),
        timestamp: Date.now(),
      },
      '*'
    );
  }

  console.error = (...args) => {
    _error(...args);
    dispatch('error', args);
  };

  console.warn = (...args) => {
    _warn(...args);
    dispatch('warn', args);
  };

  console.log = (...args) => {
    _log(...args);
    dispatch('log', args);
  };

  window.addEventListener('error', (e) => {
    dispatch('error', [
      { type: 'error', message: e.message, stack: e.error?.stack || null },
    ]);
  });

  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    dispatch('error', [
      {
        type: 'error',
        message: r?.message || String(r),
        stack: r?.stack || null,
      },
    ]);
  });
})();
