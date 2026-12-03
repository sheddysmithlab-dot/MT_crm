/**
 * Cross-PC live sync via WebSocket invalidate pings.
 * REST still carries data; WS only says "this resource/id changed".
 */
import { getAccessToken, getApiBaseUrl, isApiModeEnabled } from '@/api/client';
import { getEntity } from '@/api/resources';
import { broadcastDataChange } from '@/utils/dataSync';

let socket = null;
let reconnectTimer = null;
let stopped = true;
let lastEventAt = 0;
let myUserId = null;
const seen = new Map(); // `${resource}:${id}:${updated_at}` → ts
const pendingTables = new Set();

const SEEN_TTL_MS = 60_000;
const RECONNECT_MS = 2500;

function resolveWsUrl(token) {
  const explicit = (import.meta.env.VITE_WS_URL || '').replace(/\/$/, '');
  let base = explicit;
  if (!base) {
    // Fallback: same host as API, http→ws
    const api = getApiBaseUrl().replace(/\/$/, '');
    base = api.replace(/^http/, 'ws');
  }
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}token=${encodeURIComponent(token)}`;
}

function rememberSeen(key) {
  const now = Date.now();
  seen.set(key, now);
  if (seen.size > 500) {
    for (const [k, t] of seen) {
      if (now - t > SEEN_TTL_MS) seen.delete(k);
    }
  }
}

async function applyChange(msg) {
  if (!msg || msg.type !== 'resource.changed') return;
  const resource = msg.resource;
  const id = msg.id;
  if (!resource) return;

  // Echo skip — writer already has local/RAM state
  if (msg.actor_user_id && myUserId && String(msg.actor_user_id) === String(myUserId)) {
    return;
  }

  const key = `${resource}:${id || ''}:${msg.updated_at || ''}`;
  if (seen.has(key)) return;
  rememberSeen(key);
  lastEventAt = Date.now();

  try {
    const { invalidateCache, markStoreMutated, resolveResource } = await import('@/utils/apiDbBridge');
    const { getDB, dbOperations } = await import('@/lib/db');
    const store = resolveResource(resource) || resource;
    invalidateCache(store);
    markStoreMutated(store);

    if (id && msg.operation !== 'deleted') {
      try {
        const row = await getEntity(store, id);
        if (row?.id) {
          await dbOperations.put(store, row);
          broadcastDataChange(store, 'updated', { id: row.id, live: true });
          return;
        }
      } catch {
        /* fall through to table refresh */
      }
    }

    if (msg.operation === 'deleted' && id) {
      try {
        const database = await getDB();
        await database.table(store).delete(id);
      } catch {
        /* ignore */
      }
      broadcastDataChange(store, 'deleted', { id, live: true });
      return;
    }

    pendingTables.add(store);
    const { refreshStoreInBackground } = await import('@/utils/apiDbBridge');
    await refreshStoreInBackground(store, { getDB, broadcast: true });
    pendingTables.delete(store);
  } catch (err) {
    console.warn('[liveSync] apply failed', err?.message || err);
  }
}

function scheduleReconnect() {
  if (stopped) return;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startLiveSync({ userId: myUserId }).catch(() => {});
  }, RECONNECT_MS);
}

export async function startLiveSync({ userId } = {}) {
  if (!isApiModeEnabled()) return;
  const token = getAccessToken();
  if (!token) return;

  stopped = false;
  myUserId = userId || myUserId;

  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    const url = resolveWsUrl(token);
    socket = new WebSocket(url);
  } catch (err) {
    console.warn('[liveSync] connect failed', err?.message || err);
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    lastEventAt = Date.now();
    console.log('[liveSync] connected');
  };

  socket.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg?.type === 'pong' || msg?.type === 'connected') {
        lastEventAt = Date.now();
        return;
      }
      applyChange(msg);
    } catch {
      /* ignore */
    }
  };

  socket.onclose = () => {
    socket = null;
    if (!stopped) scheduleReconnect();
  };

  socket.onerror = () => {
    try {
      socket?.close();
    } catch {
      /* ignore */
    }
  };
}

export function stopLiveSync() {
  stopped = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  try {
    socket?.close();
  } catch {
    /* ignore */
  }
  socket = null;
}

export function getLiveSyncStatus() {
  return {
    connected: !!(socket && socket.readyState === WebSocket.OPEN),
    lastEventAt,
    pending: [...pendingTables],
  };
}

let listenersStarted = false;

/** Keepalive + visibility reconnect */
export function startLiveSyncListeners() {
  if (typeof window === 'undefined' || listenersStarted) return;
  listenersStarted = true;
  const ping = () => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify({ type: 'ping' }));
      } catch {
        /* ignore */
      }
    }
  };
  setInterval(ping, 25000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !stopped) {
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        startLiveSync({ userId: myUserId }).catch(() => {});
      }
    }
  });
}
