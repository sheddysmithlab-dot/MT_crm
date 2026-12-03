/* Runs only on the CRM site. Lets the CRM open a WhatsApp chat or hand over an
 * estimate PDF. Does not touch WhatsApp Web or the lead-capture reader. */
(function () {
  try {
    document.documentElement.dataset.malwaWaExt = chrome.runtime.getManifest().version;
  } catch {
    document.documentElement.dataset.malwaWaExt = '1';
  }

  const ROUTES = {
    MALWA_WA_SEND_PDF: (data) => ({
      type: 'stagePdf',
      phone: data.phone,
      filename: data.filename,
      base64: data.base64,
      text: data.text,
    }),
    MALWA_WA_SEND_TEXT: (data) => ({
      type: 'stageText',
      phone: data.phone,
      text: data.text,
    }),
    MALWA_WA_SEND_ESTIMATE: (data) => ({
      type: 'stageEstimate',
      phone: data.phone,
      downloadUrl: data.downloadUrl,
      filename: data.filename,
      estimate: data.estimate || {},
    }),
    MALWA_WA_OPEN_CHAT: (data) => ({
      type: 'openChat',
      phone: data.phone,
      text: data.text,
    }),
    MALWA_WA_SEND_BATCH: (data) => ({
      type: 'stageBatch',
      items: Array.isArray(data.items) ? data.items : [],
      skipped: Array.isArray(data.skipped) ? data.skipped : [],
    }),
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'malwa-crm' || !ROUTES[data.type]) return;

    chrome.runtime.sendMessage(ROUTES[data.type](data), (resp) => {
      const runtimeError = chrome.runtime.lastError;
      window.postMessage({
        source: 'malwa-extension',
        type: `${data.type}_ACK`,
        ok: !runtimeError && !!(resp && resp.ok),
        error: runtimeError ? runtimeError.message : ((resp && resp.error) || ''),
      }, window.location.origin);
    });
  });
})();
