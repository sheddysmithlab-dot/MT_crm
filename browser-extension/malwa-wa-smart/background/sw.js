/* Background service worker: filters, classifies, de-duplicates and queues
 * captured messages, then syncs them to Malwa CRM with retry/backoff.
 * All state lives in chrome.storage.local so MV3 restarts lose nothing. */
importScripts(
  '../lib/settings.js',
  '../lib/phone.js',
  '../lib/community.js',
  '../lib/dedupe.js',
  '../lib/api.js',
);

const LC = self.MalwaLC;

const QUEUE_MAX = 500;
const MAX_ATTEMPTS = 8;
const BACKOFF_MS = [30e3, 60e3, 120e3, 300e3, 900e3];
const FLUSH_BATCH = 20;
const ALARM_FLUSH = 'malwa-flush';
const ALARM_PRUNE = 'malwa-prune';

const inFlight = new Set();

// Serialize read-modify-write cycles on storage
let chain = Promise.resolve();
function withLock(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

async function loadState() {
  const data = await chrome.storage.local.get(['queue', 'seen', 'stats', 'meta']);
  let stats = data.stats || LC.emptyStats();
  if (stats.date !== LC.todayKey()) stats = LC.emptyStats();
  return {
    queue: Array.isArray(data.queue) ? data.queue : [],
    seen: data.seen || {},
    stats,
    meta: data.meta || {},
  };
}

/** Per-day count of why messages were not sent (reason labels only, never message text). */
function countReason(state, reason) {
  const reasons = state.stats.reasons || (state.stats.reasons = {});
  const key = String(reason || 'unknown').slice(0, 40);
  reasons[key] = (reasons[key] || 0) + 1;
}

function saveState(state) {
  return chrome.storage.local.set({ queue: state.queue, seen: state.seen, stats: state.stats, meta: state.meta });
}

function queueCounts(queue) {
  const c = { pending: 0, held: 0, failed: 0 };
  queue.forEach((q) => { if (c[q.state] != null) c[q.state] += 1; });
  return c;
}

async function updateBadge() {
  const [settings, state] = await Promise.all([LC.getSettings(), loadState()]);
  const counts = queueCounts(state.queue);
  let text = '';
  let color = '#16a34a';
  if (!settings.token || state.meta.tokenInvalid || (state.meta.health && state.meta.health.ok === false)) {
    text = '!';
    color = '#c8102e';
  } else if (!settings.enabled || settings.paused) {
    text = 'II';
    color = '#6b7280';
  } else if (counts.failed) {
    text = String(counts.failed);
    color = '#c8102e';
  } else if (counts.pending + counts.held) {
    text = String(counts.pending + counts.held);
    color = '#d97706';
  }
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
}

function buildPayload(msg, key, contentKey, cls) {
  const d = (cls && cls.details) || {};
  const route =
    msg.targetModule
      ? { module: msg.targetModule, page: msg.suggestedPage || '' }
      : (LC.community && LC.community.resolveGroup(msg.chatName || msg.senderName)) || null;
  const mediaType = msg.mediaType || (msg.hasMedia ? 'image' : 'text');
  const payload = {
    idempotency_key: key,
    content_key: contentKey,
    sender_name: String(msg.senderName || '').slice(0, 255),
    sender_phone: LC.phone.normalize(msg.senderPhone),
    chat_id: String(msg.chatId || '').slice(0, 128),
    chat_type: route ? 'group' : (msg.chatType || 'individual'),
    chat_name: String(msg.chatName || (route ? msg.senderName : '') || '').slice(0, 191),
    target_module: route ? route.module : (msg.targetModule || ''),
    suggested_page: route ? (route.page || msg.suggestedPage || '') : (msg.suggestedPage || ''),
    direction: msg.direction,
    message_text: String(msg.text || (mediaType !== 'text' ? `[${mediaType}]` : '')).slice(0, 4000),
    media_type: mediaType,
    captured_at: msg.timestamp || new Date().toISOString(),
    source: msg.source || (route ? 'community' : ''),
    quality: msg.quality || 'full',
    is_saved_contact: !!msg.isSavedContact,
    classification: cls.label,
    score: cls.score,
    category: cls.categoryLabel || (route ? route.module : ''),
    category_id: cls.categoryId || '',
    vehicle_brand: d.vehicleBrand || '',
    vehicle_model: d.vehicleModel || '',
    vehicle_no: d.vehicleNo || msg.vehicleNo || '',
    body_size: d.bodySize || '',
    quantity: d.quantity || '',
    manual: !!msg.manual,
    community_bridge: !!(msg.communityBridge || route),
    extension_version: chrome.runtime.getManifest().version,
  };
  if (msg.mediaBase64 && String(msg.mediaBase64).length < 12_000_000) {
    payload.media_base64 = msg.mediaBase64;
    payload.media_mime = msg.mediaMime || '';
    payload.media_filename = msg.mediaFilename || '';
  }
  return payload;
}

function notifyQualified(payload) {
  const who = payload.sender_name || payload.sender_phone || 'New contact';
  chrome.notifications.create(`lead-${payload.idempotency_key}`.slice(0, 200), {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: 'New lead enquiry captured',
    message: `${who}${payload.category ? ` - ${payload.category}` : ''}`,
    priority: 0,
  });
}

async function handleCapture(rawMsg, manual) {
  const result = await withLock(async () => {
    const settings = await LC.getSettings();
    if (!settings.token) return { ok: false, error: 'CRM connect code missing' };
    if (!manual && (!settings.enabled || settings.paused)) return { ok: false, outcome: 'paused' };

    const msg = { ...rawMsg, manual };
    if (msg.direction && msg.direction !== 'in') {
      return { ok: true, outcome: 'ignored', reason: 'outgoing' };
    }

    // HARD LOCK — only exact CRM community group titles (Jobs / Accounts / …).
    // Do NOT trust communityBridge / targetModule flags alone (spoof / old paths).
    const gate = LC.community && LC.community.assertCrmCommunityCapture
      ? LC.community.assertCrmCommunityCapture(msg)
      : { ok: false, route: null, reason: 'community_lib_missing' };
    if (!gate.ok || !gate.route) {
      const stateSkip = await loadState();
      stateSkip.stats.read += 1;
      stateSkip.stats.ignored = (stateSkip.stats.ignored || 0) + 1;
      countReason(stateSkip, 'not_crm_community_group');
      await saveState(stateSkip);
      return { ok: true, outcome: 'ignored', reason: 'not_crm_community_group' };
    }
    msg.communityBridge = true;
    msg.chatType = 'group';
    msg.source = 'community';
    msg.targetModule = gate.route.module;
    msg.suggestedPage = gate.route.page;
    msg.chatName = msg.chatName || gate.route.label;

    const state = await loadState();
    state.stats.read += 1;

    const key = LC.dedupe.makeKey(msg);
    const cKey = LC.dedupe.contentKey(msg);
    if (!manual && (LC.dedupe.isSeen(state.seen, key) || LC.dedupe.isSeen(state.seen, cKey))) {
      state.stats.duplicates += 1;
      countReason(state, 'duplicate');
      await saveState(state);
      return { ok: true, outcome: 'duplicate' };
    }

    LC.dedupe.markSeen(state.seen, key);
    LC.dedupe.markSeen(state.seen, cKey);
    state.stats.qualified += 1;

    const payload = buildPayload(msg, manual ? `${key}_manual` : key, cKey, {
      label: 'qualified',
      score: 80,
      categoryLabel: msg.targetModule || 'community',
      categoryId: msg.targetModule || '',
      details: {},
    });
    // Force community fields on wire payload (never individual / uncertain).
    payload.chat_type = 'group';
    payload.community_bridge = true;
    payload.source = 'community';
    payload.target_module = gate.route.module;
    payload.suggested_page = gate.route.page || payload.suggested_page || '';
    payload.classification = 'qualified';

    const now = Date.now();
    state.queue = state.queue.filter((q) => q.id !== payload.idempotency_key);
    state.queue.push({
      id: payload.idempotency_key,
      payload,
      state: 'pending',
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      lastError: '',
    });
    if (state.queue.length > QUEUE_MAX) {
      const dropped = state.queue.length - QUEUE_MAX;
      state.queue = state.queue.slice(dropped);
      state.meta.lastError = `Queue full - ${dropped} oldest item(s) dropped`;
    }
    await saveState(state);
    return { ok: true, outcome: 'captured' };
  });
  if (result.ok && result.outcome === 'captured') flush();
  updateBadge();
  return result;
}

async function flush() {
  const settings = await LC.getSettings();
  const due = await withLock(async () => {
    const state = await loadState();
    if (!settings.token || state.meta.tokenInvalid) return [];
    const now = Date.now();
    const maxAge = (settings.retentionDays || 7) * 24 * 60 * 60 * 1000;
    const before = state.queue.length;
    state.queue = state.queue.filter((q) => now - q.createdAt < maxAge);
    if (state.queue.length !== before) await saveState(state);
    return state.queue
      .filter((q) => q.state === 'pending' && q.nextAttemptAt <= now && !inFlight.has(q.id))
      .slice(0, FLUSH_BATCH);
  });

  for (const item of due) {
    inFlight.add(item.id);
    let resp;
    try {
      resp = await LC.api.sendMessage(settings, item.payload);
    } finally {
      inFlight.delete(item.id);
    }
    const stop = await withLock(async () => {
      const state = await loadState();
      const idx = state.queue.findIndex((q) => q.id === item.id);
      const now = Date.now();
      if (resp.kind === 'ok') {
        const res = resp.data && resp.data.result;
        if (idx >= 0) state.queue.splice(idx, 1);
        if (res === 'duplicate') state.stats.duplicates += 1;
        else if (res === 'rejected') state.stats.ignored += 1;
        else state.stats.sent += 1;
        state.meta.lastSyncAt = new Date().toISOString();
        state.meta.lastError = '';
      } else if (resp.kind === 'reject') {
        if (idx >= 0) state.queue.splice(idx, 1);
        state.stats.ignored += 1;
        state.meta.lastError = `Rejected by CRM: ${resp.error}`;
      } else if (resp.kind === 'unauthorized') {
        state.meta.tokenInvalid = true;
        state.meta.lastError = 'Connect code invalid or revoked';
        await saveState(state);
        return true;
      } else if (idx >= 0) {
        const q = state.queue[idx];
        q.attempts += 1;
        q.lastError = resp.error;
        if (q.attempts >= MAX_ATTEMPTS) {
          q.state = 'failed';
          state.stats.failed += 1;
        } else {
          q.nextAttemptAt = now + BACKOFF_MS[Math.min(q.attempts - 1, BACKOFF_MS.length - 1)];
        }
        state.meta.lastError = resp.error;
      }
      await saveState(state);
      return resp.kind === 'retry';
    });
    if (stop) break;
  }
  updateBadge();
}

async function moveState(from, to) {
  await withLock(async () => {
    const state = await loadState();
    state.queue.forEach((q) => {
      if (q.state === from) {
        q.state = to;
        q.attempts = 0;
        q.nextAttemptAt = Date.now();
      }
    });
    await saveState(state);
  });
  flush();
}

const WA_TAB_PATTERN = 'https://web.whatsapp.com/*';
const LAST_WA_TAB_KEY = 'lastWhatsAppTabId';

function isWhatsAppUrl(url) {
  return /^https:\/\/web\.whatsapp\.com\//.test(String(url || ''));
}

async function rememberWhatsAppTab(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab && isWhatsAppUrl(tab.url || tab.pendingUrl)) {
      await chrome.storage.session.set({ [LAST_WA_TAB_KEY]: tabId });
    }
  } catch { /* tab closed */ }
}

