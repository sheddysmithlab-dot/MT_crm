/**
 * Build sidebar permission codes + pageAccess from Manage Permissions DB rows.
 * New model: resource (e.g. "customer") + action (page tab id e.g. "leadsTab")
 * Legacy: action VIEW/CREATE/EDIT/DELETE → full module access
 */
import { isApiModeEnabled } from '@/api/client';
import { isOnline } from '@/utils/networkStatus';
import { listEntities } from '@/api/resources';
import { getRoleConfig } from '@/utils/roleDefinitions';
import {
  MODULE_PAGE_TABS,
  LEGACY_CRUD_ACTIONS,
  BOOLEAN_MODULE_IDS,
  getModuleTabIds,
  isCapabilityModule,
} from '@/utils/modulePageTabs';

/** ManagePermissions module id → sidebar permission prefix */
export const RESOURCE_TO_PREFIX = {
  dashboard: 'DASHBOARD',
  jobs: 'JOBS',
  om: 'OM',
  customer: 'CUSTOMER',
  vendors: 'VENDOR',
  labour: 'LABOUR',
  supplier: 'SUPPLIER',
  inventory: 'INVENTORY',
  accounts: 'ACCOUNTS',
  summary: 'SUMMARY',
  settings: 'SETTINGS',
  dailyTasks: 'DAILY_TASKS',
  approvals: 'APPROVALS',
  dataLock: 'DATA_LOCK',
};

/** pageKey used by Sidebar / usePageAccess (capability modules omitted) */
export const RESOURCE_TO_PAGE_KEY = {
  dashboard: 'dashboard',
  jobs: 'jobs',
  om: 'om',
  customer: 'customer',
  vendors: 'vendors',
  labour: 'labour',
  supplier: 'supplier',
  inventory: 'inventory',
  accounts: 'accounts',
  summary: 'summary',
  settings: 'settings',
  dailyTasks: 'dailyTasks',
  approvals: 'approvals',
  dataLock: 'dataLock',
};

const FULL_SUBPAGES = {
  jobs: {
    inspectionStep: true,
    estimateStep: true,
    jobSheetStep: true,
    chalanStep: true,
    invoiceStep: true,
    whatsAppData: true,
  },
  om: {
    overall: true,
    waitingApproval: true,
    holdForMaterial: true,
    workInProgress: true,
    completed: true,
    parkingStatus: true,
    incentiveReport: true,
  },
  customer: {
    addCustomer: true,
    customerDetailsTab: true,
    customerLedgerTab: true,
    leadsTab: true,
    overallCreditLedgerTab: true,
    whatsAppData: true,
  },
  vendors: {
    vendorDetailsTab: true,
    vendorLedgerTab: true,
    whatsAppData: true,
  },
  labour: {
    labourDetailsTab: true,
    labourLedgerTab: true,
    whatsAppData: true,
  },
  supplier: {
    supplierDetailsTab: true,
    supplierLedgerTab: true,
    whatsAppData: true,
  },
  inventory: {
    stockTab: true,
    categoryManager: true,
    stockMovements: true,
  },
  accounts: {
    purchase: true,
    voucher: true,
    otherExpenses: true,
    invoice: true,
    challan: true,
    sellchallan: true,
    cashReceipt: true,
    gstledger: true,
    whatsAppData: true,
  },
  summary: {},
  approvals: {
    inbox: true,
    request: true,
    sent: true,
    history: true,
  },
  settings: {
    general: true,
    myProfile: true,
    companyMaster: true,
    rateListMemory: true,
    userManagement: true,
    branchManagement: true,
    security: true,
    etimeoffice: true,
    whatsappExtension: true,
    auditLogs: true,
    bugReports: true,
    about: true,
  },
  dataLock: {
    lockUnlock: true,
  },
};

let cache = { at: 0, roles: null, permissions: null };
const CACHE_MS = 30_000;

export function permissionCode(resource, action) {
  const prefix = RESOURCE_TO_PREFIX[resource] || String(resource || '').toUpperCase();
  const act = String(action || 'VIEW').toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  return `${prefix}_${act}`;
}

export function codesFromPermissionRows(rows) {
  const codes = [];
  const modulesWithAny = new Set();
  for (const row of rows || []) {
    if (row.granted === 0 || row.granted === false) continue;
    const resource = row.resource || row.module;
    const action = row.action;
    if (!resource || !action) continue;
    codes.push(permissionCode(resource, action));
    modulesWithAny.add(resource);
  }
  for (const resource of modulesWithAny) {
    codes.push(permissionCode(resource, 'VIEW'));
  }
  return [...new Set(codes)];
}

