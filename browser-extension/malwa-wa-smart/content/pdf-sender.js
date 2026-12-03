/* Attaches a staged estimate PDF in the open WhatsApp Web chat.
 * Selectors live only in this file. Never presses Send — the user confirms. */
(function () {
  const SEL = {
    main: '#main',
    compose: '#main footer div[contenteditable="true"][role="textbox"], #main footer div[contenteditable="true"]',
    attachButton: '#main footer [data-icon="plus"], #main footer [data-icon="attach-menu-plus"], #main footer button[aria-label*="Attach" i], #main footer [aria-label*="attach" i]',
    documentMenu: '[data-icon="document"], [aria-label="Document"], [aria-label*="Document" i]',
    fileInput: 'input[type="file"][accept*="pdf"], input[type="file"][accept*="application"], #main input[type="file"], input[type="file"]',
    headerTitle: '#main header span[title], #main header span[dir="auto"]',
  };
  const PHONE_KEY = 'malwaWaTargetPhone';
  const WAIT_MS = 40000;
  let started = false;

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

  function clearTarget() {
    try { sessionStorage.removeItem(PHONE_KEY); } catch { /* ignore */ }
  }

  function showToast(message) {
    const id = 'malwa-wa-pdf-toast';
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

  function fileFromBase64(base64, filename) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename || 'estimate.pdf', { type: 'application/pdf' });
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

  function attachFile(file) {
    const input = document.querySelector(SEL.fileInput);
    if (input) {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const box = document.querySelector(SEL.compose);
    if (!box || typeof ClipboardEvent !== 'function') return false;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    box.focus();
    box.dispatchEvent(new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer,
    }));
    return true;
  }

  async function deliver() {
    if (started) return;
    const target = rememberTarget();
    if (!target) return;
    started = true;
    try {
      const main = await waitFor(() => document.querySelector(SEL.main), WAIT_MS);
      const compose = await waitFor(() => document.querySelector(SEL.compose), WAIT_MS);
      if (!main || !compose) {
        showToast('PDF attach nahi hui, Downloads se khud attach karein');
        clearTarget();
        return;
      }
      const resp = await chrome.runtime.sendMessage({ type: 'takeStagedPdf', phone: target });
      // No staged PDF (e.g. text-only estimate send) — leave target for text-sender.js
      if (!resp || !resp.ok || !resp.pdf || !resp.pdf.base64) {
        started = false;
        return;
      }
      const file = fileFromBase64(resp.pdf.base64, resp.pdf.filename);
      const plus = document.querySelector(SEL.attachButton);
      if (plus) plus.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
      const documentItem = document.querySelector(SEL.documentMenu);
      if (documentItem) {
        (documentItem.closest('button, [role="button"], li') || documentItem).click();
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      const attached = attachFile(file);
      clearTarget();
      if (!attached) showToast('PDF attach nahi hui, Downloads se khud attach karein');
    } catch {
      clearTarget();
      showToast('PDF attach nahi hui, Downloads se khud attach karein');
    }
  }

  function schedule() {
    setTimeout(deliver, 600);
  }

  if (document.body) {
    const observer = new MutationObserver(() => {
      if (!started && document.querySelector(SEL.main)) schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  schedule();
})();