chrome.tabs.onActivated.addListener(({ tabId }) => { rememberWhatsAppTab(tabId); });
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (tab) rememberWhatsAppTab(tab.id);
  } catch { /* window closed */ }
});

/** The WhatsApp Web tab the user used most recently (any window), or null. */
async function findWhatsAppTab(excludeTabId = null) {
  const tabs = (await chrome.tabs.query({ url: WA_TAB_PATTERN })).filter((t) => t.id !== excludeTabId);
  if (!tabs.length) return null;
  if (tabs.length === 1) return tabs[0];
  if (tabs.some((t) => t.lastAccessed)) {
    return tabs.reduce((best, t) => ((t.lastAccessed || 0) > (best.lastAccessed || 0) ? t : best));
  }
  const stored = await chrome.storage.session.get(LAST_WA_TAB_KEY);
  const remembered = tabs.find((t) => t.id === (stored && stored[LAST_WA_TAB_KEY]));
  return remembered || tabs.find((t) => t.active) || tabs[0];
}

async function getStatus() {
  const [settings, state] = await Promise.all([LC.getSettings(), loadState()]);
  return {
    ok: true,
    enabled: settings.enabled,
    paused: settings.paused,
    mode: settings.mode,
    hasToken: !!settings.token,
    tokenInvalid: !!state.meta.tokenInvalid,
    lastSyncAt: state.meta.lastSyncAt || null,
    lastError: state.meta.lastError || '',
    health: state.meta.health || null,
    stats: state.stats,
    queue: queueCounts(state.queue),
  };
}

