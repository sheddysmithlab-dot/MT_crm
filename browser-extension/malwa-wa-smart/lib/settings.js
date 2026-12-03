/* Malwa WA Smart — settings. Community auto-capture is always on. */
(function (root) {
  const LC = (root.MalwaLC = root.MalwaLC || {});
  const DEFAULT_CRM_URL = 'https://crm.malwatrolley.com/api';
  const CRM_WEB_URL = 'https://crm.malwatrolley.com';
  const WHATSAPP_URL = 'https://web.whatsapp.com';

  const DEFAULT_SETTINGS = {
    settingsVersion: 20,
    crmBaseUrl: DEFAULT_CRM_URL,
    token: '',
    enabled: true,
    paused: false,
    mode: 'auto',
    sources: { openChat: true, chatList: true, manual: true, communityGroups: true },
    communityBridge: true,
    communityAutoCapture: true,
    captureMedia: true,
    filters: { skipMediaOnly: false, skipSavedContacts: false, minLength: 1 },
    uncertainAction: 'review',
    retentionDays: 7,
  };

  function deepMerge(base, extra) {
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return extra ?? base;
    const out = { ...base };
    for (const [k, v] of Object.entries(extra)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        out[k] = deepMerge(base[k], v);
      } else if (v !== undefined) out[k] = v;
    }
    return out;
  }

  async function getSettings() {
    const { settings } = await chrome.storage.local.get('settings');
    return deepMerge(DEFAULT_SETTINGS, settings || {});
  }

  async function saveSettings(patch) {
    const current = await getSettings();
    const next = deepMerge(current, patch || {});
    await chrome.storage.local.set({ settings: next });
    return next;
  }

  function todayKey(d = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function emptyStats() {
    return { date: todayKey(), read: 0, qualified: 0, review: 0, ignored: 0, duplicates: 0, sent: 0, failed: 0, reasons: {} };
  }

  function sendToWorker(message) {
    return new Promise((resolve) => {
      try {
        if (!chrome.runtime || !chrome.runtime.id) {
          resolve({ ok: false, error: 'Extension reload — WhatsApp pe F5 dabao' });
          return;
        }
        chrome.runtime.sendMessage(message, (resp) => {
          if (chrome.runtime.lastError) {
            const m = chrome.runtime.lastError.message || '';
            resolve({
              ok: false,
              error: /invalidated|receiving end/i.test(m)
                ? 'Extension reload — WhatsApp pe F5 dabao'
                : m,
            });
          } else resolve(resp || { ok: false });
        });
      } catch (err) {
        resolve({ ok: false, error: String(err && err.message ? err.message : err) });
      }
    });
  }

  Object.assign(LC, {
    DEFAULT_CRM_URL,
    CRM_WEB_URL,
    WHATSAPP_URL,
    DEFAULT_SETTINGS,
    deepMerge,
    getSettings,
    saveSettings,
    todayKey,
    emptyStats,
    sendToWorker,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
