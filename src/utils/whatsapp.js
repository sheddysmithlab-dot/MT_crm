import { normalizeCustomerPhone } from '@/utils/customerIdentity';

/** 91 + last 10 digits, or '' when the number is too short to open WhatsApp. */
export const toWaPhone = (phone) => {
  const last10 = normalizeCustomerPhone(phone);
  if (last10.length < 10) return '';
  return `91${last10}`;
};

/** Clickable link shown on the estimate (opens WhatsApp). */
export const toWhatsAppLink = (phone) => {
  const waPhone = toWaPhone(phone);
  return waPhone ? `https://wa.me/${waPhone}` : '';
};

/** Desktop chat URL used by the Send button and the browser extension. */
export const toWhatsAppWebLink = (phone, text = '') => {
  const waPhone = toWaPhone(phone);
  if (!waPhone) return '';
  const url = new URL('https://web.whatsapp.com/send');
  url.searchParams.set('phone', waPhone);
  if (text) url.searchParams.set('text', text);
  return url.toString();
};

export const isMobileDevice = () =>
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

export const hasWhatsAppExtension = () =>
  typeof document !== 'undefined' && !!document.documentElement.dataset.malwaWaExt;

const waitForExtensionAck = (ackType, timeoutMs) =>
  new Promise((resolve) => {
    const onMessage = (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.source !== 'malwa-extension' || data.type !== ackType) return;
      cleanup();
      resolve({ ok: !!data.ok, error: data.error || '' });
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve({ ok: false, error: 'timeout' });
    }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    }
    window.addEventListener('message', onMessage);
  });

// Covers the extension's background worker waking up, so a slow reply doesn't also open a second tab
const OPEN_CHAT_ACK_TIMEOUT_MS = 5000;

/** Opens the customer's chat in WhatsApp Web. With the Malwa extension the chat
 * opens in the most recently used WhatsApp tab; otherwise a single named tab is reused. */
export const openWhatsAppChat = async (phone, text = '') => {
  const waPhone = toWaPhone(phone);
  if (!waPhone) return false;
  if (hasWhatsAppExtension()) {
    const ack = waitForExtensionAck('MALWA_WA_OPEN_CHAT_ACK', OPEN_CHAT_ACK_TIMEOUT_MS);
    window.postMessage(
      { source: 'malwa-crm', type: 'MALWA_WA_OPEN_CHAT', phone: waPhone, text },
      window.location.origin
    );
    if ((await ack).ok) return true;
  }
  window.open(toWhatsAppWebLink(waPhone, text), 'malwa_whatsapp');
  return true;
};

/** onClick for the blue wa.me number: href stays wa.me for print/PDF/mobile. */
export const handleWhatsAppLinkClick = (event, phone) => {
  if (isMobileDevice() || !toWaPhone(phone)) return;
  event.preventDefault();
  if (hasWhatsAppExtension()) {
    openWhatsAppChat(phone);
  } else {
    window.open(toWhatsAppWebLink(phone), 'malwa_whatsapp');
  }
};

export const waitForWhatsAppPdfAck = (timeoutMs = OPEN_CHAT_ACK_TIMEOUT_MS) =>
  waitForExtensionAck('MALWA_WA_SEND_PDF_ACK', timeoutMs);

export const waitForWhatsAppTextAck = (timeoutMs = OPEN_CHAT_ACK_TIMEOUT_MS) =>
  waitForExtensionAck('MALWA_WA_SEND_TEXT_ACK', timeoutMs);

export const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => {
    const result = String(reader.result || '');
    resolve(result.includes(',') ? result.split(',')[1] : result);
  };
  reader.onerror = () => reject(reader.error || new Error('Could not read file'));
  reader.readAsDataURL(blob);
});

/** Hands a list of files to the extension, which opens each chat in turn and
 * sends them automatically. items: [{ phone, name, filename, base64, mimeType, caption }];
 * skipped: names without a number, listed in the extension's summary. */
