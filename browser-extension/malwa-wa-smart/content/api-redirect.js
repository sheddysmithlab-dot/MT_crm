/* wa.me redirects desktop browsers to the api.whatsapp.com "Continue to chat"
 * page. Skip it: open the chat straight in the WhatsApp Web tab. */
(function () {
  let url;
  try {
    url = new URL(location.href);
  } catch {
    return;
  }
  const digits = String(url.searchParams.get('phone') || '').replace(/\D/g, '');
  if (digits.length < 10) return;
  const text = url.searchParams.get('text') || '';

  const fallback = () => {
    const params = new URLSearchParams({ phone: digits });
    if (text) params.set('text', text);
    location.replace(`https://web.whatsapp.com/send?${params.toString()}`);
  };

  try {
    chrome.runtime.sendMessage({ type: 'openChat', phone: digits, text, closeSenderTab: true }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.ok) fallback();
    });
  } catch {
    fallback();
  }
})();
