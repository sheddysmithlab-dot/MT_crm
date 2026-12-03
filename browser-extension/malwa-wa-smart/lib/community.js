/* CRM community groups only — exact allowlist. Never match random chats/DMs. */
(function (root) {
  const LC = (root.MalwaLC = root.MalwaLC || {});

  /** Exact WhatsApp group titles allowed inside the Malwa "CRM" community. */
  const GROUP_MODULE_MAP = {
    jobs: { module: 'jobs', page: 'estimate', label: 'Jobs' },
    accounts: { module: 'accounts', page: 'purchase', label: 'Accounts' },
    customer: { module: 'customer', page: 'leads', label: 'Customer' },
    vendors: { module: 'vendors', page: 'details', label: 'Vendors' },
    supplier: { module: 'supplier', page: 'details', label: 'Supplier' },
    employee: { module: 'labour', page: 'details', label: 'Employee' },
    announcements: { module: 'other', page: 'inbox', label: 'Announcements' },
    inventory: { module: 'inventory', page: 'stock', label: 'Inventory' },
    'o&m': { module: 'om', page: 'overall', label: 'O&M' },
    om: { module: 'om', page: 'overall', label: 'O&M' },
  };

  function normName(name) {
    return String(name || '')
      .replace(/[\u200b-\u200d\ufeff\u2060]/g, '')
      .replace(/ic-[\w-]+/gi, ' ')
      .replace(/wds-ic-[\w-]+/gi, ' ')
      .replace(/[|·•\-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /**
   * Exact allowlist only (plus optional "Jobs CRM" / "Jobs (CRM)" form).
   * No fuzzy / prefix match — that was forwarding unrelated chats.
   */
  function resolveGroup(chatTitle) {
    const key = normName(chatTitle);
    if (!key || key === 'you' || key === 'crm' || key === 'whatsapp') return null;

    if (GROUP_MODULE_MAP[key]) {
      return { ...GROUP_MODULE_MAP[key], groupKey: key };
    }

    for (const [gKey, meta] of Object.entries(GROUP_MODULE_MAP)) {
      const label = normName(meta.label);
      if (key === label || key === gKey) {
        return { ...meta, groupKey: gKey };
      }
      // Community UI sometimes appends community name: "Jobs CRM" / "Jobs (CRM)"
      if (
        key === `${label} crm` ||
        key === `${gKey} crm` ||
        key === `${label} (crm)` ||
        key === `${gKey} (crm)`
      ) {
        return { ...meta, groupKey: gKey };
      }
    }
    return null;
  }

  /** Hard gate used by content script + service worker before any CRM forward. */
  function assertCrmCommunityCapture(msg) {
    const title = (msg && (msg.chatName || msg.chatId || msg.senderName)) || '';
    const route = resolveGroup(title);
    if (!route) {
      return { ok: false, reason: 'not_crm_community_group', route: null };
    }
    return { ok: true, reason: '', route };
  }

  LC.community = {
    CRM_COMMUNITY_NAME: 'CRM',
    GROUP_MODULE_MAP,
    ALLOWED_GROUP_KEYS: Object.keys(GROUP_MODULE_MAP),
    normName,
    resolveGroup,
    isCrmCommunityGroup: (t) => !!resolveGroup(t),
    assertCrmCommunityCapture,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
