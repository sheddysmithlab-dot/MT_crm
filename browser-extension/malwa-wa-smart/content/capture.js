/* Malwa WA Smart — WhatsApp Web 2026 capture.
 * Reads live DOM (cell-frame-*, conversation-info-header-chat-title, msg-container, tail-in/out).
 * CRM community groups only — activity-driven, last 3 msgs, soft poll. */
(function () {
  const LC = (window.MalwaLC = window.MalwaLC || {});
  const POLL_MS = 6000;
  const LOOKBACK_MS = 2 * 60 * 60 * 1000;
  const MAX_PER_TICK = 3;
  const processed = new Set();
  /** Sidebar preview fingerprint per CRM group — warm-up then only on change. */
  const lastPreview = new Map();

  let settings = null;
  let stats = { scans: 0, sent: 0, skipped: 0, lastTitle: '', lastModule: '', lastError: '' };

  function clean(s) {
    return String(s || '')
      .replace(/[\u200b-\u200d\ufeff\u2060]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function alive() {
    try { return !!(chrome.runtime && chrome.runtime.id); } catch { return false; }
  }

  function hud(state) {
    let el = document.getElementById('malwa-wa-hud');
    if (!el) {
      el = document.createElement('div');
      el.id = 'malwa-wa-hud';
      el.innerHTML = `
        <div class="panel" role="status">
          <div class="h"><span class="dot"></span><span class="title">Malwa WA Smart</span></div>
          <div class="s"></div>
          <div class="m"></div>
          <div class="close-hint">Tap icon again to hide</div>
        </div>
        <button type="button" class="fab" title="Malwa WA Smart" aria-label="Malwa WA Smart status">
          <span class="fab-mark">WA</span>
          <span class="fab-dot"></span>
        </button>`;
      const fab = el.querySelector('.fab');
      fab.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.toggle('open');
      });
      document.addEventListener('click', (e) => {
        if (!el.classList.contains('open')) return;
        if (el.contains(e.target)) return;
        el.classList.remove('open');
      }, true);
      (document.body || document.documentElement).appendChild(el);
    }
    const ok = state.ok !== false;
    const connected = !!(settings && settings.token && settings.enabled && !settings.paused);
    const mode = !ok ? 'bad' : connected ? '' : 'off';
    const label = !ok ? 'FIX' : connected ? 'ON' : 'WAIT';
    const title = el.querySelector('.title');
    const line = el.querySelector('.s');
    const mod = el.querySelector('.m');
    const dots = el.querySelectorAll('.dot, .fab-dot');
    if (title) title.textContent = `Malwa WA Smart ${label}`;
    if (line) line.textContent = state.line || '';
    if (mod) {
      mod.textContent = state.module || '';
      mod.style.display = state.module ? '' : 'none';
    }
    dots.forEach((d) => {
      d.classList.remove('off', 'bad');
      if (mode) d.classList.add(mode);
    });
    el.title = `Malwa WA Smart ${label}${state.line ? ` — ${state.line}` : ''}`;
  }

  function route(title) {
    return (LC.community && LC.community.resolveGroup(title)) || null;
  }

  /** Real group/contact name — NOT the "You" subtitle span[title]. */
  function openChatTitle() {
    const el = document.querySelector('[data-testid="conversation-info-header-chat-title"]')
      || document.querySelector('[data-testid="conversation-info-header-chat-title-name"]');
    if (el) return clean(el.getAttribute('title') || el.textContent);
    const header = document.querySelector('#main header, [data-testid="conversation-header"]');
    if (!header) return '';
    const spans = Array.from(header.querySelectorAll('span[dir="auto"], span[title]'));
    for (const s of spans) {
      const t = clean(s.getAttribute('title') || s.textContent);
      if (t && t !== 'You' && !/^ic-/.test(t) && t.length < 80) return t;
    }
    return '';
  }

  function cellTitle(cell) {
    const named = cell.querySelector('[data-testid="cell-frame-title"]');
    let t = clean(named && named.textContent);
    t = t.replace(/\s*(ic|wds-ic)-[\w-]+/gi, '').trim();
    if (route(t)) return t;
    const span = cell.querySelector('span[title]');
    const st = clean(span && span.getAttribute('title'));
    if (route(st) && st.toLowerCase() !== 'crm') return st;
    return t || st;
  }

  function cellPreview(cell) {
    const sec = cell.querySelector('[data-testid="cell-frame-secondary"]');
    let p = clean(sec && sec.textContent);
    p = p.replace(/^(wds-)?ic-[\w-]+\s*/gi, '').replace(/\s*(ic|wds-ic)-[\w-]+/gi, ' ').trim();
    return p.slice(0, 500);
  }

  function parsePre(pre) {
    const m = /\[(\d{1,2}):(\d{2})(?:\s*([ap]\.?m\.?))?,\s*(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})\]\s*(.*?):\s*$/i.exec(String(pre || ''));
    if (!m) return { timestamp: null, author: '' };
    let hour = parseInt(m[1], 10);
    const minute = parseInt(m[2], 10);
    const ampm = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    let a = parseInt(m[4], 10);
    let b = parseInt(m[5], 10);
    let c = parseInt(m[6], 10);
    let year;
    let month;
    let day;
    if (a > 31) { year = a; month = b; day = c; }
    else {
      year = c < 100 ? 2000 + c : c;
      if (b > 12) { month = a; day = b; } else { day = a; month = b; }
    }
    const d = new Date(year, month - 1, day, hour, minute, 0, 0);
    return { timestamp: Number.isNaN(d.getTime()) ? null : d.toISOString(), author: (m[7] || '').trim() };
  }

  function isOutgoing(box) {
    if (box.querySelector('[data-testid="tail-out"], [data-icon="tail-out"]')) return true;
    if (box.querySelector('[aria-label="You:"], [aria-label^="You:"]')) return true;
    return false;
  }

  function mediaKind(box) {
    if (box.querySelector('[data-testid="image-thumb"], img[src^="blob:"]')) return 'image';
    if (box.querySelector('audio, [data-icon="ptt-play"], [data-icon="audio-play"]')) return 'voice';
    if (box.querySelector('video, [data-icon="media-play"]')) return 'video';
    if (box.querySelector('[data-icon*="document"], [data-testid*="document"]')) return 'document';
    return 'text';
  }

  function messageText(box) {
    const parts = box.querySelectorAll('span.selectable-text, span[data-testid="selectable-text"]');
    if (parts.length) {
      return Array.from(parts).map((p) => p.innerText || p.textContent || '').join('\n').trim();
    }
    const copy = box.querySelector('.copyable-text');
    return copy ? clean(copy.innerText) : '';
  }

  function msgId(box) {
    const row = box.closest('[data-id]') || box;
    const id = row.getAttribute('data-id');
    if (id) return id;
    const conv = box.closest('[data-testid^="conv-msg-"]');
    const t = conv && conv.getAttribute('data-testid');
    return t ? t.replace(/^conv-msg-/, '') : '';
  }

  async function mediaPayload(box) {
    const img = box.querySelector('img[src^="blob:"]');
    if (!img || !img.src) return null;
    try {
      const res = await fetch(img.src);
      const blob = await res.blob();
      if (blob.size > 4_500_000) return null;
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return { mediaBase64: btoa(binary), mediaMime: blob.type || 'image/jpeg', mediaFilename: 'wa-image.jpg' };
    } catch {
      return null;
    }
  }

  function remember(key) {
    processed.add(key);
    if (processed.size > 5000) {
      const drop = processed.size - 4000;
      let i = 0;
      for (const k of processed) {
        if (i++ >= drop) break;
        processed.delete(k);
      }
    }
  }

  async function push(msg) {
    if (!alive()) {
      stats.lastError = 'F5 needed';
      hud({ ok: false, line: 'Extension reload ho gayi — WhatsApp pe F5 dabao' });
      return { ok: false };
    }
    // HARD LOCK — never forward personal chats / non-CRM groups.
    const gate = LC.community && LC.community.assertCrmCommunityCapture
      ? LC.community.assertCrmCommunityCapture(msg)
      : { ok: !!route(msg && msg.chatName), route: route(msg && msg.chatName) };
    if (!gate.ok || !gate.route) {
      stats.skipped += 1;
      return { ok: true, outcome: 'ignored', reason: 'not_crm_community_group' };
    }
    msg.chatType = 'group';
    msg.communityBridge = true;
    msg.source = 'community';
    msg.targetModule = gate.route.module;
    msg.suggestedPage = gate.route.page;
    const resp = await LC.sendToWorker({ type: 'capture', msg, manual: false });
    if (resp && (resp.outcome === 'captured' || resp.outcome === 'review' || resp.outcome === 'duplicate')) {
      stats.sent += 1;
    } else if (resp && resp.outcome === 'ignored') {
      stats.skipped += 1;
    } else if (resp && resp.error) {
      stats.lastError = resp.error;
    }
    return resp;
  }

  function cellHasUnread(cell) {
    return !!(
      cell.querySelector(
        '[data-testid="icon-unread-count"], [data-testid="icon-unread-mentions"], [data-testid="unread-count"]'
      )
      || cell.querySelector('[aria-label*="unread" i]')
    );
  }

  async function scanOpenCommunity() {
    const title = openChatTitle();
    stats.lastTitle = title;
    const r = route(title);
    stats.lastModule = r ? r.module : '';
    if (!r) return 0;
    // Only last N visible messages — never walk the full open chat.
    const all = Array.from(document.querySelectorAll('[data-testid="msg-container"]'));
    const boxes = all.slice(-MAX_PER_TICK);
    const since = Date.now() - LOOKBACK_MS;
    let n = 0;
    for (const box of boxes) {
      const id = msgId(box) || `x_${n}`;
      const key = `g_${title}_${id}`;
      if (processed.has(key)) continue;
      // Community groups: office forwards PDFs/photos into Jobs/Accounts from this
      // WhatsApp login. API only accepts direction=in, so we still send as incoming.
      const preEl = box.querySelector('[data-pre-plain-text]');
      const pre = parsePre(preEl && preEl.getAttribute('data-pre-plain-text'));
      const text = messageText(box);
      const kind = mediaKind(box);
      if (!text && kind === 'text') {
        remember(key);
        continue;
      }
      // WhatsApp often shows "Loading…" before caption/OCR text appears — wait next tick.
      if (/^loading[.…]*$/i.test(text || '')) {
        continue;
      }
      const ts = pre.timestamp ? new Date(pre.timestamp).getTime() : Date.now();
      if (!Number.isNaN(ts) && ts < since) {
        remember(key);
        continue;
      }
      let media = null;
      if (kind !== 'text' && settings && settings.captureMedia !== false) {
        media = await mediaPayload(box);
        // Image/voice without bytes yet — retry next poll instead of locking empty media.
        if (!media && (kind === 'image' || kind === 'voice' || kind === 'audio')) {
          continue;
        }
      }
      remember(key);
      n += 1;
      push({
        key,
        msgId: id,
        chatId: title,
        chatType: 'group',
        chatName: title,
        targetModule: r.module,
        suggestedPage: r.page,
        communityBridge: true,
        direction: 'in',
        senderName: pre.author || title,
        senderPhone: '',
        isSavedContact: false,
        text: text || `[${kind}]`,
        timestamp: pre.timestamp || new Date().toISOString(),
        hasMedia: kind !== 'text',
        mediaType: kind,
        mediaBase64: media ? media.mediaBase64 : '',
        mediaMime: media ? media.mediaMime : '',
        mediaFilename: media ? media.mediaFilename : '',
        quality: 'full',
        source: 'community',
      });
    }
    return n;
  }

  /** CRM-mapped groups only; push preview only when sidebar activity (new preview / unread). */
  function scanCommunityList() {
    const cells = document.querySelectorAll('[data-testid="cell-frame-container"]');
    let n = 0;
    cells.forEach((cell) => {
      const title = cellTitle(cell);
      const r = route(title);
      if (!r) return;
      const preview = cellPreview(cell);
      if (!preview) return;
      if (/^loading[.…]*$/i.test(preview) || /loading[.…]*$/i.test(preview)) return;

      const prev = lastPreview.get(title);
      lastPreview.set(title, preview);
      // First sight = warm-up only (no CRM push). Later ticks need real activity.
      if (prev === undefined) return;
      const unread = cellHasUnread(cell);
      if (prev === preview && !unread) return;

      const key = `p_${title}_${preview}`.slice(0, 280);
      if (processed.has(key)) return;
      remember(key);
      n += 1;
      let senderName = title;
      let text = preview.replace(/^:\s*/, '');
      const m = /^([^:]{1,80}):\s*([\s\S]+)$/.exec(text);
      if (m) {
        const who = m[1].trim();
        text = m[2].trim();
        if (who && !/^(you|crm)$/i.test(who)) senderName = who;
      }
      if (/^loading[.…]*$/i.test(text)) return;
      push({
        key,
        msgId: '',
        chatId: '',
        chatType: 'group',
        chatName: title,
        targetModule: r.module,
        suggestedPage: r.page,
        communityBridge: true,
        direction: 'in',
        senderName,
        senderPhone: '',
        isSavedContact: false,
        text,
        timestamp: new Date().toISOString(),
        hasMedia: false,
        mediaType: 'text',
        quality: 'preview',
        source: 'community',
      });
    });
    return n;
  }

  async function tick() {
    if (!alive()) {
      hud({ ok: false, line: 'Extension reload — is tab pe F5 / Ctrl+R' });
      return;
    }
    if (!settings || !settings.token || !settings.enabled || settings.paused) {
      hud({
        ok: true,
        line: !settings || !settings.token
          ? 'Connect code missing — CRM Settings → Connect Extension'
          : 'Paused',
      });
      return;
    }
    stats.scans += 1;
    const listed = scanCommunityList();
    const opened = await scanOpenCommunity();
    const title = stats.lastTitle || openChatTitle() || '(no chat)';
    const isCrm = !!stats.lastModule;
    const mod = isCrm
      ? ` → ${stats.lastModule}`
      : ' · LOCKED: sirf CRM community groups (Jobs / Accounts / …)';
    hud({
      ok: true,
      line: `${title}${mod}`,
      module: `CRM-only · synced ${stats.sent} · skip ${stats.skipped} · scan ${stats.scans}${stats.lastError ? ` · ${stats.lastError}` : ''}`,
    });
    void listed;
    void opened;
  }

  function reportHealth() {
    const side = document.querySelector('#side, #pane-side, [data-testid="chat-list"]');
    const cells = document.querySelectorAll('[data-testid="cell-frame-container"]').length;
    const main = document.querySelector('#main, [data-testid="conversation-panel-wrapper"]');
    const health = {
      ok: !!(side || cells || main),
      detail: side || cells
        ? `Chat list OK (${cells} chats)${main ? ' + open chat' : ''}`
        : (document.querySelector('canvas') ? 'Waiting for WhatsApp login' : 'WhatsApp loading'),
    };
    LC.sendToWorker({ type: 'health', health });
    return health;
  }

  chrome.runtime.onMessage.addListener((message, _s, sendResponse) => {
    if (message && message.type === 'healthCheck') {
      sendResponse(reportHealth());
      return false;
    }
    if (message && (message.type === 'captureActiveChat' || message.type === 'scanNow')) {
      tick().then(() => sendResponse({ ok: true, outcome: 'auto' }));
      return true;
    }
    if (message && message.type === 'domProbe') {
      sendResponse({
        chatOpen: !!document.querySelector('#main'),
        headerTitle: openChatTitle(),
        cells: document.querySelectorAll('[data-testid="cell-frame-container"]').length,
        msgContainers: document.querySelectorAll('[data-testid="msg-container"]').length,
        reader: stats,
      });
      return false;
    }
    return false;
  });

  async function init() {
    if (!LC.getSettings) return;
    try {
      settings = await LC.getSettings();
    } catch {
      hud({ ok: false, line: 'Extension reload — F5 dabao' });
      return;
    }
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings) {
        LC.getSettings().then((s) => { settings = s; });
      }
    });
    const obs = new MutationObserver(() => { /* poll handles it */ });
    obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
    setInterval(tick, POLL_MS);
    setInterval(reportHealth, 20000);
    tick();
    reportHealth();
  }

  init();
})();
