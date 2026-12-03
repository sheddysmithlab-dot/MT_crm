/**
 * Bell notification feed — New Leads + personal Approvals Inbox.
 */
import { dbOperations, ensureStore } from '@/lib/db';
import { apiRequest, isApiModeEnabled, getAccessToken } from '@/api/client';
import { isOnline } from '@/utils/networkStatus';
import {
  APPROVAL_STORE,
  isAddressedToMe,
  isUnreadForMe,
} from '@/utils/approvalsModuleHelpers';
import { isMasterAdminUser } from '@/utils/roleDefinitions';

const SEEN_KEY = 'crm_bell_seen_v1';
const LEAD_WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

function readSeen() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      leads: Array.isArray(parsed.leads) ? parsed.leads.map(String) : [],
      approvals: Array.isArray(parsed.approvals) ? parsed.approvals.map(String) : [],
    };
  } catch {
    return { leads: [], approvals: [] };
  }
}

function writeSeen(next) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function markNotificationSeen(kind, id) {
  if (!id) return;
  const seen = readSeen();
  const key = kind === 'lead' ? 'leads' : 'approvals';
  const sid = String(id);
  if (!seen[key].includes(sid)) {
    seen[key] = [...seen[key], sid].slice(-300);
    writeSeen(seen);
  }
}

export function markAllNotificationsSeen(items = []) {
  const seen = readSeen();
  for (const item of items) {
    const key = item.kind === 'lead' ? 'leads' : 'approvals';
    const sid = String(item.id);
    if (!seen[key].includes(sid)) seen[key].push(sid);
  }
  seen.leads = seen.leads.slice(-300);
  seen.approvals = seen.approvals.slice(-300);
  writeSeen(seen);
}

function formatWhen(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

/**
 * @param {{ user: object, profile: object }} auth
 * @returns {Promise<{ items: Array, unreadCount: number }>}
 */
export async function loadNotificationFeed(auth = {}) {
  const { user, profile } = auth;
  const userId = user?.id || profile?.user_id || '';
  const branchId = profile?.branch_id || user?.branch_id || '';
  const masterAdmin = isMasterAdminUser(user, profile);
  const seen = readSeen();
  const now = Date.now();
  const items = [];

  // Prefer server feed when online (MySQL polish path)
  if (isApiModeEnabled() && isOnline() && getAccessToken()) {
    try {
      const data = await apiRequest('/notifications/feed');
      const remote = Array.isArray(data?.items) ? data.items : [];
      for (const row of remote) {
        const kind = row.kind === 'lead' ? 'lead' : 'inbox';
        const id = String(row.id);
        const unread =
          kind === 'lead'
            ? !seen.leads.includes(id)
            : !seen.approvals.includes(id);
        items.push({
          id,
          kind,
          unread,
          title: row.title || (kind === 'lead' ? 'New Lead' : 'Approval request'),
          subtitle: row.subtitle || '',
          when: formatWhen(row.created_at),
          href: row.href || (kind === 'lead' ? '/customer?tab=leads' : '/approvals?tab=inbox'),
          created_at: row.created_at,
        });
      }
      // Server feed may only have inbox (Hostinger bridge). Always add local new leads.
      if (data?.partial || !remote.some((r) => r.kind === 'lead')) {
        try {
          const customers = (await dbOperations.getAll('customers')) || [];
          const seenIds = new Set(items.filter((i) => i.kind === 'lead').map((i) => i.id));
          const leads = customers
            .filter((c) => String(c?.type || '').toLowerCase() === 'lead')
            .filter((c) => {
              const t = new Date(c.created_at || c.updated_at || 0).getTime();
              return Number.isFinite(t) && now - t <= LEAD_WINDOW_MS;
            })
            .slice(0, 25);
          for (const lead of leads) {
            const id = String(lead.id);
            if (seenIds.has(id)) continue;
            items.push({
              id,
              kind: 'lead',
              unread: !seen.leads.includes(id),
              title: lead.name || lead.party_name || 'New Lead',
              subtitle: [lead.phone, lead.city || lead.source].filter(Boolean).join(' · '),
              when: formatWhen(lead.created_at || lead.updated_at),
              href: '/customer?tab=leads',
              created_at: lead.created_at || lead.updated_at,
            });
          }
        } catch {
          /* local leads optional */
        }
      }
      items.sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      return { items, unreadCount: items.filter((i) => i.unread).length };
    } catch (err) {
      console.warn('[notifications] API feed failed, using local', err);
    }
  }

  // ── New Leads (local / offline) ────────────────────────────
  try {
    const customers = (await dbOperations.getAll('customers')) || [];
    const leads = customers
      .filter((c) => String(c?.type || '').toLowerCase() === 'lead')
      .filter((c) => {
        const t = new Date(c.created_at || c.updated_at || 0).getTime();
        return Number.isFinite(t) && now - t <= LEAD_WINDOW_MS;
      })
      .sort(
        (a, b) =>
          new Date(b.created_at || b.updated_at || 0).getTime() -
          new Date(a.created_at || a.updated_at || 0).getTime()
      )
      .slice(0, 25);

    for (const lead of leads) {
      const id = String(lead.id);
      const unread = !seen.leads.includes(id);
      items.push({
        id,
        kind: 'lead',
        unread,
        title: lead.name || lead.party_name || 'New Lead',
        subtitle: [lead.phone, lead.city || lead.source, lead.vehicle || lead.vehicle_no]
          .filter(Boolean)
          .join(' · '),
        when: formatWhen(lead.created_at || lead.updated_at),
        href: '/customer?tab=leads',
        created_at: lead.created_at || lead.updated_at,
      });
    }
  } catch (err) {
    console.warn('[notifications] leads load failed', err);
  }

  // ── Approvals Inbox (personal) ─────────────────────────────
  try {
    await ensureStore(APPROVAL_STORE);
    const rows = (await dbOperations.getAll(APPROVAL_STORE)) || [];
    const inbox = rows
      .filter((r) => (r.status || 'pending') === 'pending')
      .filter((r) => isAddressedToMe(r, userId, branchId, { masterAdmin }))
      .sort(
        (a, b) =>
          new Date(b.created_at || b.updated_at || 0).getTime() -
          new Date(a.created_at || a.updated_at || 0).getTime()
      )
      .slice(0, 25);

    for (const r of inbox) {
      const id = String(r.id);
      const unread =
        isUnreadForMe(r, userId) && !seen.approvals.includes(id);
      items.push({
        id,
        kind: 'inbox',
        unread,
        title: r.subject || 'Approval request',
        subtitle: [
          r.requester_name,
          r.branch_name,
          r.vehicle_no,
          r.priority && r.priority !== 'normal' ? String(r.priority).toUpperCase() : null,
        ]
          .filter(Boolean)
          .join(' · '),
        when: formatWhen(r.created_at),
        href: '/approvals?tab=inbox',
        created_at: r.created_at,
      });
    }
  } catch (err) {
    console.warn('[notifications] approvals load failed', err);
  }

  items.sort(
    (a, b) =>
      new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  const unreadCount = items.filter((i) => i.unread).length;
  return { items, unreadCount };
}