function grantedActionsByResource(rows) {
  /** @type {Record<string, Set<string>>} */
  const map = {};
  for (const row of rows || []) {
    if (row.granted === 0 || row.granted === false) continue;
    const resource = row.resource || row.module;
    const action = String(row.action || '').trim();
    if (!resource || !action) continue;
    if (!map[resource]) map[resource] = new Set();
    map[resource].add(action);
  }
  return map;
}

function hasLegacyFullAccess(actions) {
  if (!actions || actions.size === 0) return false;
  for (const a of actions) {
    if (LEGACY_CRUD_ACTIONS.has(String(a).toUpperCase())) return true;
  }
  return false;
}

export function pageAccessFromPermissionRows(rows) {
  const byRes = grantedActionsByResource(rows);
  const access = {};

  for (const mod of MODULE_PAGE_TABS) {
    const pageKey = RESOURCE_TO_PAGE_KEY[mod.id] || mod.id;
    const actions = byRes[mod.id] || new Set();
    const legacy = hasLegacyFullAccess(actions);
    const tabIds = mod.tabs.map((t) => t.id);

    if (BOOLEAN_MODULE_IDS.has(mod.id)) {
      const on =
        legacy ||
        actions.has('access') ||
        actions.has('VIEW') ||
        [...actions].some((a) => tabIds.includes(a));
      access[pageKey] = on;
      continue;
    }

    if (pageKey === 'summary') {
      access.summary = {
        enabled:
          legacy ||
          actions.has('access') ||
          actions.has('VIEW') ||
          [...actions].some((a) => tabIds.includes(a)),
        subPages: {},
      };
      continue;
    }

    // Legacy boolean modules used action "access" as a single on/off — treat as full tab grant
    const fullViaAccess = legacy || actions.has('VIEW') || actions.has('access');
    const subPages = {};
    for (const tab of mod.tabs) {
      subPages[tab.id] = fullViaAccess || actions.has(tab.id);
    }
    const enabled = Object.values(subPages).some(Boolean);
    // Capability modules still land in pageAccess for hasAccess('dataLock','lockUnlock')
    // but Sidebar ignores unknown pageKeys.
    access[pageKey] = { enabled, subPages, capability: isCapabilityModule(mod.id) };
  }

  if (!access.settings) {
    access.settings = {
      enabled: true,
      subPages: { myProfile: true, about: true, general: false, security: false },
    };
  } else if (!access.settings.enabled) {
    access.settings = {
      enabled: true,
      subPages: {
        ...(access.settings.subPages || {}),
        myProfile: true,
        about: true,
      },
    };
  } else {
    access.settings.subPages = {
      ...(access.settings.subPages || {}),
      myProfile: access.settings.subPages?.myProfile !== false,
      about: access.settings.subPages?.about !== false,
    };
  }

  return access;
}

/** Build pageAccess from codes like CUSTOMER_VIEW / CUSTOMER_LEADSTAB */
export function pageAccessFromPermissionCodes(codes) {
  const list = Array.isArray(codes) ? codes : [];
  if (list.includes('*')) {
    const cfg = getRoleConfig('Super Admin');
    return cfg?.pageAccess || null;
  }

  const fakeRows = [];
  for (const code of list) {
    if (typeof code !== 'string') continue;
    const upper = code.toUpperCase();
    for (const [resource, prefix] of Object.entries(RESOURCE_TO_PREFIX)) {
      if (!upper.startsWith(`${prefix}_`)) continue;
      const actionPart = upper.slice(prefix.length + 1);
      const tabs = getModuleTabIds(resource);
      const matchTab = tabs.find(
        (t) => t.toUpperCase().replace(/[^A-Z0-9]+/g, '_') === actionPart
      );
      if (matchTab) {
        fakeRows.push({ resource, action: matchTab, granted: 1 });
      } else if (actionPart === 'ACCESS') {
        // Legacy boolean O&M (and similar) used OM_ACCESS
        fakeRows.push({ resource, action: 'access', granted: 1 });
      } else if (actionPart === 'VIEW' || LEGACY_CRUD_ACTIONS.has(actionPart)) {
        fakeRows.push({ resource, action: actionPart, granted: 1 });
      }
    }
  }

  if (fakeRows.length > 0) {
    return pageAccessFromPermissionRows(fakeRows);
  }

  const viewResources = new Set();
  for (const [resource, prefix] of Object.entries(RESOURCE_TO_PREFIX)) {
    if (list.includes(`${prefix}_VIEW`)) viewResources.add(resource);
  }
  const legacyRows = [...viewResources].map((resource) => ({
    resource,
    action: 'VIEW',
    granted: 1,
  }));
  return pageAccessFromPermissionRows(legacyRows);
}