export const sendWhatsAppBatch = async (items, skipped = []) => {
  if (!hasWhatsAppExtension()) return { ok: false, error: 'extension missing' };
  const ack = waitForExtensionAck('MALWA_WA_SEND_BATCH_ACK', 4000);
  window.postMessage(
    {
      source: 'malwa-crm',
      type: 'MALWA_WA_SEND_BATCH',
      items: items.map((it) => ({ ...it, phone: toWaPhone(it.phone) })),
      skipped,
    },
    window.location.origin
  );
  return ack;
};

/** Extension attaches the PDF in the open chat and prefills the caption. */
export const sendWhatsAppPdf = async (phone, { filename, base64, text } = {}) => {
  const waPhone = toWaPhone(phone);
  if (!waPhone) return { ok: false, error: 'invalid phone' };
  const caption = String(text || '').slice(0, 900);
  if (hasWhatsAppExtension() && base64) {
    const ack = waitForWhatsAppPdfAck(8000);
    window.postMessage(
      {
        source: 'malwa-crm',
        type: 'MALWA_WA_SEND_PDF',
        phone: waPhone,
        filename: filename || 'document.pdf',
        base64,
        text: caption,
      },
      window.location.origin
    );
    const resp = await ack;
    if (resp.ok) return { ok: true, attached: true };
  }
  return sendWhatsAppText(phone, caption || text);
};

/**
 * Upload a public PDF link when the API is up, then always hand the file to
 * the Chrome extension. A missing API (404) must not block WhatsApp.
 */
export const sendJobPdfWhatsApp = async ({ phone, filename, base64, buildText, upload }) => {
  let downloadUrl = '';
  if (typeof upload === 'function') {
    try {
      const uploaded = await upload();
      downloadUrl = uploaded?.downloadUrl || uploaded?.download_url || '';
    } catch (err) {
      console.warn('[whatsapp] PDF link upload skipped', err?.message || err);
    }
  }
  const text = typeof buildText === 'function' ? buildText(downloadUrl) : '';
  const sent = await sendWhatsAppPdf(phone, { filename, base64, text });
  return { ...sent, downloadUrl };
};

const extensionVersion = () =>
  (typeof document !== 'undefined' && document.documentElement.dataset.malwaWaExt) || '';

const extensionAtLeast = (major, minor) => {
  const [a, b] = extensionVersion().split('.').map((n) => parseInt(n, 10) || 0);
  return a > major || (a === major && b >= minor);
};

/**
 * Hands the estimate JSON + server PDF link to the extension.
 * The extension builds the WhatsApp text and sends it (no PDF attachment).
 * Older extensions get the ready-made text via the text/open-chat messages they already understand.
 */
export const sendEstimateViaExtension = async (phone, payload = {}) => {
  const waPhone = toWaPhone(phone);
  if (!waPhone) return { ok: false, error: 'Customer mobile number missing' };
  if (!hasWhatsAppExtension()) {
    return {
      ok: false,
      error: 'Malwa extension nahi mili. Chrome me extension on karke CRM page refresh karo.',
    };
  }
  const items = (Array.isArray(payload.items) ? payload.items : [])
    .map((it, idx) => ({
      sno: idx + 1,
      work: String(it?.work || it?.item || it?.name || '').trim(),
    }))
    .filter((it) => it.work);
  const estimate = {
    vehicleNo: String(payload.vehicleNo || '').trim(),
    partyName: String(payload.partyName || '').trim(),
    amount: Number(payload.amount) || 0,
    items,
  };
  const downloadUrl = String(payload.downloadUrl || '').trim();
  const text = estimateWhatsAppText({
    vehicleNo: estimate.vehicleNo,
    items,
    amount: estimate.amount,
    downloadUrl,
  });

  const post = (type, extra = {}) => {
    window.postMessage(
      { source: 'malwa-crm', type, phone: waPhone, ...extra },
      window.location.origin
    );
  };

  if (extensionAtLeast(1, 5)) {
    const ack = waitForExtensionAck('MALWA_WA_SEND_ESTIMATE_ACK', 8000);
    post('MALWA_WA_SEND_ESTIMATE', {
      downloadUrl,
      filename: String(payload.filename || '').trim(),
      estimate,
      text,
    });
    const resp = await ack;
    if (resp.ok) return resp;
  }

  if (extensionAtLeast(1, 4)) {
    const ack = waitForExtensionAck('MALWA_WA_SEND_TEXT_ACK', 8000);
    post('MALWA_WA_SEND_TEXT', { text });
    const resp = await ack;
    if (resp.ok) return resp;
  }

  const opened = await openWhatsAppChat(waPhone, '');
  if (opened) {
    try { await navigator.clipboard.writeText(text); } catch { /* clipboard optional */ }
    return {
      ok: false,
      error: `Extension v${extensionVersion() || '?'} purani hai. chrome://extensions → Malwa Smart Lead Capture → Reload, phir CRM refresh. WhatsApp chat khol diya, message copy hai.`,
    };
  }
  return {
    ok: false,
    error: `Extension v${extensionVersion() || '?'} ne chat nahi kholi. chrome://extensions pe Reload karo, phir CRM refresh.`,
  };
};

