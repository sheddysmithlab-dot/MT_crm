import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { toast } from 'sonner';
import {
  saveTemplate,
  getTemplatesByType,
  getDefaultTemplate,
  createRole,
  updateRolePermissions,
  saveTax,
  getActiveTaxes,
  importHSNCodes,
  searchHSNCodes,
  getAuditLogs,
  updateSequence,
  getCurrentSequence
} from '@/utils/settingsModuleHelpers';
import { isApiModeEnabled } from '@/api/client';

const COMPANY_LOCAL_KEY = 'malwa_company_master_v1';
const GENERAL_LOCAL_KEY = 'malwa_general_setting_v1';

function newSettingsId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `set_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

/** Persist JSON settings without requiring Electron (web CRM). */
async function saveSettingsPayload({ localKey, filePath, data, settingsKey, category }) {
  try {
    localStorage.setItem(localKey, JSON.stringify(data));
  } catch (e) {
    console.warn('[settings] localStorage save failed', localKey, e);
  }

  // MySQL via API / Dexie meta table (best-effort; no dedicated settings store)
  if (isApiModeEnabled()) {
    try {
      const { dbOperations } = await import('@/lib/db');
      const id = `settings_${settingsKey}`;
      const now = new Date().toISOString();
      const existing = await dbOperations.getById('meta', id).catch(() => null);
      const payload = {
        id,
        key: settingsKey,
        category: category || 'settings',
        value: data,
        data_json: typeof data === 'object' ? data : { value: data },
        updated_at: now,
        created_at: existing?.created_at || now,
      };
      if (existing?.id) {
        await dbOperations.update('meta', id, payload);
      } else {
        await dbOperations.insert('meta', payload);
      }
    } catch (e) {
      console.warn('[settings] API/Dexie save failed (local kept):', e?.message || e);
    }
  }

  // Desktop Electron file mirror is off — settings stay in localStorage / MySQL.
  void filePath;

  return { success: true };
}

async function loadSettingsPayload({ localKey, settingsKey }) {
  // 1) API / Dexie meta
  if (isApiModeEnabled()) {
    try {
      const { dbOperations } = await import('@/lib/db');
      const existing = await dbOperations.getById('meta', `settings_${settingsKey}`).catch(() => null);
      if (existing) {
        const data = existing.value ?? existing.data_json ?? null;
        if (data && typeof data === 'object') return { success: true, data };
        if (typeof data === 'string') {
          try {
            return { success: true, data: JSON.parse(data) };
          } catch {
            /* fall through */
          }
        }
      }
    } catch (e) {
      console.warn('[settings] API/Dexie load failed:', e?.message || e);
    }
  }

  // 2) localStorage (C:/malwa-crm file mirror is off)
  try {
    const raw = localStorage.getItem(localKey);
    if (raw) return { success: true, data: JSON.parse(raw) };
  } catch {
    /* ignore */
  }

  return { success: false, error: 'Not found' };
}

const useSettingsStore = create(
  persist(
    (set, get) => ({
      generalSettings: {
        themeMode: 'light',
        selectedTheme: 'theme2',
        language: 'English',
        financialYear: 'Apr-Mar',
        autoLogoutTime: 30,
        startupPage: 'Dashboard',
        notificationsEnabled: true,
        soundAlerts: true,
        autoSaveInterval: 5,
        locale: 'en-IN',
        currency: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata',
        dateFormat: 'DD/MM/YYYY',
        timeFormat: '24h'
      },

      ledgerSettings: {
        autoCalculateBalance: true,
        creditLimitAlert: 80,
        overdueHighlightColor: '#ef4444',
        defaultViewRange: 30,
        autoRounding: 'none',
        defaultPrintFormat: 'A4-portrait',
      },

      inventorySettings: {
        stockValuationMethod: 'FIFO',
        allowNegativeStock: false,
        autoGenerateItemCode: true,
        defaultUnit: 'pcs',
        autoUpdateStockOnInvoice: true,
        lowStockAlertLevel: 10,
        defaultWarehouse: 'Main Store',
      },

      invoiceSettings: {
        invoicePrefix: 'INV',
        invoiceSuffix: '',
        challanPrefix: 'CH',
        receiptPrefix: 'RCP',
        autoNumbering: true,
        termsAndConditions: 'Thank you for your business.',
        gstMode: 'Regular',
        defaultTaxRate: 18,
        showCompanyLogo: true,
        defaultPrintTemplate: 'Standard',
        pdfSaveLocation: '',
      },

      backupSettings: {
        backupFolder: '',
        autoBackup: 'Weekly',
        exportFormat: 'JSON',
        dataRetentionYears: 7,
        lastBackupDate: null,
      },

      syncSettings: {
        syncMode: 'Manual',
        apiUrl: '',
        syncFrequency: 'Daily',
        lastSyncTimestamp: null,
        cloudBackupEnabled: false,
      },

      printSettings: {
        defaultPrinter: '',
        paperSize: 'A4',
        showLogoAndInfo: true,
        footerText: 'Thank you for your business',
        currencyFormat: 'INR',
        decimalPrecision: 2,
        autoOpenAfterExport: true,
        exportLocation: '',
      },

      securitySettings: {
        appPinLock: '',
        encryptLocalData: false,
        maskAmounts: false,
        autoLockMinutes: 15,
        auditTrailEnabled: true,
        passwordMinLength: 8,
        passwordRequireSpecialChar: true,
        passwordRequireNumber: true,
        sessionTimeoutMinutes: 30,
        maxLoginAttempts: 3,
        twoFactorEnabled: false
      },

      appInfo: {
        version: '2.0.0',
        buildDate: '2025-01-06',
        developer: 'Malwa CRM',
        licenseKey: '',
      },

      // Settings Module State
      templates: [],
      roles: [],
      taxes: [],
      hsnCodes: [],
      auditLogs: [],
      sequences: {},
      loading: false,
      error: null,

      updateGeneralSettings: (updates) =>
        set((state) => ({
          generalSettings: { ...state.generalSettings, ...updates },
        })),

      updateLedgerSettings: (updates) =>
        set((state) => ({
          ledgerSettings: { ...state.ledgerSettings, ...updates },
        })),

      updateInventorySettings: (updates) =>
        set((state) => ({
          inventorySettings: { ...state.inventorySettings, ...updates },
        })),

      updateInvoiceSettings: (updates) =>
        set((state) => ({
          invoiceSettings: { ...state.invoiceSettings, ...updates },
        })),

      updateBackupSettings: (updates) =>
        set((state) => ({
          backupSettings: { ...state.backupSettings, ...updates },
        })),

      updateSyncSettings: (updates) =>
        set((state) => ({
          syncSettings: { ...state.syncSettings, ...updates },
        })),

      updatePrintSettings: (updates) =>
        set((state) => ({
          printSettings: { ...state.printSettings, ...updates },
        })),

      updateSecuritySettings: (updates) =>
        set((state) => ({
          securitySettings: { ...state.securitySettings, ...updates },
        })),

      // === NEW SETTINGS STRUCTURE ACTIONS ===
      
      // General Settings
      saveGeneralSetting: async (data) => {
        try {
          const result = await saveSettingsPayload({
            localKey: GENERAL_LOCAL_KEY,
            filePath: 'C:/malwa-crm/Data_base/settings/General/general_setting.json',
            data,
            settingsKey: 'general_setting',
            category: 'general',
          });
          if (result.success) set({ generalSettings: data });
          return result;
        } catch (error) {
          console.error('Error saving general setting:', error);
          return { success: false, error: error.message };
        }
      },

      loadGeneralSetting: async () => {
        try {
          const result = await loadSettingsPayload({
            localKey: GENERAL_LOCAL_KEY,
            filePath: 'C:/malwa-crm/Data_base/settings/General/general_setting.json',
            settingsKey: 'general_setting',
          });
          if (result.success && result.data) {
            set({ generalSettings: result.data });
          }
          return result;
        } catch (error) {
          console.error('Error loading general setting:', error);
          return { success: false, error: error.message };
        }
      },

      // User Profile (My Profile)
      saveUserProfile: async (userId, profileData) => {
        try {
          return await saveSettingsPayload({
            localKey: `malwa_user_profile_${userId || 'default'}_v1`,
            filePath: 'C:/malwa-crm/Data_base/settings/My_Profile/user_data.json',
            data: profileData,
            settingsKey: `user_profile_${userId || 'default'}`,
            category: 'profile',
          });
        } catch (error) {
          console.error('Error saving user profile:', error);
          return { success: false, error: error.message };
        }
      },

      loadUserProfile: async (userId) => {
        try {
          return await loadSettingsPayload({
            localKey: `malwa_user_profile_${userId || 'default'}_v1`,
            filePath: 'C:/malwa-crm/Data_base/settings/My_Profile/user_data.json',
            settingsKey: `user_profile_${userId || 'default'}`,
          });
        } catch (error) {
          console.error('Error loading user profile:', error);
          return { success: false, error: error.message };
        }
      },

      saveUserImage: async (userId, imageData) => {
        try {
          return await saveSettingsPayload({
            localKey: `malwa_user_image_${userId || 'default'}_v1`,
            filePath: 'C:/malwa-crm/Data_base/settings/My_Profile/user_image.json',
            data: { userId, imageData },
            settingsKey: `user_image_${userId || 'default'}`,
            category: 'profile',
          });
        } catch (error) {
          console.error('Error saving user image:', error);
          return { success: false, error: error.message };
        }
      },

      loadUserImage: async (userId) => {
        try {
          return await loadSettingsPayload({
            localKey: `malwa_user_image_${userId || 'default'}_v1`,
            filePath: 'C:/malwa-crm/Data_base/settings/My_Profile/user_image.json',
            settingsKey: `user_image_${userId || 'default'}`,
          });
        } catch (error) {
          console.error('Error loading user image:', error);
          return { success: false, error: error.message };
        }
      },

      // Company Master
      saveCompanyMaster: async (data) => {
        try {
          return await saveSettingsPayload({
            localKey: COMPANY_LOCAL_KEY,
            filePath: 'C:/malwa-crm/Data_base/settings/Company_Master/company_master.json',
            data,
            settingsKey: 'company_master',
            category: 'company',
          });
        } catch (error) {
          console.error('Error saving company master:', error);
          return { success: false, error: error.message };
        }
      },

      loadCompanyMaster: async () => {
        try {
          return await loadSettingsPayload({
            localKey: COMPANY_LOCAL_KEY,
            filePath: 'C:/malwa-crm/Data_base/settings/Company_Master/company_master.json',
            settingsKey: 'company_master',
          });
        } catch (error) {
          console.error('Error loading company master:', error);
          return { success: false, error: error.message };
        }
      },

      // Rate List Memory
      saveRateListMemory: async (data) => {
        try {
          return await saveSettingsPayload({
            localKey: 'malwa_rate_list_memory_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/Rate_List_Memory/rate_list_memory.json',
            data,
            settingsKey: 'rate_list_memory',
            category: 'settings',
          });
        } catch (error) {
          console.error('Error saving rate list memory:', error);
          return { success: false, error: error.message };
        }
      },

      loadRateListMemory: async () => {
        try {
          return await loadSettingsPayload({
            localKey: 'malwa_rate_list_memory_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/Rate_List_Memory/rate_list_memory.json',
            settingsKey: 'rate_list_memory',
          });
        } catch (error) {
          console.error('Error loading rate list memory:', error);
          return { success: false, error: error.message };
        }
      },

      // User Management
      saveUsers: async (users) => {
        try {
          return await saveSettingsPayload({
            localKey: 'malwa_users_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Management/users.json',
            data: users,
            settingsKey: 'users',
            category: 'users',
          });
        } catch (error) {
          console.error('Error saving users:', error);
          return { success: false, error: error.message };
        }
      },

      // Create individual user JSON file with complete credentials and permissions
      createUserFile: async (userData) => {
        try {
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.createUserFile)) {
            return await window.electron.fs.createUserFile(userData);
          }
          const userId = userData?.id || userData?.userId || 'unknown';
          return await saveSettingsPayload({
            localKey: `malwa_user_file_${userId}_v1`,
            filePath: `C:/malwa-crm/Data_base/settings/User_Management/user_${userId}.json`,
            data: userData,
            settingsKey: `user_file_${userId}`,
            category: 'users',
          });
        } catch (error) {
          console.error('Error creating user file:', error);
          return { success: false, error: error.message };
        }
      },

      // Load user data from individual JSON file
      loadUserFile: async (userId) => {
        try {
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.loadUserFile)) {
            return await window.electron.fs.loadUserFile(userId);
          }
          return await loadSettingsPayload({
            localKey: `malwa_user_file_${userId}_v1`,
            filePath: `C:/malwa-crm/Data_base/settings/User_Management/user_${userId}.json`,
            settingsKey: `user_file_${userId}`,
          });
        } catch (error) {
          console.error('Error loading user file:', error);
          return { success: false, error: error.message };
        }
      },

      loadUsers: async () => {
        try {
          return await loadSettingsPayload({
            localKey: 'malwa_users_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Management/users.json',
            settingsKey: 'users',
          });
        } catch (error) {
          console.error('Error loading users:', error);
          return { success: false, error: error.message };
        }
      },

      saveRoles: async (roles) => {
        try {
          return await saveSettingsPayload({
            localKey: 'malwa_roles_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Management/roles.json',
            data: roles,
            settingsKey: 'roles',
            category: 'users',
          });
        } catch (error) {
          console.error('Error saving roles:', error);
          return { success: false, error: error.message };
        }
      },

      loadRoles: async () => {
        try {
          return await loadSettingsPayload({
            localKey: 'malwa_roles_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Management/roles.json',
            settingsKey: 'roles',
          });
        } catch (error) {
          console.error('Error loading roles:', error);
          return { success: false, error: error.message };
        }
      },

      saveUserPermissions: async (permissions) => {
        try {
          return await saveSettingsPayload({
            localKey: 'malwa_user_permissions_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Management/user_permissions.json',
            data: permissions,
            settingsKey: 'user_permissions',
            category: 'users',
          });
        } catch (error) {
          console.error('Error saving user permissions:', error);
          return { success: false, error: error.message };
        }
      },

      loadUserPermissions: async () => {
        try {
          return await loadSettingsPayload({
            localKey: 'malwa_user_permissions_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Management/user_permissions.json',
            settingsKey: 'user_permissions',
          });
        } catch (error) {
          console.error('Error loading user permissions:', error);
          return { success: false, error: error.message };
        }
      },
      
      // Save individual user page access
      saveUserPageAccess: async (pageAccessData) => {
        try {
          const userId = pageAccessData?.userId || 'unknown';
          const result = await saveSettingsPayload({
            localKey: `malwa_page_access_${userId}_v1`,
            filePath: `C:/malwa-crm/Data_base/settings/User_Management/page_access_${userId}.json`,
            data: pageAccessData,
            settingsKey: `page_access_${userId}`,
            category: 'users',
          });
          // Keep an index of page-access keys for web load-all
          try {
            const indexKey = 'malwa_page_access_index_v1';
            const raw = localStorage.getItem(indexKey);
            const list = raw ? JSON.parse(raw) : [];
            if (!list.includes(userId)) {
              list.push(userId);
              localStorage.setItem(indexKey, JSON.stringify(list));
            }
          } catch {
            /* ignore */
          }
          return result;
        } catch (error) {
          console.error('Error saving user page access:', error);
          return { success: false, error: error.message };
        }
      },
      
      // Load all user page access files
      loadAllUserPageAccess: async () => {
        try {
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.listDir)) {
            const dirPath = 'C:/malwa-crm/Data_base/settings/User_Management';
            const result = await window.electron.fs.listDir(dirPath);
            if (result.success && result.files) {
              const pageAccessFiles = result.files.filter(f => f.startsWith('page_access_'));
              const allPageAccess = [];
              
              for (const fileName of pageAccessFiles) {
                const filePath = `${dirPath}/${fileName}`;
                const fileResult = await window.electron.fs.readFile(filePath);
                if (fileResult.success && fileResult.data) {
                  allPageAccess.push(JSON.parse(fileResult.data));
                }
              }
              
              return { success: true, data: allPageAccess };
            }
          }
          // Web: load from localStorage index
          const allPageAccess = [];
          try {
            const raw = localStorage.getItem('malwa_page_access_index_v1');
            const userIds = raw ? JSON.parse(raw) : [];
            for (const userId of userIds) {
              const loaded = await loadSettingsPayload({
                localKey: `malwa_page_access_${userId}_v1`,
                filePath: `C:/malwa-crm/Data_base/settings/User_Management/page_access_${userId}.json`,
                settingsKey: `page_access_${userId}`,
              });
              if (loaded.success && loaded.data) allPageAccess.push(loaded.data);
            }
          } catch {
            /* ignore */
          }
          return { success: true, data: allPageAccess };
        } catch (error) {
          console.error('Error loading all user page access:', error);
          return { success: false, error: error.message };
        }
      },

      // Security Settings
      savePinTime: async (data) => {
        try {
          return await saveSettingsPayload({
            localKey: 'malwa_pin_time_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/Security/Pin_time.json',
            data,
            settingsKey: 'pin_time',
            category: 'security',
          });
        } catch (error) {
          console.error('Error saving pin time:', error);
          return { success: false, error: error.message };
        }
      },

      loadPinTime: async () => {
        try {
          return await loadSettingsPayload({
            localKey: 'malwa_pin_time_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/Security/Pin_time.json',
            settingsKey: 'pin_time',
          });
        } catch (error) {
          console.error('Error loading pin time:', error);
          return { success: false, error: error.message };
        }
      },

      // User Login Limited Access
      saveUserLimitedAccess: async (data) => {
        try {
          return await saveSettingsPayload({
            localKey: 'malwa_user_limited_access_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Login/user_limited_access.json',
            data,
            settingsKey: 'user_limited_access',
            category: 'security',
          });
        } catch (error) {
          console.error('Error saving user limited access:', error);
          return { success: false, error: error.message };
        }
      },

      loadUserLimitedAccess: async () => {
        try {
          return await loadSettingsPayload({
            localKey: 'malwa_user_limited_access_v1',
            filePath: 'C:/malwa-crm/Data_base/settings/User_Login/user_limited_access.json',
            settingsKey: 'user_limited_access',
          });
        } catch (error) {
          console.error('Error loading user limited access:', error);
          return { success: false, error: error.message };
        }
      },

      // Template Management Actions
      loadTemplates: async (type = null) => {
        set((s) => ({ loading: !(s.templates && s.templates.length), error: null }));
        try {
          const templates = type
            ? await getTemplatesByType(type)
            : await import('@/lib/db').then(db => db.dbOperations.getAll('templates'));
          set({ templates, loading: false });
          return templates;
        } catch (error) {
          console.error('Error loading templates:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to load templates');
          throw error;
        }
      },

      createTemplate: async (templateData) => {
        set({ loading: true, error: null });
        try {
          const template = await saveTemplate(templateData);
          set(state => ({
            templates: [...state.templates, template],
            loading: false
          }));
          toast.success('Template created successfully');
          return template;
        } catch (error) {
          console.error('Error creating template:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to create template');
          throw error;
        }
      },

      updateTemplate: async (templateId, updates) => {
        set({ loading: true, error: null });
        try {
          const template = await saveTemplate({ id: templateId, ...updates });
          set(state => ({
            templates: state.templates.map(t => t.id === templateId ? template : t),
            loading: false
          }));
          toast.success('Template updated successfully');
          return template;
        } catch (error) {
          console.error('Error updating template:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to update template');
          throw error;
        }
      },

      // Role Management Actions
      loadRoles: async () => {
        set((s) => ({ loading: !(s.roles && s.roles.length), error: null }));
        try {
          const db = await import('@/lib/db');
          const roles = await db.dbOperations.getAll('roles');
          set({ roles, loading: false });
          return roles;
        } catch (error) {
          console.error('Error loading roles:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to load roles');
          throw error;
        }
      },

      createRole: async (roleData, permissions) => {
        set({ loading: true, error: null });
        try {
          const result = await createRole(roleData, permissions);
          set(state => ({
            roles: [...state.roles, result.role],
            loading: false
          }));
          toast.success('Role created successfully');
          return result;
        } catch (error) {
          console.error('Error creating role:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to create role');
          throw error;
        }
      },

      updateRolePermissions: async (roleId, permissions) => {
        set({ loading: true, error: null });
        try {
          const result = await updateRolePermissions(roleId, permissions);
          set(state => ({
            roles: state.roles.map(r => r.id === roleId ? result.role : r),
            loading: false
          }));
          toast.success('Permissions updated successfully');
          return result;
        } catch (error) {
          console.error('Error updating permissions:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to update permissions');
          throw error;
        }
      },

      // Tax Management Actions
      loadTaxes: async () => {
        set((s) => ({ loading: !(s.taxes && s.taxes.length), error: null }));
        try {
          const taxes = await getActiveTaxes();
          set({ taxes, loading: false });
          return taxes;
        } catch (error) {
          console.error('Error loading taxes:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to load taxes');
          throw error;
        }
      },

      createTax: async (taxData) => {
        set({ loading: true, error: null });
        try {
          const tax = await saveTax(taxData);
          set(state => ({
            taxes: [...state.taxes, tax],
            loading: false
          }));
          toast.success('Tax created successfully');
          return tax;
        } catch (error) {
          console.error('Error creating tax:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to create tax');
          throw error;
        }
      },

      updateTax: async (taxId, updates) => {
        set({ loading: true, error: null });
        try {
          const tax = await saveTax({ id: taxId, ...updates });
          set(state => ({
            taxes: state.taxes.map(t => t.id === taxId ? tax : t),
            loading: false
          }));
          toast.success('Tax updated successfully');
          return tax;
        } catch (error) {
          console.error('Error updating tax:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to update tax');
          throw error;
        }
      },

      // HSN Code Management Actions
      importHSNCodes: async (hsnData) => {
        set({ loading: true, error: null });
        try {
          const imported = await importHSNCodes(hsnData);
          set(state => ({
            hsnCodes: [...state.hsnCodes, ...imported],
            loading: false
          }));
          toast.success(`Imported ${imported.length} HSN codes`);
          return imported;
        } catch (error) {
          console.error('Error importing HSN codes:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to import HSN codes');
          throw error;
        }
      },

      searchHSN: async (query) => {
        set({ loading: true, error: null });
        try {
          const results = await searchHSNCodes(query);
          set({ loading: false });
          return results;
        } catch (error) {
          console.error('Error searching HSN:', error);
          set({ error: error.message, loading: false });
          throw error;
        }
      },

      // Audit Log Actions
      loadAuditLogs: async (filters = {}) => {
        set({ loading: true, error: null });
        try {
          const logs = await getAuditLogs(filters);
          set({ auditLogs: logs, loading: false });
          return logs;
        } catch (error) {
          console.error('Error loading audit logs:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to load audit logs');
          throw error;
        }
      },

      // Sequence Management Actions
      loadSequence: async (sequenceKey) => {
        set({ loading: true, error: null });
        try {
          const sequence = await getCurrentSequence(sequenceKey);
          set(state => ({
            sequences: { ...state.sequences, [sequenceKey]: sequence },
            loading: false
          }));
          return sequence;
        } catch (error) {
          console.error('Error loading sequence:', error);
          set({ error: error.message, loading: false });
          throw error;
        }
      },

      updateSequenceConfig: async (sequenceKey, updates) => {
        set({ loading: true, error: null });
        try {
          const sequence = await updateSequence(sequenceKey, updates);
          set(state => ({
            sequences: { ...state.sequences, [sequenceKey]: sequence },
            loading: false
          }));
          toast.success('Numbering sequence updated');
          return sequence;
        } catch (error) {
          console.error('Error updating sequence:', error);
          set({ error: error.message, loading: false });
          toast.error('Failed to update sequence');
          throw error;
        }
      },

      resetToDefaults: () =>
        set({
          generalSettings: {
            themeMode: 'light',
            selectedTheme: 'theme2',
            language: 'English',
            financialYear: 'Apr-Mar',
            autoLogoutTime: 30,
            startupPage: 'Dashboard',
            notificationsEnabled: true,
            soundAlerts: true,
            autoSaveInterval: 5,
          },
          ledgerSettings: {
            autoCalculateBalance: true,
            creditLimitAlert: 80,
            overdueHighlightColor: '#ef4444',
            defaultViewRange: 30,
            autoRounding: 'none',
            defaultPrintFormat: 'A4-portrait',
          },
          inventorySettings: {
            stockValuationMethod: 'FIFO',
            allowNegativeStock: false,
            autoGenerateItemCode: true,
            defaultUnit: 'pcs',
            autoUpdateStockOnInvoice: true,
            lowStockAlertLevel: 10,
            defaultWarehouse: 'Main Store',
          },
          invoiceSettings: {
            invoicePrefix: 'INV',
            invoiceSuffix: '',
            challanPrefix: 'CH',
            receiptPrefix: 'RCP',
            autoNumbering: true,
            termsAndConditions: 'Thank you for your business.',
            gstMode: 'Regular',
            defaultTaxRate: 18,
            showCompanyLogo: true,
            defaultPrintTemplate: 'Standard',
            pdfSaveLocation: '',
          },
        }),

      exportSettings: () => {
        const state = get();
        return JSON.stringify({
          generalSettings: state.generalSettings,
          ledgerSettings: state.ledgerSettings,
          inventorySettings: state.inventorySettings,
          invoiceSettings: state.invoiceSettings,
          backupSettings: state.backupSettings,
          syncSettings: state.syncSettings,
          printSettings: state.printSettings,
          securitySettings: state.securitySettings,
        }, null, 2);
      },

      importSettings: (jsonString) => {
        try {
          const imported = JSON.parse(jsonString);
          set({
            generalSettings: imported.generalSettings || get().generalSettings,
            ledgerSettings: imported.ledgerSettings || get().ledgerSettings,
            inventorySettings: imported.inventorySettings || get().inventorySettings,
            invoiceSettings: imported.invoiceSettings || get().invoiceSettings,
            backupSettings: imported.backupSettings || get().backupSettings,
            syncSettings: imported.syncSettings || get().syncSettings,
            printSettings: imported.printSettings || get().printSettings,
            securitySettings: imported.securitySettings || get().securitySettings,
          });
          return true;
        } catch (error) {
          console.error('Failed to import settings:', error);
          return false;
        }
      },
    }),
    {
      name: 'malwa-crm-settings',
    }
  )
);

export default useSettingsStore;
