// Cầu nối giữa app Bonbon Marketing (tab Mini tools) và tiện ích. Chỉ chạy trên domain app.
(() => {
  'use strict';
  if (globalThis.__bbAppBridge) return; globalThis.__bbAppBridge = true;
  const ORIGIN = location.origin;
  let port = null;
  const toPage = m => window.postMessage({ source: 'bb-ext', ...m }, ORIGIN);
  function connect() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'bb-app' });
    port.onMessage.addListener(toPage);
    port.onDisconnect.addListener(() => { port = null; toPage({ type: 'disconnected' }); });
    return port;
  }
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== ORIGIN || e.data?.source !== 'bb-page') return;
    const { source, ...msg } = e.data;
    if (!['hello', 'status', 'ping', 'run', 'resume', 'discardFull', 'auto', 'stop', 'jobs', 'options', 'garaHello', 'garaStart', 'garaStop', 'garaReset', 'garaSync'].includes(msg.type)) return;
    try { connect().postMessage(msg); } catch (err) { port = null; toPage({ type: 'error', error: 'Mất kết nối tiện ích; tải lại trang.' }); }
  });
  toPage({ type: 'present' });
})();
