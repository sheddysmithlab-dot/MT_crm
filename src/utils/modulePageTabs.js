/**
 * Module → page-tab catalog for Manage Permissions UI + pageAccess mapping.
 * action stored in crm_permissions.action = tab.id (not VIEW/CREATE/EDIT/DELETE).
 *
 * kind:
 *   - 'pages'      → sidebar / route tabs
 *   - 'capability' → cross-cutting powers (e.g. Data Lock) — no sidebar entry
 */
export const LEGACY_CRUD_ACTIONS = new Set(['VIEW', 'CREATE', 'EDIT', 'DELETE']);

/** Boolean modules (no sub-tabs) — single "Access" toggle */
export const BOOLEAN_MODULE_IDS = new Set(['dashboard', 'dailyTasks', 'summary']);

/**
 * @typedef {{ id: string, label: string, hint?: string }} PageTab
 * @typedef {{
 *   id: string,
 *   name: string,
 *   color?: string,
 *   kind?: 'pages'|'capability',
 *   description?: string,
 *   tabs: PageTab[]
 * }} ModuleDef
 */

/** @type {ModuleDef[]} */
export const MODULE_PAGE_TABS = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    color: 'sky',
    kind: 'pages',
    description: 'Home overview & KPIs',
    tabs: [{ id: 'access', label: 'Dashboard Access' }],
  },
  {
    id: 'jobs',
    name: 'Jobs',
    color: 'orange',
    kind: 'pages',
    description: 'Inspection → Estimate → Job Sheet → Bill → Invoice',
    tabs: [
      { id: 'inspectionStep', label: 'Vehicle Inspection' },
      { id: 'estimateStep', label: 'Estimate' },
      { id: 'jobSheetStep', label: 'Job Sheet' },
      { id: 'chalanStep', label: 'Labour Bill' },
      { id: 'invoiceStep', label: 'Invoice' },
      { id: 'whatsAppData', label: 'Source Data' },
    ],
  },
  {
    id: 'om',
    name: 'O & M',
    color: 'amber',
    kind: 'pages',
    description: 'Operations pipeline & incentive report',
    tabs: [
      { id: 'overall', label: 'Overall' },
      { id: 'waitingApproval', label: 'Waiting for Customer Approval' },
      { id: 'holdForMaterial', label: 'Hold for Material' },
      { id: 'workInProgress', label: 'Work in Progress' },
      { id: 'completed', label: 'Completed' },
      { id: 'parkingStatus', label: 'Parking Status' },
      { id: 'incentiveReport', label: 'Incentive Report' },
    ],
  },
  {
    id: 'customer',
    name: 'Customer',
    color: 'emerald',
    kind: 'pages',
    description: 'Customers, leads & credit ledger',
    tabs: [
      { id: 'addCustomer', label: 'Add Customer' },
      { id: 'customerDetailsTab', label: 'Customer Details' },
      { id: 'leadsTab', label: 'Leads' },
      { id: 'customerLedgerTab', label: 'Customer Ledger' },
      { id: 'overallCreditLedgerTab', label: 'Overall Credit Ledger' },
      { id: 'whatsAppData', label: 'Source Data' },
    ],
  },
  {
    id: 'vendors',
    name: 'Vendors',
    color: 'violet',
    kind: 'pages',
    description: 'Vendor masters & ledgers',
    tabs: [
      { id: 'vendorDetailsTab', label: 'Vendor Details' },
      { id: 'vendorLedgerTab', label: 'Vendor Ledger' },
      { id: 'whatsAppData', label: 'Source Data' },
    ],
  },
  {
    id: 'labour',
    name: 'Employee',
    color: 'yellow',
    kind: 'pages',
    description: 'Employees, attendance & weekly ledger',
    tabs: [
      { id: 'labourDetailsTab', label: 'Employee Details' },
      { id: 'labourLedgerTab', label: 'Weekly Attendance / Ledger' },
      { id: 'whatsAppData', label: 'Source Data' },
    ],
  },
  {
    id: 'supplier',
    name: 'Supplier',
    color: 'indigo',
    kind: 'pages',
    description: 'Suppliers & purchase-side ledgers',
    tabs: [
      { id: 'supplierDetailsTab', label: 'Supplier Details' },
      { id: 'supplierLedgerTab', label: 'Supplier Ledger' },
      { id: 'whatsAppData', label: 'Source Data' },
    ],
  },
  {
    id: 'inventory',
    name: 'Inventory',
    color: 'teal',
    kind: 'pages',
    description: 'Stock list, movements & categories',
    tabs: [
      { id: 'stockTab', label: 'Stock List' },
      { id: 'stockMovements', label: 'Stock Movements' },
      { id: 'categoryManager', label: 'Manage Categories' },
    ],
  },
  {
    id: 'accounts',
    name: 'Accounts',
    color: 'green',
    kind: 'pages',
    description: 'Purchase, vouchers, challans, GST & receipts',
    tabs: [
      { id: 'purchase', label: 'Purchase Invoice' },
      { id: 'voucher', label: 'Voucher' },
      { id: 'otherExpenses', label: 'Other Expenses' },
      { id: 'invoice', label: 'Sell Invoice' },
      { id: 'challan', label: 'Purchase Challan' },
      { id: 'sellchallan', label: 'Sell Challan' },
      { id: 'cashReceipt', label: 'Cash Receipt' },
      { id: 'gstledger', label: 'GST Ledger' },
      { id: 'whatsAppData', label: 'Source Data' },
    ],
  },
  {
    id: 'summary',
    name: 'Summary',
    color: 'rose',
    kind: 'pages',
    description: 'Business summary reports',
    tabs: [{ id: 'access', label: 'Summary Access' }],
  },
  {
    id: 'dailyTasks',
    name: 'Daily Tasks',
    color: 'sky',
    kind: 'pages',
    description: 'Day-to-day task board',
    tabs: [{ id: 'access', label: 'Daily Tasks Access' }],
  },
  {
    id: 'approvals',
    name: 'Approvals',
    color: 'red',
    kind: 'pages',
    description: 'Approval mailbox & request flow',
    tabs: [
      { id: 'inbox', label: 'Admin Inbox (Approve / Reject)' },
      { id: 'request', label: 'New Request' },
      { id: 'sent', label: 'My Sent Requests' },
      { id: 'history', label: 'History' },
    ],
  },
  {
    id: 'dataLock',
    name: 'Data Lock',
    color: 'slate',
    kind: 'capability',
    description: 'Freeze / unfreeze party account months (read-only ledgers)',
    tabs: [
      {
        id: 'lockUnlock',
        label: 'Lock / Unlock Account Months',
        hint: 'Vendor, Employee, Customer & Supplier month freeze',
      },
    ],
  },
  {
    id: 'settings',
    name: 'Settings',
    color: 'zinc',
    kind: 'pages',
    description: 'Company, users, security & integrations',
    tabs: [
      { id: 'general', label: 'General' },
      { id: 'myProfile', label: 'My Profile' },
      { id: 'companyMaster', label: 'Company Master' },
      { id: 'rateListMemory', label: 'Rate List Memory' },
      { id: 'userManagement', label: 'User Management' },
      { id: 'branchManagement', label: 'Branch Management' },
      { id: 'security', label: 'Security' },
      { id: 'etimeoffice', label: 'Attendance Machine' },
      { id: 'whatsappExtension', label: 'WhatsApp Extension' },
      { id: 'auditLogs', label: 'Audit Logs' },
      { id: 'bugReports', label: 'Bug Reports' },
      { id: 'about', label: 'About' },
    ],
  },
];

export function getModuleDef(moduleId) {
  return MODULE_PAGE_TABS.find((m) => m.id === moduleId) || null;
}

export function getModuleTabIds(moduleId) {
  return getModuleDef(moduleId)?.tabs.map((t) => t.id) || [];
}

/** Count of selectable page-tabs across the app */
export function totalPageTabCount() {
  return MODULE_PAGE_TABS.reduce((n, m) => n + m.tabs.length, 0);
}

export function isCapabilityModule(moduleId) {
  return getModuleDef(moduleId)?.kind === 'capability';
}

export const MODULE_COLOR_CLASSES = {
  sky: 'bg-sky-500',
  orange: 'bg-orange-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
  violet: 'bg-violet-500',
  yellow: 'bg-yellow-500',
  indigo: 'bg-indigo-500',
  teal: 'bg-teal-500',
  green: 'bg-green-600',
  rose: 'bg-rose-500',
  red: 'bg-brand-red',
  slate: 'bg-slate-700',
  zinc: 'bg-zinc-600',
  purple: 'bg-violet-500',
  pink: 'bg-rose-500',
  blue: 'bg-sky-500',
  gray: 'bg-zinc-600',
};
