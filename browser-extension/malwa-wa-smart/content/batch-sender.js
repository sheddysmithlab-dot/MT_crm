/* Sends the work-order JPEGs staged by the CRM ("Send All on WhatsApp").
 * The service worker opens one chat at a time in this tab; on every load this
 * script asks for the current item, attaches the image, adds the caption,
 * presses Send and waits for the clock icon to clear before reporting back.
 * Does nothing when no batch is running, so pdf-sender.js / reader.js are untouched.
 * Selectors live only in this file. */
(function () {
  const SEL = {
    main: '#main',
    compose: '#main footer div[contenteditable="true"][role="textbox"], #main footer div[contenteditable="true"]',
    attachButton: '#main footer [data-icon="plus"], #main footer [data-icon="attach-menu-plus"], #main footer button[aria-label*="Attach" i]',
    imageInput: 'input[type="file"][accept*="image"]',
    sendIcon: '[data-icon="send"], [data-icon="wds-ic-send-filled"], [aria-label="Send"]',
    editable: 'div[contenteditable="true"]',
    popup: '[data-animate-modal-popup="true"], div[role="dialog"]',
    pendingIcon: '#main [data-icon="msg-time"]',
  };
  const PANEL_ID = 'malwa-wa-batch-panel';
  const LOAD_WAIT_MS = 40000;
  const PREVIEW_WAIT_MS = 15000;
  const UPLOAD_WAIT_MS = 90000;

  let stopped = false;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function send(message) {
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

  function waitFor(read, timeoutMs, stepMs = 400) {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const tick = () => {
        let found = null;
        try { found = read(); } catch { found = null; }
        if (found || stopped || Date.now() - startedAt > timeoutMs) {
          resolve(found || null);
          return;
        }
        setTimeout(tick, stepMs);
      };
      tick();
    });
  }

  const isVisible = (el) => !!el && el.getClientRects().length > 0;

  /** Send button of the media preview: never the one in the chat footer. */
  function previewSendButton() {
    const icons = Array.from(document.querySelectorAll(SEL.sendIcon));
    const icon = icons.find((el) => isVisible(el) && !el.closest('#main footer'));
    return icon ? (icon.closest('button, [role="button"]') || icon) : null;
  }

  function previewCaptionBox() {
    return Array.from(document.querySelectorAll(SEL.editable))
      .find((el) => isVisible(el) && !el.closest('#main footer') && !el.closest('#side') && !el.closest(`#${PANEL_ID}`)) || null;
  }

  function invalidNumberPopup() {
    return Array.from(document.querySelectorAll(SEL.popup))
      .find((el) => isVisible(el)
        && !el.closest('.malwa-lc-dialog')
        && /invalid|not on whatsapp|whatsapp par nahi/i.test(el.textContent || '')) || null;
  }

  function fileFromBase64(base64, filename, mimeType) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename || 'work-order.jpg', { type: mimeType || 'image/jpeg' });
  }

  function pasteFile(file) {
    const box = document.querySelector(SEL.compose);
    if (!box || typeof ClipboardEvent !== 'function') return false;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    box.focus();
    box.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
    return true;
  }

  async function attachViaMenu(file) {
    const plus = document.querySelector(SEL.attachButton);
    if (plus) {
      (plus.closest('button, [role="button"]') || plus).click();
      await sleep(400);
    }
    const input = document.querySelector(SEL.imageInput);
    if (!input) return false;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // ---------- progress panel ----------
  function panel() {
    let el = document.getElementById(PANEL_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = PANEL_ID;
    el.style.cssText = [
      'position:fixed', 'top:16px', 'right:16px', 'z-index:2147483646', 'width:320px',
      'background:#fff', 'color:#111827', 'border-radius:10px', 'overflow:hidden',
      'box-shadow:0 10px 30px rgba(0,0,0,.25)', 'font:13px/1.45 sans-serif',
    ].join(';');
    el.innerHTML = '<div data-part="head" style="background:#25D366;color:#fff;padding:8px 12px;font-weight:700;display:flex;justify-content:space-between;align-items:center">'
      + '<span>Malwa Work Orders</span>'
      + '<button data-part="stop" style="background:#fff;color:#b91c1c;border:0;border-radius:6px;padding:2px 10px;font-weight:700;cursor:pointer">Stop</button>'
      + '</div><div data-part="body" style="padding:10px 12px;max-height:50vh;overflow:auto"></div>';
    document.body.appendChild(el);
    el.querySelector('[data-part="stop"]').addEventListener('click', async () => {
      stopped = true;
      const resp = await send({ type: 'cancelBatch' });
      showSummary(resp && resp.summary);
    });
    return el;
  }

  function setStatus(text) {
    const body = panel().querySelector('[data-part="body"]');
    body.textContent = text;
  }

  function showSummary(summary) {
    const el = panel();
    const stop = el.querySelector('[data-part="stop"]');
    stop.textContent = 'Close';
    stop.style.color = '#111827';
    stop.onclick = () => el.remove();
    const body = el.querySelector('[data-part="body"]');
    body.textContent = '';
    if (!summary) {
      body.textContent = 'Work order bhejna band kar diya.';
      return;
    }
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:700;margin-bottom:6px';
    title.textContent = `${summary.status === 'cancelled' ? 'Ruk gaya' : 'Ho gaya'}: ${summary.sent}/${summary.total} bheje gaye`;
    body.appendChild(title);
    (summary.results || []).forEach((r) => {
      const row = document.createElement('div');
      row.style.color = r.ok ? '#047857' : '#b91c1c';
      row.textContent = `${r.ok ? '\u2713' : '\u2717'} ${r.name}${r.ok ? '' : ` (${r.error})`}`;
      body.appendChild(row);
    });
    (summary.skipped || []).forEach((name) => {
      const row = document.createElement('div');
      row.style.color = '#6b7280';
      row.textContent = `- ${name} (number nahi tha)`;
      body.appendChild(row);
    });
  }

  // ---------- one item ----------
  async function sendItem(item) {
    const ready = await waitFor(() => {
      if (invalidNumberPopup()) return 'invalid';
      return document.querySelector(SEL.main) && document.querySelector(SEL.compose) ? 'ready' : null;
    }, LOAD_WAIT_MS);
    if (stopped) return { ok: false, error: 'stopped' };
    if (ready === 'invalid') return { ok: false, error: 'number WhatsApp par nahi hai' };
    if (ready !== 'ready') return { ok: false, error: 'chat nahi khuli' };

    await sleep(800);
    const file = fileFromBase64(item.base64, item.filename, item.mimeType);
    pasteFile(file);
    let sendBtn = await waitFor(previewSendButton, 6000);
    if (!sendBtn && !stopped) {
      await attachViaMenu(file);
      sendBtn = await waitFor(previewSendButton, PREVIEW_WAIT_MS);
    }
    if (stopped) return { ok: false, error: 'stopped' };
    if (!sendBtn) return { ok: false, error: 'image attach nahi hui' };

    if (item.caption) {
      const box = previewCaptionBox();
      if (box) {
        box.focus();
        try { document.execCommand('insertText', false, item.caption); } catch { /* caption is optional */ }
        await sleep(300);
      }
    }
    if (stopped) return { ok: false, error: 'stopped' };
    (previewSendButton() || sendBtn).click();

    const closed = await waitFor(() => !previewSendButton(), PREVIEW_WAIT_MS);
    if (!closed) return { ok: false, error: 'send nahi hua' };
    await sleep(1500);
    let clearPolls = 0;
    const uploaded = await waitFor(() => {
      clearPolls = document.querySelector(SEL.pendingIcon) ? 0 : clearPolls + 1;
      return clearPolls >= 3;
    }, UPLOAD_WAIT_MS, 500);
    if (!uploaded) return { ok: false, error: 'upload pending (internet check karein)' };
    return { ok: true };
  }

  async function run() {
    const resp = await send({ type: 'batchCurrent' });
    const item = resp && resp.item;
    if (!item) return;
    setStatus(`Work Order bhej rahe hain ${item.index + 1}/${item.total}: ${item.name}`);
    let result;
    try {
      result = await sendItem(item);
    } catch (err) {
      result = { ok: false, error: (err && err.message) || 'error' };
    }
    if (stopped) return;
    const done = await send({ type: 'batchItemDone', batchId: item.batchId, index: item.index, ok: result.ok, error: result.error });
    if (done && done.finished) {
      showSummary(done.summary);
    } else if (done && done.next) {
      setStatus(`${result.ok ? 'Bhej diya' : `Fail (${result.error})`}: ${item.name}. Agla: ${done.next.name} (${done.next.index + 1}/${done.next.total})...`);
    }
  }

  setTimeout(run, 800);
})();
