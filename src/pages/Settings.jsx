import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Code2 } from "lucide-react";
import { toast } from "sonner";
import TabbedPage from "@/components/TabbedPage";
import UserManagementTab from "./settings/UserManagementTab";
import BranchManagementTab from "./settings/BranchManagementTab";
import GeneralSettingsTab from "./settings/GeneralSettingsTab";
import MyProfileTab from "./settings/MyProfileTab";
import RateListMemoryTab from "./settings/RateListMemoryTab";
import SecuritySettingsTab from "./settings/SecuritySettingsTab";
import AuditLogsTab from "./settings/AuditLogsTab";
import AboutTab from "./settings/AboutTab";
import CompanyMasterTab from "./settings/CompanyMasterTab";
import WhatsAppExtensionTab from "./settings/WhatsAppExtensionTab";
import BugReportsTab from "./settings/BugReportsTab";
import EtimeofficeTab from "./settings/EtimeofficeTab";
import AdminPasswordModal from "@/components/AdminPasswordModal";
import useAuthManagementStore, { useAuthStore } from "@/store/authManagementStore";
import { usePageAccess } from "@/hooks/usePageAccess";
import { dbOperations } from "@/lib/db";

const DEV_ONLY_TABS = new Set(["whatsapp", "audit", "bugreports"]);
const DEV_UNLOCK_PRESSES = 3;
const DEV_UNLOCK_WINDOW_MS = 3000;

const allTabs = [
  { id: "general", label: "General", component: GeneralSettingsTab, settingsKey: "general" },
  { id: "myprofile", label: "My Profile", component: MyProfileTab, settingsKey: "myProfile" },
  { id: "company", label: "Company Master", component: CompanyMasterTab, settingsKey: "companyMaster" },
  { id: "ratelist", label: "Memory", component: RateListMemoryTab, settingsKey: "rateListMemory" },
  { id: "users", label: "User Management", component: UserManagementTab, settingsKey: "userManagement" },
  { id: "branches", label: "Branch Management", component: BranchManagementTab, settingsKey: "userManagement", superAdminOnly: true },
  { id: "security", label: "Security", component: SecuritySettingsTab, settingsKey: "security" },
  { id: "whatsapp", label: "WhatsApp Extension", component: WhatsAppExtensionTab, settingsKey: "whatsappExtension", adminVisible: true },
  { id: "etimeoffice", label: "Attendance Machine", component: EtimeofficeTab, settingsKey: "etimeoffice", adminVisible: true },
  { id: "audit", label: "Audit Logs", component: AuditLogsTab, settingsKey: "auditLogs", directorOnly: true },
  { id: "bugreports", label: "Bug Reports", component: BugReportsTab, settingsKey: "bugReports", adminOnly: true },
  { id: "about", label: "About", component: AboutTab, settingsKey: "about" },
];

/**
 * Chrome reserves Ctrl+Shift+D for "Bookmark all tabs" and cannot be overridden.
 * Use Ctrl+Alt+Shift+D (close to the original), plus Settings-title click x3 (Android-style).
 */
function isDevUnlockKeyCombo(event) {
  const key = event.key;
  if (key !== "D" && key !== "d") return false;
  // Preferred: Ctrl+Alt+Shift+D (works in Chrome)
  if (event.ctrlKey && event.altKey && event.shiftKey && !event.metaKey) return true;
  // Legacy attempt: Ctrl+Shift+D (may still fire toast if browser allows)
  if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey) return true;
  return false;
}

