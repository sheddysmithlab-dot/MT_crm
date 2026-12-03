/* Runs at document_start on web.whatsapp.com, before WhatsApp rewrites the URL.
 * - Remembers the /send?phone= target for content/pdf-sender.js.
 * - If this is an extra WhatsApp tab (wa.me link, PDF link, other site) and
 *   WhatsApp Web is already open, asks the service worker to open the chat in
 *   that tab and close this one, so "open in another window" never appears. */
(function () {
  const PHONE_KEY = 'malwaWaTargetPhone';
  let url;
  try {
    url = new URL(location.href);
  } catch {
    return;
  }
  if (!/^\/send\/?$/.test(url.pathname)) return;
  const digits = String(url.searchParams.get('phone') || '').replace(/\D/g, '');
  if (digits.length < 10) return;

  try { sessionStorage.setItem(PHONE_KEY, digits.slice(-10)); } catch { /* storage blocked */ }

  if (url.searchParams.get('malwa') === '1') return;

  try {
    chrome.runtime.sendMessage({
      type: 'routeWaSend',
      phone: digits,
      text: url.searchParams.get('text') || '',
    }, () => {
      void chrome.runtime.lastError;
    });
  } catch { /* extension reloaded — let WhatsApp load normally */ }
})();