const STAGED_PDF_KEY = 'stagedPdf';
const STAGED_PDF_TTL_MS = 10 * 60 * 1000;
const STAGED_PDF_MAX_BYTES = 10 * 1024 * 1024;
const STAGED_TEXT_KEY = 'stagedText';
const STAGED_TEXT_TTL_MS = 10 * 60 * 1000;
const STAGED_TEXT_MAX_CHARS = 4000;

function phoneLast10(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

async function stagePdf(message) {
  const last10 = phoneLast10(message.phone);
  if (!last10) return { ok: false, error: 'Invalid phone' };
  const base64 = String(message.base64 || '');
  const bytes = Math.floor((base64.length * 3) / 4);
  if (!base64 || bytes > STAGED_PDF_MAX_BYTES) {
    return { ok: false, error: 'PDF is too large to attach' };
  }
  const phone = `91${last10}`;
  const text = String(message.text || '').slice(0, 1000);
  await chrome.storage.session.set({
    [STAGED_PDF_KEY]: {
      phone,
      filename: String(message.filename || 'estimate.pdf').slice(0, 180),
      base64,
      text,
      expiresAt: Date.now() + STAGED_PDF_TTL_MS,
    },
  });
  await openWhatsAppChat(phone, text);
  return { ok: true };
}

/** WhatsApp body built inside the extension from CRM estimate JSON + PDF link. */
function buildEstimateMessage(estimate, downloadUrl) {
  const src = estimate && typeof estimate === 'object' ? estimate : {};
  const vehicle = String(src.vehicleNo || src.vehicle_no || '').trim() || '—';
  const lines = [`SIR APKI GADI NUMBE ${vehicle}`, ''];
  const items = Array.isArray(src.items) ? src.items : [];
  let n = 0;
  items.forEach((it) => {
    const name = String((it && (it.work || it.item || it.name)) || '').trim();
    if (!name) return;
    n += 1;
    lines.push(`${n}\t${name}`);
  });
  if (n) lines.push('');
  const amt = Number(src.amount);
  if (Number.isFinite(amt) && amt > 0) lines.push(`estimate ammount : ${Math.round(amt)}/-`);
  lines.push('HO RAHA HE AAP LINK PER CLICK KAR K PURA PDF ESTIMATE DOWNLOAD KAR SAKTEIN HAIN');
  const link = String(downloadUrl || '').trim();
  if (link) lines.push(link);
  return lines.join('\n').trim().slice(0, STAGED_TEXT_MAX_CHARS);
}

/** CRM sends estimate JSON + server PDF link. Extension writes the text and sends it. */
async function stageEstimate(message) {
  const last10 = phoneLast10(message.phone);
  if (!last10) return { ok: false, error: 'Invalid phone' };
  const downloadUrl = String(message.downloadUrl || '').trim();
  if (!downloadUrl) return { ok: false, error: 'PDF download link missing' };
  const text = buildEstimateMessage(message.estimate, downloadUrl);
  if (!text) return { ok: false, error: 'Estimate text empty' };
  const phone = `91${last10}`;
  const sendId = String(Date.now());
  await chrome.storage.session.set({
    [STAGED_TEXT_KEY]: {
      phone,
      text,
      sendId,
      downloadUrl,
      estimate: message.estimate || {},
      filename: String(message.filename || '').slice(0, 180),
      expiresAt: Date.now() + STAGED_TEXT_TTL_MS,
    },
  });
  const opened = await openWhatsAppChat(phone, '');
  if (!opened || !opened.ok || !opened.tabId) {
    return { ok: false, error: 'WhatsApp Web tab nahi khula' };
  }
  // Reply to CRM immediately so the page does not time out while WhatsApp loads.
  pushUntilSent(opened.tabId, text, sendId).then(async (sent) => {
    if (sent === 'sent') await chrome.storage.session.remove(STAGED_TEXT_KEY);
  }).catch(() => {});
  return { ok: true, opened: true, tabId: opened.tabId };
}

/** Stage long estimate text and open chat without URL-encoding the whole message. */
async function stageText(message) {
  const last10 = phoneLast10(message.phone);
  if (!last10) return { ok: false, error: 'Invalid phone' };
  const text = String(message.text || '').trim().slice(0, STAGED_TEXT_MAX_CHARS);
  if (!text) return { ok: false, error: 'Empty message' };
  const phone = `91${last10}`;
  await chrome.storage.session.set({
    [STAGED_TEXT_KEY]: {
      phone,
      text,
      expiresAt: Date.now() + STAGED_TEXT_TTL_MS,
    },
  });
  // Phone only in the URL — Hindi item list is too long for a WhatsApp link
  const opened = await openWhatsAppChat(phone, '');
  if (!opened || !opened.ok || !opened.tabId) {
    return { ok: false, error: 'WhatsApp Web tab nahi khula' };
  }
  pushTextToTab(opened.tabId, phone);
  return { ok: true, tabId: opened.tabId };
}

async function readStagedText(message) {
  const stored = await chrome.storage.session.get(STAGED_TEXT_KEY);
  const staged = stored && stored[STAGED_TEXT_KEY];
  if (!staged) return null;
  if (!staged.expiresAt || staged.expiresAt < Date.now()) {
    await chrome.storage.session.remove(STAGED_TEXT_KEY);
    return null;
  }
  const want = phoneLast10(message && message.phone);
  if (want && phoneLast10(staged.phone) !== want) return null;
  return staged;
}

async function peekStagedText(message) {
  const staged = await readStagedText(message);
  if (!staged) return { ok: true, text: null };
  return { ok: true, text: staged.text || '', phone: staged.phone };
}

async function clearStagedText() {
  await chrome.storage.session.remove(STAGED_TEXT_KEY);
  return { ok: true };
}

/** Type the estimate once, one line at a time.
 * A clipboard paste makes WhatsApp write the same message twice: first with
 * the line breaks stripped, then again with the real lines. Send only after
 * a later check still sees exactly one copy. */
function pasteAndSendInPage(message, sendId) {
  const root = document.documentElement;
  if (root.dataset.malwaEstId === sendId && root.dataset.malwaEstSend === 'done') return 'sent';
  if (root.dataset.malwaEstId !== sendId) {
    delete root.dataset.malwaEstSend;
    delete root.dataset.malwaEstFilled;
    delete root.dataset.malwaEstWiped;
    root.dataset.malwaEstId = sendId;
  }
  const compose = document.querySelector('#main footer div[contenteditable="true"][role="textbox"]')
    || document.querySelector('#main footer div[contenteditable="true"]')
    || document.querySelector('footer div[contenteditable="true"]');
  if (!compose) return 'wait';

  const footer = document.querySelector('#main footer') || document.querySelector('footer');
  const icon = footer && footer.querySelector('[data-icon="send"], [data-icon="wds-ic-send-filled"], [data-icon="send-light"]');
  const btn = icon
    ? (icon.closest('button, [role="button"]') || icon)
    : (footer && footer.querySelector('button[aria-label="Send"], button[aria-label="भेजें"], [data-tab="11"]'));

  const marker = 'SIR APKI GADI NUMBE';
  const copies = () => {
    const plain = (compose.innerText || compose.textContent || '').replace(/\u200b/g, '');
    if (!plain.includes(marker)) return 0;
    return plain.split(marker).length - 1;
  };
  const wipe = () => {
    compose.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(compose);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('delete', false, null);
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
  };
  const typeLines = () => {
    compose.focus();
    const lines = String(message || '').split('\n');
    lines.forEach((line, index) => {
      if (index > 0) document.execCommand('insertLineBreak');
      if (line) document.execCommand('insertText', false, line);
    });
  };

  if (copies() > 1) {
    if (root.dataset.malwaEstWiped !== '1') {
      root.dataset.malwaEstWiped = '1';
      delete root.dataset.malwaEstFilled;
      try { wipe(); } catch { /* ignore */ }
    }
    return 'filled';
  }

  if (copies() === 1 && root.dataset.malwaEstFilled === '1') {
    if (btn) {
      btn.click();
      root.dataset.malwaEstSend = 'done';
      return 'sent';
    }
    return 'filled';
  }

  if (root.dataset.malwaEstFilled === '1') return 'filled';

  root.dataset.malwaEstFilled = '1';
  try {
    wipe();
    typeLines();
  } catch { /* next poll retries only if the box is still empty */ }
  if (copies() < 1) delete root.dataset.malwaEstFilled;
  return 'filled';
}

async function pushUntilSent(tabId, text, sendId) {
  const started = Date.now();
  while (Date.now() - started < 22000) {
    try {
      const injected = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: pasteAndSendInPage,
        args: [text, sendId],
      });
      const status = injected && injected[0] && injected[0].result;
      if (status === 'sent') return 'sent';
    } catch {
      try {
        const resp = await chrome.tabs.sendMessage(tabId, { type: 'deliverStagedText', phone: '', sendId, text });
        if (resp && resp.sent) return 'sent';
      } catch { /* content script not ready */ }
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  return 'timeout';
}

/** Keep asking the WhatsApp tab to paste + press Send until it does. */
function pushTextToTab(tabId, phone) {
  const started = Date.now();
  const tick = async () => {
    if (Date.now() - started > 45000) return;
    const still = await readStagedText({ phone });
    if (!still) return;
    try {
      const resp = await chrome.tabs.sendMessage(tabId, { type: 'deliverStagedText', phone });
      if (resp && resp.sent) return;
    } catch { /* content script not injected yet */ }
    setTimeout(tick, 1000);
  };
  setTimeout(tick, 800);
}

/** `malwa=1` tells content/send-router.js this load was opened by us (no re-routing). */
function waSendUrl(phone, text) {
  const params = new URLSearchParams({ phone });
  if (text) params.set('text', text);
  params.set('malwa', '1');
  // Force a real navigation so the sender script runs again on repeat sends
  params.set('malwa_t', String(Date.now()));
  return `https://web.whatsapp.com/send?${params.toString()}`;
}

async function focusTab(tab) {
  if (tab && tab.windowId != null) {
    try { await chrome.windows.update(tab.windowId, { focused: true }); } catch { /* focus is optional */ }
  }
}

/** Opens the chat in the WhatsApp Web tab that is already open, so WhatsApp
 * never shows "open in another window". `closeTabId` is a throw-away tab
 * (api.whatsapp.com landing page or a duplicate /send tab). */
async function openWhatsAppChat(phone, text, { closeTabId = null } = {}) {
  const url = waSendUrl(phone, String(text || '').slice(0, 1000));
  const target = await findWhatsAppTab(closeTabId);
  if (target) {
    await chrome.tabs.update(target.id, { url, active: true });
    await focusTab(target);
    if (closeTabId != null) {
      try { await chrome.tabs.remove(closeTabId); } catch { /* already closed */ }
    }
    return { ok: true, tabId: target.id };
  }
  if (closeTabId != null) {
    const reused = await chrome.tabs.update(closeTabId, { url, active: true });
    return { ok: true, tabId: reused && reused.id };
  }
  const created = await chrome.tabs.create({ url });
  return { ok: true, tabId: created && created.id };
}

async function openChat(message, sender) {
  const last10 = phoneLast10(message.phone);
  if (!last10) return { ok: false, error: 'Invalid phone' };
  const closeTabId = message.closeSenderTab && sender && sender.tab ? sender.tab.id : null;
  return openWhatsAppChat(`91${last10}`, message.text || '', { closeTabId });
}

/** A web.whatsapp.com/send tab opened from outside (wa.me link, PDF, another
 * site). If WhatsApp Web is already open elsewhere, move the chat there. */
async function routeWaSend(message, sender) {
  const last10 = phoneLast10(message.phone);
  const tabId = sender && sender.tab ? sender.tab.id : null;
  if (!last10 || tabId == null) return { ok: true, routed: false };
  if (!(await findWhatsAppTab(tabId))) return { ok: true, routed: false };
  await openWhatsAppChat(`91${last10}`, message.text || '', { closeTabId: tabId });
  return { ok: true, routed: true };
}

async function takeStagedPdf(message) {
  const stored = await chrome.storage.session.get(STAGED_PDF_KEY);
  const staged = stored && stored[STAGED_PDF_KEY];
  if (!staged) return { ok: true, pdf: null };
  if (!staged.expiresAt || staged.expiresAt < Date.now()) {
    await chrome.storage.session.remove(STAGED_PDF_KEY);
    return { ok: true, pdf: null };
  }
  const want = phoneLast10(message.phone);
  if (!want || phoneLast10(staged.phone) !== want) return { ok: true, pdf: null };
  await chrome.storage.session.remove(STAGED_PDF_KEY);
  return { ok: true, pdf: staged };
}

/* Work-order batch: the CRM hands over one JPEG per vendor/labour; each chat is
 * opened in turn in the same WhatsApp tab and content/batch-sender.js sends it. */
const WA_BATCH_KEY = 'waBatch';
const WA_BATCH_TTL_MS = 30 * 60 * 1000;
const WA_BATCH_MAX_ITEMS = 20;
const WA_BATCH_MAX_BYTES = 8 * 1024 * 1024;
const WA_BATCH_GAP_MS = 3000;
const WA_BATCH_GAP_JITTER_MS = 2000;

async function getBatch() {
  const stored = await chrome.storage.session.get(WA_BATCH_KEY);
  const batch = stored && stored[WA_BATCH_KEY];
  if (!batch) return null;
  if (!batch.expiresAt || batch.expiresAt < Date.now()) {
    await chrome.storage.session.remove(WA_BATCH_KEY);
    return null;
  }
  return batch;
}

async function saveBatch(batch) {
  await chrome.storage.session.set({ [WA_BATCH_KEY]: batch });
}

function batchSummary(batch) {
  return {
    total: batch.items.length,
    sent: batch.results.filter((r) => r.ok).length,
    results: batch.results,
    skipped: batch.skipped || [],
    status: batch.status,
  };
}

/** Ends the batch: drops the image data and shows a Chrome notification. */
async function closeBatch(batch, status) {
  batch.status = status;
  batch.items = batch.items.map(({ base64, ...rest }) => rest);
  await saveBatch(batch);
  const summary = batchSummary(batch);
  const failed = summary.results.filter((r) => !r.ok).map((r) => r.name);
  try {
    chrome.notifications.create(`wa-batch-${batch.id}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: status === 'cancelled' ? 'Work Order sending stopped' : 'Work Orders sent on WhatsApp',
      message: `${summary.sent}/${summary.total} bheje gaye`
        + (failed.length ? ` | Fail: ${failed.join(', ')}` : '')
        + (summary.skipped.length ? ` | Skip: ${summary.skipped.join(', ')}` : ''),
      priority: 1,
    });
  } catch { /* notification is optional */ }
  return summary;
}

async function openBatchItem(batch) {
  const item = batch.items[batch.index];
  const url = waSendUrl(item.phone, '');
  if (batch.tabId != null) {
    try {
      const tab = await chrome.tabs.update(batch.tabId, { url, active: true });
      await focusTab(tab);
      return;
    } catch { /* tab was closed: fall back to any WhatsApp tab */ }
  }
  const opened = await openWhatsAppChat(item.phone, '');
  batch.tabId = opened.tabId != null ? opened.tabId : null;
  await saveBatch(batch);
}

async function stageBatch(message) {
  const raw = Array.isArray(message.items) ? message.items : [];
  if (!raw.length) return { ok: false, error: 'No work orders' };
  if (raw.length > WA_BATCH_MAX_ITEMS) return { ok: false, error: `Max ${WA_BATCH_MAX_ITEMS} work orders at a time` };
  let totalBytes = 0;
  const items = [];
  for (const it of raw) {
    const last10 = phoneLast10(it && it.phone);
    const base64 = String((it && it.base64) || '');
    if (!last10 || !base64) return { ok: false, error: `Invalid number/file: ${(it && it.name) || ''}` };
    totalBytes += Math.floor((base64.length * 3) / 4);
    items.push({
      phone: `91${last10}`,
      name: String(it.name || '').slice(0, 120),
      filename: String(it.filename || 'work-order.jpg').slice(0, 180),
      mimeType: /^image\/(jpeg|png)$/.test(it.mimeType) ? it.mimeType : 'image/jpeg',
      base64,
      caption: String(it.caption || '').slice(0, 500),
    });
  }
  if (totalBytes > WA_BATCH_MAX_BYTES) return { ok: false, error: 'Images too large' };

  const batch = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    items,
    skipped: (Array.isArray(message.skipped) ? message.skipped : []).map((n) => String(n).slice(0, 120)).slice(0, 50),
    index: 0,
    claimed: -1,
    tabId: null,
    status: 'running',
    results: [],
    startedAt: Date.now(),
    expiresAt: Date.now() + WA_BATCH_TTL_MS,
  };
  await saveBatch(batch);
  await openBatchItem(batch);
  return { ok: true, total: items.length };
}

/** Called by content/batch-sender.js on every WhatsApp page load. */
async function batchCurrent(message, sender) {
  const batch = await getBatch();
  const tabId = sender && sender.tab ? sender.tab.id : null;
  if (!batch || batch.status !== 'running' || tabId == null) return { ok: true, item: null };
  if (batch.tabId == null) batch.tabId = tabId;
  if (batch.tabId !== tabId) return { ok: true, item: null };

  if (batch.claimed === batch.index) {
    // Page reloaded in the middle of an item: never risk a double send.
    const item = batch.items[batch.index];
    batch.results.push({ name: item.name, phone: item.phone, ok: false, error: 'page reloaded' });
    batch.index += 1;
    if (batch.index >= batch.items.length) {
      await closeBatch(batch, 'finished');
      return { ok: true, item: null };
    }
    await saveBatch(batch);
    await openBatchItem(batch);
    return { ok: true, item: null };
  }

  batch.claimed = batch.index;
  await saveBatch(batch);
  const item = batch.items[batch.index];
  return {
    ok: true,
    item: { ...item, batchId: batch.id, index: batch.index, total: batch.items.length },
  };
}

async function batchItemDone(message) {
  const batch = await getBatch();
  if (!batch || batch.status !== 'running' || batch.id !== message.batchId || batch.index !== message.index) {
    return { ok: true, stale: true };
  }
  const item = batch.items[batch.index];
  batch.results.push({
    name: item.name,
    phone: item.phone,
    ok: !!message.ok,
    error: message.ok ? '' : String(message.error || 'failed').slice(0, 200),
  });
  batch.index += 1;
  if (batch.index >= batch.items.length) {
    const summary = await closeBatch(batch, 'finished');
    return { ok: true, finished: true, summary };
  }
  await saveBatch(batch);
  const next = batch.items[batch.index];
  setTimeout(async () => {
    const fresh = await getBatch();
    if (!fresh || fresh.id !== batch.id || fresh.status !== 'running' || fresh.index !== batch.index) return;
    await openBatchItem(fresh);
  }, WA_BATCH_GAP_MS + Math.floor(Math.random() * WA_BATCH_GAP_JITTER_MS));
  return { ok: true, finished: false, next: { name: next.name, index: batch.index, total: batch.items.length } };
}

async function cancelBatch() {
  const batch = await getBatch();
  if (!batch || batch.status !== 'running') return { ok: true, summary: batch ? batchSummary(batch) : null };
  const summary = await closeBatch(batch, 'cancelled');
  return { ok: true, summary };
}

const handlers = {
  capture: (m) => handleCapture(m.msg || {}, !!m.manual),
  stageBatch: (m) => stageBatch(m),
  batchCurrent: (m, sender) => batchCurrent(m, sender),
  batchItemDone: (m) => batchItemDone(m),
  cancelBatch: () => cancelBatch(),
  stagePdf: (m) => stagePdf(m),
  takeStagedPdf: (m) => takeStagedPdf(m),
  stageText: (m) => stageText(m),
  stageEstimate: (m) => stageEstimate(m),
  peekStagedText: (m) => peekStagedText(m),
  clearStagedText: () => clearStagedText(),
  takeStagedText: (m) => peekStagedText(m),
  openChat: (m, sender) => openChat(m, sender),
  routeWaSend: (m, sender) => routeWaSend(m, sender),
  getStatus,
  async setPaused(m) {
    await LC.saveSettings({ paused: !!m.paused });
    if (!m.paused) flush();
    updateBadge();
    return { ok: true };
  },
  async retryFailed() { await moveState('failed', 'pending'); return { ok: true }; },
  async sendHeld() { await moveState('held', 'pending'); return { ok: true }; },
  async captureActiveChat() {
    const tab = await findWhatsAppTab();
    if (!tab) return { ok: false, error: 'WhatsApp Web open nahi hai' };
    try {
      const resp = await chrome.tabs.sendMessage(tab.id, { type: 'captureActiveChat' });
      if (resp && resp.ok) {
        await chrome.tabs.update(tab.id, { active: true });
        if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
      }
      return resp;
    } catch {
      return { ok: false, error: 'WhatsApp Web tab reload karein' };
    }
  },
  async testConnection() {
    const settings = await LC.getSettings();
    const resp = await LC.api.ping(settings);
    await withLock(async () => {
      const state = await loadState();
      state.meta.tokenInvalid = resp.kind === 'unauthorized';
      state.meta.lastError = resp.kind === 'ok' ? '' : resp.error;
      await saveState(state);
    });
    if (resp.kind === 'ok') flush();
    updateBadge();
    return resp.kind === 'ok'
      ? { ok: true, user: resp.data && resp.data.user }
      : { ok: false, error: resp.error };
  },
  async tokenChanged() {
    await withLock(async () => {
      const state = await loadState();
      state.meta.tokenInvalid = false;
      state.meta.lastError = '';
      await saveState(state);
    });
    flush();
    updateBadge();
    return { ok: true };
  },
  async getDiagnostics() {
    const [state, tab] = await Promise.all([loadState(), findWhatsAppTab()]);
    const settings = await LC.getSettings();
    let health = state.meta.health || null;
    let page = null;
    if (tab) {
      try {
        const live = await chrome.tabs.sendMessage(tab.id, { type: 'healthCheck' });
        if (live) health = { ...live, at: new Date().toISOString() };
        page = await chrome.tabs.sendMessage(tab.id, { type: 'domProbe' });
      } catch { /* content script not ready */ }
    }
    return {
      ok: true,
      version: chrome.runtime.getManifest().version,
      mode: settings.mode,
      sources: settings.sources,
      enabled: settings.enabled && !settings.paused,
      today: state.stats,
      page,
      health,
      queue: queueCounts(state.queue),
      seenCount: Object.keys(state.seen).length,
      lastSyncAt: state.meta.lastSyncAt || null,
      lastError: state.meta.lastError || '',
    };
  },
  async clearLocalData() {
    await withLock(async () => {
      const state = await loadState();
      await saveState({ queue: [], seen: {}, stats: LC.emptyStats(), meta: { ...state.meta, lastError: '' } });
      await chrome.storage.local.remove('phoneMemory');
    });
    updateBadge();
    return { ok: true };
  },
  async health(m) {
    await withLock(async () => {
      const state = await loadState();
      state.meta.health = { ...(m.health || {}), at: new Date().toISOString() };
      await saveState(state);
    });
    updateBadge();
    return { ok: true };
  },
  async readerError(m) {
    await withLock(async () => {
      const state = await loadState();
      state.meta.lastError = `Reader: ${String(m.error || '').slice(0, 200)}`;
      await saveState(state);
    });
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const fn = message && handlers[message.type];
  if (!fn) return false;
  Promise.resolve(fn(message, sender))
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) }));
  return true;
});

function ensureAlarms() {
  chrome.alarms.create(ALARM_FLUSH, { periodInMinutes: 0.5 });
  chrome.alarms.create(ALARM_PRUNE, { periodInMinutes: 360 });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_FLUSH) flush();
  if (alarm.name === ALARM_PRUNE) {
    withLock(async () => {
      const state = await loadState();
      state.seen = LC.dedupe.prune(state.seen);
      await saveState(state);
    });
  }
});

chrome.runtime.onInstalled.addListener(async (details) => {
  ensureAlarms();
  updateBadge();
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarms();
  flush();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) updateBadge();
});