const Settings = () => {
  const { user, profile } = useAuthStore();
  const unlockDeveloperMode = useAuthManagementStore((s) => s.unlockDeveloperMode);
  const setDeveloperMode = useAuthManagementStore((s) => s.setDeveloperMode);
  const { hasAccess, loading: pageAccessLoading } = usePageAccess();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isVerified, setIsVerified] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [loading, setLoading] = useState(true);

  const pressCountRef = useRef(0);
  const pressTimerRef = useRef(null);

  const developerModeUnlocked = !!user?.preferences?.developerModeUnlocked;
  const developerMode = !!user?.preferences?.developerMode;

  useEffect(() => {
    checkUserRole();
  }, [user, profile]);

  const checkUserRole = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    try {
      let role = profile?.role || user.role || "Accountant";

      if (user.id) {
        const dbProfile = await dbOperations.getById("profiles", user.id);
        if (dbProfile?.role) {
          role = dbProfile.role;
        }
      }

      setUserRole(role);

      if (role === "Director") {
        setShowPasswordModal(true);
      } else {
        setIsVerified(true);
      }

      setLoading(false);
    } catch (error) {
      console.error("Error checking user role:", error);
      setUserRole(profile?.role || user.role || "Accountant");
      setIsVerified(true);
      setLoading(false);
    }
  };

  const handlePasswordSuccess = () => {
    setIsVerified(true);
    setShowPasswordModal(false);
  };

  const handlePasswordCancel = () => {
    navigate("/dashboard");
  };

  const registerUnlockPress = useCallback(async () => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
    }
    pressTimerRef.current = setTimeout(() => {
      pressCountRef.current = 0;
      pressTimerRef.current = null;
    }, DEV_UNLOCK_WINDOW_MS);

    if (developerModeUnlocked) {
      toast.message("Developer Mode is already unlocked");
      return;
    }

    pressCountRef.current += 1;
    const count = pressCountRef.current;
    const remaining = DEV_UNLOCK_PRESSES - count;

    if (remaining > 0) {
      toast.message(
        `You are becoming a developer — ${remaining} time${remaining === 1 ? "" : "s"} left`
      );
      return;
    }

    pressCountRef.current = 0;
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }

    await unlockDeveloperMode();
    toast.success("You are now a developer!");
  }, [developerModeUnlocked, unlockDeveloperMode]);

  const handleDevShortcut = useCallback(
    (event) => {
      if (!isDevUnlockKeyCombo(event)) return;

      // Always try to stop browser default (Bookmark all tabs on Ctrl+Shift+D).
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === "function") {
        event.stopImmediatePropagation();
      }

      // Plain Ctrl+Shift+D is owned by Chrome — tell user the working combo.
      if (event.ctrlKey && event.shiftKey && !event.altKey) {
        toast.message("Chrome blocks Ctrl+Shift+D. Use Ctrl+Alt+Shift+D — or click Settings title 3 times.");
        return;
      }

      void registerUnlockPress();
    },
    [registerUnlockPress]
  );

  useEffect(() => {
    // Capture phase so we run before other handlers (still cannot override Chrome bookmarks).
    window.addEventListener("keydown", handleDevShortcut, true);
    return () => {
      window.removeEventListener("keydown", handleDevShortcut, true);
      if (pressTimerRef.current) {
        clearTimeout(pressTimerRef.current);
      }
    };
  }, [handleDevShortcut]);

  const isSuperAdmin =
    userRole === "Super Admin" ||
    userRole === "Director" ||
    user?.email === "admin@malwatrolley.com" ||
    user?.email === "malwatrolley@gmail.com";

  const availableTabs = useMemo(() => {
    if (!userRole) return [];
    return allTabs.filter((tab) => {
      // Developer Mode OFF → these tab names must not appear at all
      if (DEV_ONLY_TABS.has(tab.id) && !developerMode) {
        return false;
      }
      if (tab.directorOnly) {
        return userRole === "Director" || userRole === "Super Admin";
      }
      if (tab.adminOnly && !isSuperAdmin) {
        return false;
      }
      if (tab.superAdminOnly && !isSuperAdmin) {
        return false;
      }
      if (tab.settingsKey === "userManagement" && !isSuperAdmin) {
        return false;
      }
      if (tab.adminVisible && isSuperAdmin) {
        return true;
      }
      if (tab.settingsKey) {
        return hasAccess("settings", tab.settingsKey);
      }
      return true;
    });
  }, [userRole, developerMode, isSuperAdmin, hasAccess]);

  useEffect(() => {
    const activeTabParam = searchParams.get("tab");
    if (
      activeTabParam &&
      DEV_ONLY_TABS.has(activeTabParam) &&
      !developerMode &&
      availableTabs.length > 0
    ) {
      setSearchParams({ tab: availableTabs[0].id }, { replace: true });
    }
  }, [searchParams, developerMode, availableTabs, setSearchParams]);

  if (loading || pageAccessLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600"></div>
      </div>
    );
  }

  if (userRole === "Director" && !isVerified) {
    return (
      <AdminPasswordModal
        isOpen={showPasswordModal}
        onSuccess={handlePasswordSuccess}
        onCancel={handlePasswordCancel}
      />
    );
  }

  const headerActions = developerModeUnlocked ? (
    <label className="flex items-center gap-3 px-3 py-2 rounded-xl bg-gradient-to-br from-slate-50 to-zinc-100 dark:from-slate-900/40 dark:to-zinc-900/40 border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
      <div className="flex items-center gap-2">
        <div className="p-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800">
          <Code2 size={16} className="text-slate-700 dark:text-slate-200" />
        </div>
        <div className="leading-tight">
          <span className="font-semibold text-sm text-gray-900 dark:text-gray-100 block">
            Developer Mode
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-400">
            Show advanced Settings tabs
          </span>
        </div>
      </div>
      <input
        type="checkbox"
        checked={developerMode}
        onChange={(e) => {
          const enabled = e.target.checked;
          void setDeveloperMode(enabled);
          toast.success(enabled ? "Developer Mode enabled" : "Developer Mode disabled");
        }}
        className="w-5 h-5 rounded-lg text-orange-600 focus:ring-2 focus:ring-orange-500 cursor-pointer"
      />
    </label>
  ) : null;

  return (
    <TabbedPage
      tabs={availableTabs}
      title="Settings"
      headerActions={headerActions}
      onTitleClick={() => {
        void registerUnlockPress();
      }}
    />
  );
};

export default Settings;