/** Opens WhatsApp Web via the extension and sends text only (no PDF file). */
export const sendWhatsAppText = async (phone, text) => {
  const waPhone = toWaPhone(phone);
  if (!waPhone) return { ok: false, error: 'invalid phone' };
  const message = String(text || '').slice(0, 4000);
  if (!hasWhatsAppExtension()) {
    return {
      ok: false,
      error: 'Malwa extension nahi mili. Chrome me extension on karke page reload karo.',
    };
  }
  const ack = waitForWhatsAppTextAck(8000);
  window.postMessage(
    { source: 'malwa-crm', type: 'MALWA_WA_SEND_TEXT', phone: waPhone, text: message },
    window.location.origin
  );
  const resp = await ack;
  if (resp.ok) return resp;
  // Long Hindi text must never go in the URL — that stops WhatsApp Web from opening.
  await openWhatsAppChat(waPhone, '');
  return {
    ok: false,
    error: 'Extension purani hai. chrome://extensions pe Malwa extension Reload karo, phir Send dabao.',
  };
};

/** Compact WhatsApp body: vehicle + numbered work list + amount + PDF link. */
export const documentWhatsAppText = ({
  docLabel = 'ESTIMATE',
  amountLabel = 'estimate ammount',
  vehicleNo,
  items = [],
  amount,
  downloadUrl,
} = {}) => {
  const vehicle = String(vehicleNo || '').trim() || '—';
  const label = String(docLabel || 'DOCUMENT').toUpperCase();
  const lines = [
    `SIR APKI GADI NUMBE ${vehicle}`,
    '',
  ];
  const workLines = (Array.isArray(items) ? items : [])
    .map((it, idx) => {
      const name = String(it?.item || it?.name || it?.work || '').trim();
      if (!name) return null;
      return `${idx + 1}\t${name}`;
    })
    .filter(Boolean);
  if (workLines.length) {
    lines.push(...workLines, '');
  }
  const amt = Number(amount);
  const amtText = Number.isFinite(amt)
    ? String(Math.round(amt))
    : String(amount || '').trim();
  if (amtText) lines.push(`${amountLabel} : ${amtText}/-`);
  lines.push(
    `HO RAHA HE AAP LINK PER CLICK KAR K PURA PDF ${label} DOWNLOAD KAR SAKTEIN HAIN`
  );
  if (downloadUrl) lines.push(String(downloadUrl).trim());
  return lines.join('\n').trim();
};

/** Compact estimate WhatsApp body (legacy helper). */
export const estimateWhatsAppText = (opts = {}) =>
  documentWhatsAppText({
    docLabel: 'ESTIMATE',
    amountLabel: 'estimate ammount',
    ...opts,
  });

export const labourBillWhatsAppText = (opts = {}) =>
  documentWhatsAppText({
    docLabel: 'LABOUR BILL',
    amountLabel: 'labour bill ammount',
    ...opts,
  });

export const invoiceWhatsAppText = (opts = {}) =>
  documentWhatsAppText({
    docLabel: 'INVOICE',
    amountLabel: 'invoice ammount',
    ...opts,
  });
