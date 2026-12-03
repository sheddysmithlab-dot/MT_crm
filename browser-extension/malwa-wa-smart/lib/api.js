/* CRM API client used by the service worker. The token is never logged. */
(function (root) {
  const LC = (root.MalwaLC = root.MalwaLC || {});
  const BASE_PATH = '/integrations/whatsapp-web';
  const TIMEOUT_MS = 20000;

  function baseUrl(settings) {
    return String(settings.crmBaseUrl || LC.DEFAULT_CRM_URL).replace(/\/+$/, '');
  }

  async function request(settings, path, { method = 'GET', body } = {}) {
    if (!settings.token) return { kind: 'unauthorized', status: 0, error: 'Connect code missing' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${baseUrl(settings)}${BASE_PATH}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      if (res.ok) return { kind: 'ok', status: res.status, data };
      const detail = data && data.detail ? String(data.detail).slice(0, 200) : `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) return { kind: 'unauthorized', status: res.status, error: detail };
      if (res.status === 429 || res.status >= 500) return { kind: 'retry', status: res.status, error: detail };
      return { kind: 'reject', status: res.status, error: detail };
    } catch (err) {
      const msg = err && err.name === 'AbortError' ? 'Request timed out' : 'Network error';
      return { kind: 'retry', status: 0, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  LC.api = {
    ping: (settings) => request(settings, '/ping'),
    sendMessage: (settings, payload) => request(settings, '/messages', { method: 'POST', body: payload }),
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
