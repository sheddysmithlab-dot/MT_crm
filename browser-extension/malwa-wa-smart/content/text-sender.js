/* Pastes the staged estimate text into WhatsApp Web and presses Send.
 * PDF is not attached — only the text + download link goes out. */
(function () {
  const SEL = {
    main: '#main',
    compose: '#main footer div[contenteditable="true"][role="textbox"], #main footer div[contenteditable="true"]',
    sendIcon: '[data-icon="send"], [data-icon="wds-ic-send-filled"], [data-icon="send-light"]',
  };
  const PHONE_KEY = 'malwaWaTargetPhone';
  const WAIT_MS = 40000;

  function last10(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : '';
  }

  function phoneFromUrl() {
    try {
      return last10(new URL(location.href).searchParams.get('phone') || '');
    } catch {
      return '';
    }
  }

  function rememberTarget() {
    const fromUrl = phoneFromUrl();
    if (fromUrl) {
      try { sessionStorage.setItem(PHONE_KEY, fromUrl); } catch { /* private mode */ }
    }
    try {
      return fromUrl || sessionStorage.getItem(PHONE_KEY) || '';
    } catch {
      return fromUrl;
    }
  }

  function showToast(message) {
    const id = 'malwa-wa-text-toast';
    const existing = document.getElementById(id);
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = id;
    el.textContent = message;
    el.style.cssText = [
      'position:fixed',
      'bottom:24px',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:2147483646',
      'background:#111827',
      'color:#fff',
      'padding:10px 14px',
      'border-radius:8px',
      'font:14px/1.4 sans-serif',
      'box-shadow:0 8px 24px rgba(0,0,0,.25)',
      'max-width:90vw',
    ].join(';');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 7000);
  }

  function waitFor(read, timeoutMs) {
    return new Promise((resolve) => {
      const found = read();
      if (found) {
        resolve(found);
        return;
      }
      const startedAt = Date.now();
      const timer = setInterval(() => {
        const next = read();
        if (next || Date.now() - startedAt > timeoutMs) {
          clearInterval(timer);
          resolve(next || null);
        }
      }, 400);
    });
  }

  function composeBox() {
    return document.querySelector(SEL.compose);
  }

  function footerSendButton() {
    const footer = document.querySelector('#main footer');
    if (!footer) return null;
    const icon = footer.querySelector(SEL.sendIcon);
    if (icon) return icon.closest('button, [role="button"]') || icon;
    return footer.querySelector('button[aria-label="Send"], button[aria-label="भेजें"], [data-tab="11"]');
  }

  function copiesOf(compose) {
    const plain = (compose.innerText || compose.textContent || '').replace(/\u200b/g, '');
    const marker = 'SIR APKI GADI NUMBE';
    if (!plain.includes(marker)) return 0;
    return plain.split(marker).length - 1;
  }

  function insertText(compose, text) {
    if (!compose || !text) return false;
    if (copiesOf(compose) >= 1) return copiesOf(compose) === 1;
    compose.focus();
    const lines = String(text).split('\n');
    lines.forEach((line, index) => {
      if (index > 0) document.execCommand('insertLineBreak');
      if (line) document.execCommand('insertText', false, line);
    });
    return copiesOf(compose) === 1;
  }

  function runtimeSend(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (resp) => {
          void chrome.runtime.lastError;
          resolve(resp || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  async function deliver() {
    const root = document.documentElement;
    if (root.dataset.malwaEstSend === 'done' || root.dataset.malwaEstSend === 'busy') {
      return { ok: true, sent: root.dataset.malwaEstSend === 'done', waiting: root.dataset.malwaEstSend === 'busy' };
    }
    const compose = composeBox();
    if (!compose) return { ok: true, waiting: true };

    root.dataset.malwaEstSend = 'busy';
    const target = rememberTarget();
    const resp = await runtimeSend({ type: 'peekStagedText', phone: target });
    if (!resp || !resp.ok || !resp.text) {
      delete root.dataset.malwaEstSend;
      return { ok: true, empty: true };
    }

    if (root.dataset.malwaEstId || copiesOf(compose) > 1) {
      delete root.dataset.malwaEstSend;
      return { ok: true, waiting: true };
    }
    const pasted = root.dataset.malwaEstFilled === '1' || insertText(compose, resp.text);
    if (!pasted || copiesOf(compose) !== 1) {
      delete root.dataset.malwaEstSend;
      if (!pasted) showToast('Message paste nahi hua');
      return { ok: false, error: copiesOf(compose) > 1 ? 'duplicate text' : 'paste failed' };
    }
    root.dataset.malwaEstFilled = '1';

    const sendBtn = await waitFor(footerSendButton, 4000);
    if (sendBtn) {
      sendBtn.click();
    } else {
      compose.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true,
      }));
    }
    root.dataset.malwaEstSend = 'done';
    await runtimeSend({ type: 'clearStagedText' });
    showToast('Estimate message WhatsApp pe send ho gaya');
    return { ok: true, sent: true };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'deliverStagedText') return;
    deliver().then(sendResponse);
    return true;
  });
})();
