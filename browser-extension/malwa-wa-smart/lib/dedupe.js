/* Seen-message memory. Works on a plain object { key: firstSeenMs } that the
 * service worker persists in chrome.storage.local. */
(function (root) {
  const LC = (root.MalwaLC = root.MalwaLC || {});

  const MAX_ENTRIES = 5000;
  const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

  function fnv1a(str, seed = 0x811c9dc5) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  function hash(str) {
    const s = String(str || '');
    return fnv1a(s) + fnv1a(s, 0x01000193);
  }

  /** Stable key: WhatsApp message id when available, else phone/name + text + minute. */
  function makeKey(msg) {
    if (msg.msgId && msg.chatId) return `m_${msg.chatId}_${msg.msgId}`;
    const who = LC.phone.last10(msg.senderPhone) || String(msg.senderName || '').toLowerCase();
    const minute = msg.timestamp ? String(msg.timestamp).slice(0, 16) : '';
    return `h_${hash(`${who}|${String(msg.text || '').trim().toLowerCase()}|${minute}`)}`;
  }

  /** Content key used to catch the same text arriving from a preview and the open chat. */
  function contentKey(msg) {
    const who = LC.phone.last10(msg.senderPhone) || String(msg.senderName || '').toLowerCase();
    return `c_${hash(`${who}|${String(msg.text || '').trim().toLowerCase()}`)}`;
  }

  function isSeen(seen, key) {
    return Object.prototype.hasOwnProperty.call(seen, key);
  }

  function markSeen(seen, key, now = Date.now()) {
    seen[key] = now;
    return seen;
  }

  function prune(seen, now = Date.now()) {
    const entries = Object.entries(seen).filter(([, t]) => now - t < MAX_AGE_MS);
    entries.sort((a, b) => b[1] - a[1]);
    return Object.fromEntries(entries.slice(0, MAX_ENTRIES));
  }

  LC.dedupe = { makeKey, contentKey, isSeen, markSeen, prune, hash };
})(typeof globalThis !== 'undefined' ? globalThis : self);
