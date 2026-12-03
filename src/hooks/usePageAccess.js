import { useState, useEffect } from 'react';
import { dbOperations } from '@/lib/db';
import { useAuthStore } from '@/store/authManagementStore';
import { getRoleConfig, isGodMode } from '@/utils/roleDefinitions';
import { coercePermissionCodes, getAccessForRole, pageAccessFromPermissionCodes } from '@/utils/roleModuleAccess';

/**
 * Hook to check if user has access to specific pages based on role-based permissions
 */
export const usePageAccess = () => {
  const { user, profile } = useAuthStore();
  const [pageAccess, setPageAccess] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const loadPageAccess = async () => {
      if (!user?.id) {
        console.log('⚠️ No user ID, skipping page access load');
        setLoading(false);
        return;
      }

      // Hard timeout — never leave mobile stuck on spinner after login
      const timeoutId = setTimeout(() => {
        if (!cancelled) {
          console.warn('⚠️ Page access load timed out — using dashboard default');
          setPageAccess((prev) => prev || { dashboard: true });
          setLoading(false);
        }
      }, 8000);

      console.log('🔄 Loading page access for user:', user.id, 'role:', profile?.role);

      try {
        // Get user's role
        const userRole = profile?.role || user.role;
        
        // Check for god mode (Super Admin)
        if (
          isGodMode(userRole) ||
          userRole === 'Super Admin' ||
          user.id === 'super-admin-sheddy-001' ||
          user.email === 'Shahidmultaniii' ||
          user.email === 'admin@malwatrolley.com' ||
          user.email === 'malwatrolley@gmail.com' ||
          user.id === 'local-dev-bypass-admin'
        ) {
          console.log('👑 God mode active - full access granted');
          const godModeAccess = getRoleConfig('Super Admin')?.pageAccess || {
            dashboard: true,
            jobs: { enabled: true, subPages: { inspectionStep: true, estimateStep: true, jobSheetStep: true, chalanStep: true, invoiceStep: true, whatsAppData: true } },
            om: {
              enabled: true,
              subPages: {
                overall: true,
                waitingApproval: true,
                holdForMaterial: true,
                workInProgress: true,
                completed: true,
                parkingStatus: true,
                incentiveReport: true,
              },
            },
            customer: { enabled: true, subPages: { addCustomer: true, customerDetailsTab: true, customerLedgerTab: true, leadsTab: true, overallCreditLedgerTab: true, whatsAppData: true } },
            vendors: { enabled: true, subPages: { vendorDetailsTab: true, vendorLedgerTab: true, whatsAppData: true } },
            labour: { enabled: true, subPages: { labourDetailsTab: true, labourLedgerTab: true, whatsAppData: true } },
            supplier: { enabled: true, subPages: { supplierDetailsTab: true, supplierLedgerTab: true, whatsAppData: true } },
            inventory: { enabled: true, subPages: { stockTab: true, categoryManager: true, stockMovements: true } },
            accounts: { enabled: true, subPages: { purchase: true, voucher: true, otherExpenses: true, invoice: true, challan: true, sellchallan: true, cashReceipt: true, gstledger: true, whatsAppData: true } },
            summary: { enabled: true, subPages: {} },
            dailyTasks: true,
            approvals: { enabled: true, subPages: { inbox: true, request: true, sent: true, history: true } },
            settings: { enabled: true, subPages: { general: true, myProfile: true, companyMaster: true, rateListMemory: true, userManagement: true, security: true, whatsappExtension: true, about: true } }
          };
          if (!cancelled) {
            setPageAccess(godModeAccess);
            setLoading(false);
          }
          clearTimeout(timeoutId);
          return;
        }

        // 1) Live Manage Permissions (crm_permissions) for this role — source of truth
        const access = await getAccessForRole({
          roleId: profile?.roleId,
          roleName: userRole,
        });
        // Stale profile.permissions only when role has no DB rows yet
        const profileCodes = coercePermissionCodes(profile?.permissions);
        const fromCodes =
          profileCodes.length > 0 ? pageAccessFromPermissionCodes(profileCodes) : null;
        const apiOpensAPage =
          access.pageAccess &&
          Object.entries(access.pageAccess).some(([key, value]) => {
            if (key === 'settings') return false;
            return value === true || (value && typeof value === 'object' && value.enabled);
          });
        const resolvedAccess =
          (access.from === 'god' ? access.pageAccess : null) ||
          (access.from === 'api' && apiOpensAPage ? access.pageAccess : null) ||
          fromCodes ||
          access.pageAccess;
        if (resolvedAccess) {
          console.log(
            '✅ Page access from',
            access.from === 'api' || access.from === 'god' ? access.from : fromCodes ? 'profile.permissions' : access.from,
            userRole
          );
          if (!cancelled) setPageAccess(resolvedAccess);
          // Mirror for offline
          try {
            await dbOperations.put('user_page_visibility', {
              id: 'visibility_' + user.id,
              userId: user.id,
              pageAccess: resolvedAccess,
              updated_at: new Date().toISOString(),
            });
          } catch {
            /* ignore */
          }
          if (!cancelled) setLoading(false);
          clearTimeout(timeoutId);
          return;
        }
          
        // 2) Fallback: user_page_visibility store
        const allVisibilityRecords = await dbOperations.getAll('user_page_visibility');
        const userVisibility = allVisibilityRecords?.find(record => record.userId === user.id);

        if (!cancelled) {
          if (userVisibility && userVisibility.pageAccess) {
            console.log('✅ Loaded page access from database');
            setPageAccess(userVisibility.pageAccess);
          } else {
            console.log('⚠️ No page access found, using minimal default');
            setPageAccess({
              dashboard: true,
              jobs: { enabled: false, subPages: {} },
              om: { enabled: false, subPages: {} },
              customer: { enabled: false, subPages: {} },
              vendors: { enabled: false, subPages: {} },
              labour: { enabled: false, subPages: {} },
              supplier: { enabled: false, subPages: {} },
              inventory: { enabled: false, subPages: {} },
              accounts: { enabled: false, subPages: {} },
              summary: { enabled: false, subPages: {} },
              dailyTasks: false,
              approvals: { enabled: false, subPages: {} },
              settings: { enabled: true, subPages: { general: true, myProfile: true, security: true, about: true } }
            });
          }
        }
      } catch (error) {
        console.error('❌ Error loading page access:', error);
        if (!cancelled) {
          setPageAccess({
            dashboard: true,
            jobs: { enabled: false, subPages: {} },
            om: { enabled: false, subPages: {} },
            approvals: { enabled: false, subPages: {} },
            customer: { enabled: false, subPages: {} },
            vendors: { enabled: false, subPages: {} },
            labour: { enabled: false, subPages: {} },
            supplier: { enabled: false, subPages: {} },
            inventory: { enabled: false, subPages: {} },
            accounts: { enabled: false, subPages: {} },
            summary: { enabled: false, subPages: {} },
            dailyTasks: false,
            settings: { enabled: true, subPages: { general: true, myProfile: true, security: true, about: true } }
          });
        }
      } finally {
        clearTimeout(timeoutId);
        console.log('✅ Page access loading complete');
        if (!cancelled) setLoading(false);
      }
    };

    loadPageAccess();
    return () => {
      cancelled = true;
    };
  }, [user?.id, profile?.role, profile?.roleId, JSON.stringify(profile?.permissions || [])]);

  /**
   * Check if user has access to a specific page
   * @param {string} pageKey - The page key (e.g., 'dashboard', 'jobs', 'customer')
   * @param {string} subPageKey - Optional subpage key (e.g., 'vehicleInspection', 'leads')
   * @returns {boolean} - Whether user has access
   */
  const hasAccess = (pageKey, subPageKey = null) => {
    // Super Admin has god-mode access to everything - no database checks needed
    if (
      user?.id === 'super-admin-sheddy-001' ||
      user?.email === 'Shahidmultaniii' ||
      user?.email === 'admin@malwatrolley.com' ||
      user?.email === 'malwatrolley@gmail.com' ||
      profile?.role === 'Super Admin'
    ) {
      return true;
    }

    if (!pageAccess) return false;

    const page = pageAccess[pageKey];
    
    // Simple boolean page (like dashboard, summary, dailyTasks)
    if (typeof page === 'boolean') {
      return page;
    }
    
    // Page with subpages
    if (page && typeof page === 'object') {
      // If checking subpage access
      if (subPageKey) {
        return page.subPages?.[subPageKey] || false;
      }
      // If checking main page access
      return page.enabled || false;
    }
    
    return false;
  };

  /**
   * Get all accessible subpages for a module
   * @param {string} pageKey - The page key (e.g., 'jobs', 'customer')
   * @returns {object} - Object with subpage keys and their access status
   */
  const getSubPages = (pageKey) => {
    // Super Admin has god-mode access to all subpages
    if (user?.id === 'super-admin-sheddy-001' || user?.email === 'Shahidmultaniii') {
      // Return full access for all possible subpages
      return {
        inspectionStep: true,
        estimateStep: true,
        jobSheetStep: true,
        chalanStep: true,
        invoiceStep: true,
        overall: true,
        waitingApproval: true,
        holdForMaterial: true,
        workInProgress: true,
        completed: true,
        parkingStatus: true,
        incentiveReport: true,
        inbox: true,
        request: true,
        sent: true,
        history: true,
        customerDetailsTab: true,
        customerLedgerTab: true,
        leadsTab: true,
        vendorDetailsTab: true,
        vendorLedgerTab: true,
        labourDetailsTab: true,
        labourLedgerTab: true,
        labourLedgerView: true,
        supplierDetailsTab: true,
        supplierLedgerTab: true,
        stockTab: true,
        categoryManager: true,
        stockMovements: true,
        purchase: true,
        voucher: true,
        otherExpenses: true,
        invoice: true,
        challan: true,
        sellchallan: true,
        cashReceipt: true,
        gstledger: true,
        incentiveSummary: true,
        penaltyCard: true,
        summaryDashboard: true
      };
    }

    if (!pageAccess) return {};
    
    const page = pageAccess[pageKey];
    if (page && typeof page === 'object' && page.subPages) {
      return page.subPages;
    }
    
    return {};
  };

  return {
    pageAccess,
    hasAccess,
    getSubPages,
    loading
  };
};