async function loadRolesAndPermissions() {
  const now = Date.now();
  if (cache.roles && cache.permissions && now - cache.at < CACHE_MS) {
    return cache;
  }
  if (!(isApiModeEnabled() && isOnline())) {
    return { roles: [], permissions: [] };
  }
  const fetchPages = async (resource) => {
    const all = [];
    let skip = 0;
    const limit = 500;
    for (let i = 0; i < 200; i += 1) {
      const batch = await listEntities(resource, { skip, limit });
      if (!Array.isArray(batch) || batch.length === 0) break;
      all.push(...batch.filter((r) => r && r.id));
      if (batch.length < limit) break;
      skip += limit;
    }
    return all;
  };
  const [roles, permissions] = await Promise.all([
    fetchPages('roles'),
    fetchPages('permissions'),
  ]);
  cache = { at: now, roles: roles || [], permissions: permissions || [] };
  return cache;
}

export function findRoleRecord(roles, { roleId, roleName } = {}) {
  if (!roles?.length) return null;
  if (roleId) {
    const byId = roles.find((r) => r.id === roleId);
    if (byId) return byId;
  }
  if (roleName) {
    const name = String(roleName).trim().toLowerCase();
    return roles.find((r) => String(r.name || '').trim().toLowerCase() === name) || null;
  }
  return null;
}

export function coercePermissionCodes(value) {
  if (Array.isArray(value)) return value.filter((c) => typeof c === 'string');
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.filter((c) => typeof c === 'string');
    } catch {
      /* ignore */
    }
  }
  return [];
}

export async function getAccessForRole({ roleId, roleName } = {}) {
  const name = roleName || '';
  if (String(name).toLowerCase() === 'super admin') {
    const cfg = getRoleConfig('Super Admin');
    return {
      permissionCodes: ['*'],
      pageAccess: cfg?.pageAccess || null,
      role: findRoleRecord([], { roleName: 'Super Admin' }),
      from: 'god',
    };
  }

  try {
    const { roles, permissions } = await loadRolesAndPermissions();
    const role = findRoleRecord(roles, { roleId, roleName });
    if (role) {
      const rows = (permissions || []).filter(
        (p) => (p.roleId || p.role_id) === role.id
      );
      const fromRows = pageAccessFromPermissionRows(rows);
      const rowsOpenAPage = Object.entries(fromRows || {}).some(([key, value]) => {
        if (key === 'settings') return false;
        return value === true || (value && typeof value === 'object' && value.enabled);
      });
      // A role row with no matching grants must not blank the CRM.
      // Fall through to the role's saved codes, then the static role template.
      if (Array.isArray(permissions) && rowsOpenAPage) {
        return {
          permissionCodes: codesFromPermissionRows(rows),
          pageAccess: fromRows,
          role,
          from: 'api',
        };
      }

      let embedded = role.permissions;
      if (typeof embedded === 'string') {
        try {
          embedded = JSON.parse(embedded);
        } catch {
          embedded = null;
        }
      }
      if (Array.isArray(embedded) && embedded.length > 0) {
        const codes = embedded.filter((c) => typeof c === 'string');
        return {
          permissionCodes: codes,
          pageAccess: pageAccessFromPermissionCodes(codes),
          role,
          from: 'role_json',
        };
      }
    }
  } catch (err) {
    console.warn('[roleModuleAccess] API load failed', err);
  }

  const cfg = getRoleConfig(roleName);
  if (cfg?.pageAccess) {
    const codes = [];
    const pa = cfg.pageAccess;
    for (const [resource, pageKey] of Object.entries(RESOURCE_TO_PAGE_KEY)) {
      const page = pa[pageKey];
      const enabled =
        page === true || (page && typeof page === 'object' && page.enabled);
      if (enabled) {
        codes.push(permissionCode(resource, 'VIEW'));
        const subs = page?.subPages || FULL_SUBPAGES[pageKey] || {};
        for (const [tabId, on] of Object.entries(subs)) {
          if (on) codes.push(permissionCode(resource, tabId));
        }
      }
    }
    return {
      permissionCodes: codes,
      pageAccess: cfg.pageAccess,
      role: null,
      from: 'static',
    };
  }

  return { permissionCodes: [], pageAccess: null, role: null, from: 'none' };
}

export function invalidateRoleAccessCache() {
  cache = { at: 0, roles: null, permissions: null };
}

export { FULL_SUBPAGES, MODULE_PAGE_TABS };
