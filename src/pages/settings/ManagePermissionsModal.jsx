import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Shield,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  CheckCircle2,
  XCircle,
  Save,
  RotateCcw,
  Lock,
  Search,
  Copy,
  LayoutGrid,
  Sparkles,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { toast } from 'sonner';
import { dbOperations } from '@/lib/db';
import { useAuthStore } from '@/store/authManagementStore';
import {
  loadRolesFromServerOrLocal,
  loadPermissionsFromServerOrLocal,
  saveRoleRecord,
  deleteRoleRecord,
  savePermissionRecord,
  deletePermissionRecord,
  buildPermissionMap,
} from '@/utils/rolesPermissionsApi';
import { isApiModeEnabled } from '@/api/client';
import { updateEntity } from '@/api/resources';
import {
  invalidateRoleAccessCache,
  codesFromPermissionRows,
  pageAccessFromPermissionRows,
} from '@/utils/roleModuleAccess';
import {
  MODULE_PAGE_TABS,
  LEGACY_CRUD_ACTIONS,
  MODULE_COLOR_CLASSES,
  totalPageTabCount,
} from '@/utils/modulePageTabs';

/**
 * Manage Permissions — draft edits locally, Apply persists to MySQL + syncs users.
 */
const ManagePermissionsModal = ({ isOpen, onClose }) => {
  const { user: currentUser, profile: currentProfile } = useAuthStore();
  const [roles, setRoles] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [baselineMap, setBaselineMap] = useState({});
  const [permRows, setPermRows] = useState([]);
  const [draftMap, setDraftMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [isAddingRole, setIsAddingRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [editingRoleId, setEditingRoleId] = useState(null);
  const [editingRoleName, setEditingRoleName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState('all'); // all | pages | capability
  const loadedRef = useRef(false);

  const canManagePermissions =
    currentProfile?.role === 'Super Admin' ||
    currentProfile?.role === 'Admin' ||
    currentProfile?.role === 'Director' ||
    currentUser?.role === 'Super Admin' ||
    currentUser?.email === 'admin@malwatrolley.com' ||
    currentUser?.id === 'super-admin-sheddy-001';

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) || null,
    [roles, selectedRoleId]
  );

  const normalizeMap = (map) => {
    const out = {};
    for (const [roleId, modules] of Object.entries(map || {})) {
      out[roleId] = {};
      for (const [modId, actions] of Object.entries(modules || {})) {
        const tabs = (actions || [])
          .map(String)
          .filter((a) => a && !LEGACY_CRUD_ACTIONS.has(a.toUpperCase()) && a !== 'VIEW');
        const raw = actions || [];
        const hasLegacy = raw.some((a) => LEGACY_CRUD_ACTIONS.has(String(a).toUpperCase()));
        const hasView = raw.includes('VIEW');
        const mod = MODULE_PAGE_TABS.find((m) => m.id === modId);
        if ((hasLegacy || hasView) && mod) {
          out[roleId][modId] = mod.tabs.map((t) => t.id);
        } else {
          out[roleId][modId] = [...new Set(tabs)];
        }
      }
    }
    return out;
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rolesData, permissionsData] = await Promise.all([
        loadRolesFromServerOrLocal(),
        loadPermissionsFromServerOrLocal(),
      ]);
      setRoles(rolesData || []);
      setPermRows(permissionsData || []);
      const rawMap = buildPermissionMap(permissionsData);
      const normalized = normalizeMap(rawMap);
      setBaselineMap(normalized);
      setDraftMap(JSON.parse(JSON.stringify(normalized)));
      setSelectedRoleId((prev) => {
        if (prev && (rolesData || []).some((r) => r.id === prev)) return prev;
        return (rolesData || [])[0]?.id || null;
      });
      loadedRef.current = true;
    } catch (error) {
      console.error('Error loading roles:', error);
      toast.error('Failed to load roles from database');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      loadedRef.current = false;
      return;
    }
    if (!canManagePermissions) {
      toast.error('You do not have permission to manage permissions');
      onClose();
      return;
    }
    loadAll();
  }, [isOpen, canManagePermissions, loadAll, onClose]);

  const roleTabList = (roleId, moduleId) => draftMap[roleId]?.[moduleId] || [];

  const isTabGranted = (roleId, moduleId, tabId) =>
    roleTabList(roleId, moduleId).includes(tabId);

  const isDirty = useMemo(() => {
    if (!selectedRoleId) return false;
    const draft = draftMap[selectedRoleId] || {};
    const base = baselineMap[selectedRoleId] || {};
    const modIds = new Set([...Object.keys(draft), ...Object.keys(base)]);
    for (const modId of modIds) {
      const a = [...(draft[modId] || [])].sort().join(',');
      const b = [...(base[modId] || [])].sort().join(',');
      if (a !== b) return true;
    }
    return false;
  }, [selectedRoleId, draftMap, baselineMap]);

  const patchDraftTab = (roleId, moduleId, tabId, grant) => {
    setDraftMap((prev) => {
      const next = { ...prev };
      const role = { ...(next[roleId] || {}) };
      const list = [...(role[moduleId] || [])];
      const idx = list.indexOf(tabId);
      if (grant && idx < 0) list.push(tabId);
      if (!grant && idx >= 0) list.splice(idx, 1);
      role[moduleId] = list;
      next[roleId] = role;
      return next;
    });
  };

  const handleToggleTab = (moduleId, tabId) => {
    if (!selectedRole || !canManagePermissions || applying) return;
    const roleId = selectedRole.id;
    const on = isTabGranted(roleId, moduleId, tabId);
    patchDraftTab(roleId, moduleId, tabId, !on);
  };

  const handleGrantAllModule = (moduleId) => {
    if (!selectedRole || applying) return;
    const roleId = selectedRole.id;
    const mod = MODULE_PAGE_TABS.find((m) => m.id === moduleId);
    if (!mod) return;
    setDraftMap((prev) => {
      const next = { ...prev };
      const role = { ...(next[roleId] || {}) };
      role[moduleId] = mod.tabs.map((t) => t.id);
      next[roleId] = role;
      return next;
    });
  };

  const handleClearModule = (moduleId) => {
    if (!selectedRole || applying) return;
    const roleId = selectedRole.id;
    setDraftMap((prev) => {
      const next = { ...prev };
      const role = { ...(next[roleId] || {}) };
      role[moduleId] = [];
      next[roleId] = role;
      return next;
    });
  };

  const handleGrantAllVisible = () => {
    if (!selectedRole || applying) return;
    const roleId = selectedRole.id;
    setDraftMap((prev) => {
      const next = { ...prev };
      const role = { ...(next[roleId] || {}) };
      for (const mod of filteredModules) {
        role[mod.id] = mod.tabs.map((t) => t.id);
      }
      next[roleId] = role;
      return next;
    });
  };

  const handleDiscard = () => {
    if (!selectedRoleId) return;
    setDraftMap((prev) => ({
      ...prev,
      [selectedRoleId]: JSON.parse(JSON.stringify(baselineMap[selectedRoleId] || {})),
    }));
    toast.message('Changes discarded');
  };

  const selectRole = (roleId) => {
    if (roleId === selectedRoleId) return;
    if (isDirty) {
      const ok = window.confirm(
        'Unsaved permission changes will be lost. Switch role anyway?\n\nClick Cancel, then Apply to save first.'
      );
      if (!ok) return;
      setDraftMap((prev) => ({
        ...prev,
        [selectedRoleId]: JSON.parse(JSON.stringify(baselineMap[selectedRoleId] || {})),
      }));
    }
    setSelectedRoleId(roleId);
  };

  const handleApply = async () => {
    if (!selectedRole || !canManagePermissions) return;
    if (!isDirty) {
      toast.message('No changes to apply');
      return;
    }
    const roleId = selectedRole.id;
    const roleName = selectedRole.name;
    setApplying(true);
    try {
      const desired = draftMap[roleId] || {};
      const existingRows = permRows.filter((p) => p.roleId === roleId);

      for (const row of existingRows) {
        await deletePermissionRecord(row.id);
      }

      const created = [];
      for (const mod of MODULE_PAGE_TABS) {
        const tabs = desired[mod.id] || [];
        for (const tabId of tabs) {
          const id =
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 36);
          const row = {
            id,
            roleId,
            resource: mod.id,
            module: mod.id,
            action: tabId,
            page_tab: tabId,
            granted: 1,
          };
          await savePermissionRecord(row);
          created.push(row);
        }
      }

      const otherRows = permRows.filter((p) => p.roleId !== roleId);
      const nextRows = [...otherRows, ...created];
      setPermRows(nextRows);
      const nextBaseline = {
        ...baselineMap,
        [roleId]: JSON.parse(JSON.stringify(desired)),
      };
      setBaselineMap(nextBaseline);
      setDraftMap((prev) => ({
        ...prev,
        [roleId]: JSON.parse(JSON.stringify(desired)),
      }));

      invalidateRoleAccessCache();

      const codes = codesFromPermissionRows(created);
      const pageAccess = pageAccessFromPermissionRows(created);
      const allProfiles = (await dbOperations.getAll('profiles')) || [];
      const matched = allProfiles.filter(
        (p) =>
          p.roleId === roleId ||
          String(p.role || '').trim().toLowerCase() === String(roleName || '').trim().toLowerCase()
      );
      for (const profile of matched) {
        const nextProfile = {
          ...profile,
          permissions: codes,
          roleId,
          updated_at: new Date().toISOString(),
        };
        try {
          if (isApiModeEnabled()) await updateEntity('profiles', profile.id, nextProfile);
        } catch {
          /* best effort */
        }
        try {
          await dbOperations.put('profiles', nextProfile);
        } catch {
          /* ignore */
        }
        const visibility = {
          id: `visibility_${profile.id || profile.userId}`,
          userId: profile.id || profile.userId,
          pageAccess,
          updated_at: new Date().toISOString(),
        };
        try {
          await dbOperations.put('user_page_visibility', visibility);
        } catch {
          /* ignore */
        }
      }

      if (matched.length) {
        toast.success(
          `Applied for ${roleName} — ${created.length} grant(s), ${matched.length} user(s) synced`
        );
      } else {
        toast.warning(
          `Saved ${roleName} grants (${created.length}), but 0 users are assigned this role. Open User Management and set the user's role to "${roleName}", then Apply again (or ask them to re-login after assignment).`
        );
      }
    } catch (error) {
      console.error(error);
      toast.error(error?.message || 'Failed to apply permissions');
      await loadAll();
    } finally {
      setApplying(false);
    }
  };

  const uniqueCopyName = (baseName) => {
    const existing = new Set(roles.map((r) => String(r.name || '').trim().toLowerCase()));
    let name = `${baseName} (Copy)`;
    if (!existing.has(name.toLowerCase())) return name;
    for (let i = 2; i < 100; i += 1) {
      name = `${baseName} (Copy ${i})`;
      if (!existing.has(name.toLowerCase())) return name;
    }
    return `${baseName} (Copy ${Date.now().toString(36)})`;
  };

  const handleCreateRole = async () => {
    if (!newRoleName.trim()) {
      toast.error('Please enter a role name');
      return;
    }
    try {
      await saveRoleRecord({
        id: `role_${Date.now()}`.slice(0, 36),
        name: newRoleName.trim(),
        createdAt: new Date().toISOString(),
        status: 'active',
      });
      toast.success('Role created');
      setNewRoleName('');
      setIsAddingRole(false);
      await loadAll();
    } catch (error) {
      toast.error(error?.message || 'Failed to create role');
    }
  };

  const handleDeleteRole = async (roleId) => {
    const roleToDelete = roles.find((r) => r.id === roleId);
    if (['Super Admin', 'Admin'].includes(roleToDelete?.name)) {
      toast.error('Cannot delete system roles');
      return;
    }
    if (!confirm(`Delete role "${roleToDelete?.name}"?`)) return;
    try {
      setLoading(true);
      const allProfiles = await dbOperations.getAll('profiles');
      const roleNameLc = String(roleToDelete?.name || '')
        .trim()
        .toLowerCase();
      const usersWithRole = (allProfiles || []).filter((p) => {
        if (!p || p.deleted_at || p.deletedAt) return false;
        if (p.roleId === roleId) return true;
        return String(p.role || '').trim().toLowerCase() === roleNameLc;
      });
      if (usersWithRole.length > 0) {
        const names = usersWithRole
          .slice(0, 3)
          .map((p) => p.name || p.email || p.id)
          .join(', ');
        toast.error(
          `Cannot delete: ${usersWithRole.length} user(s) still on "${roleToDelete?.name}" (${names}). Reassign them in User Management first.`
        );
        return;
      }
      for (const perm of permRows.filter((p) => p.roleId === roleId)) {
        await deletePermissionRecord(perm.id);
      }
      await deleteRoleRecord(roleId);
      invalidateRoleAccessCache();
      toast.success('Role deleted');
      if (selectedRoleId === roleId) setSelectedRoleId(null);
      await loadAll();
    } catch (error) {
      toast.error(error?.message || 'Failed to delete role');
      await loadAll();
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicateRole = async (roleId) => {
    try {
      const roleToDuplicate = roles.find((r) => r.id === roleId);
      if (!roleToDuplicate) return;
      const copyName = uniqueCopyName(roleToDuplicate.name);
      const newRoleId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `role_${Date.now()}`.slice(0, 36);
      await saveRoleRecord({
        id: newRoleId,
        name: copyName,
        createdAt: new Date().toISOString(),
        status: 'active',
      });
      const sourceTabs = draftMap[roleId] || baselineMap[roleId] || {};
      for (const mod of MODULE_PAGE_TABS) {
        for (const tabId of sourceTabs[mod.id] || []) {
          const id =
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 36);
          await savePermissionRecord({
            id,
            roleId: newRoleId,
            resource: mod.id,
            module: mod.id,
            action: tabId,
            page_tab: tabId,
            granted: 1,
          });
        }
      }
      toast.success(`Duplicated as "${copyName}"`);
      await loadAll();
    } catch (error) {
      toast.error(error?.message || 'Failed to duplicate role');
    }
  };

  const handleEditRole = async (roleId, newName) => {
    if (!newName.trim()) return;
    const roleToEdit = roles.find((r) => r.id === roleId);
    if (['Super Admin', 'Admin'].includes(roleToEdit?.name)) {
      toast.error('Cannot rename system roles');
      setEditingRoleId(null);
      return;
    }
    try {
      await saveRoleRecord(
        { ...roleToEdit, name: newName.trim(), updated_at: new Date().toISOString() },
        { isUpdate: true }
      );
      const allProfiles = (await dbOperations.getAll('profiles')) || [];
      for (const profile of allProfiles.filter((p) => p.role === roleToEdit.name)) {
        const next = { ...profile, role: newName.trim() };
        try {
          if (isApiModeEnabled()) await updateEntity('profiles', profile.id, next);
        } catch {
          /* optional */
        }
        await dbOperations.put('profiles', next);
      }
      toast.success('Role renamed');
      setEditingRoleId(null);
      await loadAll();
    } catch (error) {
      toast.error(error?.message || 'Failed to rename');
    }
  };

  const getStats = (roleId) => {
    let granted = 0;
    for (const mod of MODULE_PAGE_TABS) {
      for (const tab of mod.tabs) {
        if (isTabGranted(roleId, mod.id, tab.id)) granted += 1;
      }
    }
    const total = totalPageTabCount();
    return {
      granted,
      total,
      pct: total ? Math.round((granted / total) * 100) : 0,
    };
  };

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MODULE_PAGE_TABS.filter((m) => {
      if (filterKind === 'pages' && m.kind === 'capability') return false;
      if (filterKind === 'capability' && m.kind !== 'capability') return false;
      if (!q) return true;
      if (m.name.toLowerCase().includes(q)) return true;
      if ((m.description || '').toLowerCase().includes(q)) return true;
      return m.tabs.some((t) => t.label.toLowerCase().includes(q));
    });
  }, [searchQuery, filterKind]);

  const selectedStats = selectedRoleId ? getStats(selectedRoleId) : null;

  const handleClose = () => {
    if (isDirty) {
      const ok = window.confirm('You have unsaved permission changes. Close without applying?');
      if (!ok) return;
    }
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Manage Permissions & Roles" size="3xl">
      <div className="flex h-[min(720px,82vh)] gap-0 -mx-1">
        {/* Roles rail */}
        <aside className="w-[30%] min-w-[220px] max-w-[280px] border-r border-slate-200 dark:border-slate-700 bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900 rounded-l-xl flex flex-col">
          <div className="px-3 pt-3 pb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-brand-red/10 text-brand-red">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-tight">Roles</h3>
                <p className="text-[10px] text-slate-500">{roles.length} defined</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsAddingRole(true)}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-brand-red text-white shadow-sm hover:brightness-110"
              title="Add role"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {isAddingRole && (
            <div className="mx-3 mb-2 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1.5">
              <input
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="New role name"
                className="w-full p-2 text-sm border rounded-lg dark:bg-slate-800 dark:border-slate-600"
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && handleCreateRole()}
              />
              <div className="flex gap-1">
                <Button size="sm" onClick={handleCreateRole} className="flex-1 bg-emerald-600 text-white">
                  <Check className="w-3.5 h-3.5" />
                </Button>
                <Button size="sm" onClick={() => setIsAddingRole(false)} className="flex-1" variant="secondary">
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1.5">
            {loading && !roles.length ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading…</div>
            ) : (
              roles.map((role) => {
                const stats = getStats(role.id);
                const isSystem = ['Super Admin', 'Admin'].includes(role.name);
                const active = selectedRoleId === role.id;
                return (
                  <div
                    key={role.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => selectRole(role.id)}
                    onKeyDown={(e) => e.key === 'Enter' && selectRole(role.id)}
                    className={`group p-2.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-brand-red bg-white dark:bg-slate-900 shadow-md ring-1 ring-brand-red/30'
                        : 'border-transparent hover:border-slate-200 hover:bg-white/80 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    {editingRoleId === role.id ? (
                      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          className="flex-1 text-sm border rounded-lg px-2 dark:bg-slate-800"
                          value={editingRoleName}
                          onChange={(e) => setEditingRoleName(e.target.value)}
                          autoFocus
                        />
                        <button type="button" onClick={() => handleEditRole(role.id, editingRoleName)}>
                          <Check className="w-4 h-4 text-emerald-600" />
                        </button>
                        <button type="button" onClick={() => setEditingRoleId(null)}>
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-1">
                          <span className="font-semibold text-sm text-slate-900 dark:text-white break-words min-w-0 flex-1 leading-snug">
                            {role.name || role.role_name || role.id}
                          </span>
                          {!isSystem && (
                            <div
                              className="flex gap-0.5 shrink-0 opacity-70 group-hover:opacity-100"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Rename"
                                onClick={() => {
                                  setEditingRoleId(role.id);
                                  setEditingRoleName(role.name);
                                }}
                              >
                                <Edit2 className="w-3 h-3 text-sky-600" />
                              </button>
                              <button
                                type="button"
                                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Duplicate"
                                onClick={() => handleDuplicateRole(role.id)}
                              >
                                <Copy className="w-3 h-3 text-emerald-600" />
                              </button>
                              <button
                                type="button"
                                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Delete"
                                onClick={() => handleDeleteRole(role.id)}
                              >
                                <Trash2 className="w-3 h-3 text-red-600" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                          <span>
                            {stats.granted}/{stats.total} · {stats.pct}%
                            {active && isDirty ? (
                              <span className="ml-1 text-amber-600 font-semibold">unsaved</span>
                            ) : null}
                          </span>
                          {isSystem ? (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-[9px] font-bold uppercase tracking-wide">
                              system
                            </span>
                          ) : null}
                        </div>
                        <div className="h-1.5 mt-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-brand-red to-orange-500 transition-all"
                            style={{ width: `${stats.pct}%` }}
                          />
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Grants panel */}
        <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-950 rounded-r-xl">
          {selectedRole ? (
            <>
              <header className="px-4 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {selectedRole.name}
                      </h2>
                      {isDirty ? (
                        <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                          Draft
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                          Synced
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Toggle pages & capabilities, then <strong>Apply</strong>
                      {selectedStats
                        ? ` · ${selectedStats.granted}/${selectedStats.total} grants`
                        : ''}
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search modules…"
                      className="text-sm border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-3 py-2 dark:bg-slate-900 w-48 focus:outline-none focus:ring-2 focus:ring-brand-red/30"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { id: 'all', label: 'All', icon: LayoutGrid },
                    { id: 'pages', label: 'Pages', icon: Sparkles },
                    { id: 'capability', label: 'Capabilities', icon: Lock },
                  ].map((chip) => {
                    const Icon = chip.icon;
                    const on = filterKind === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setFilterKind(chip.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          on
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                            : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {chip.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={applying}
                    onClick={handleGrantAllVisible}
                    className="ml-auto text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800"
                  >
                    Grant visible
                  </button>
                </div>
              </header>

              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                {filteredModules.length === 0 ? (
                  <div className="py-16 text-center text-sm text-slate-500">No modules match</div>
                ) : (
                  filteredModules.map((mod) => {
                    const grantedCount = mod.tabs.filter((t) =>
                      isTabGranted(selectedRole.id, mod.id, t.id)
                    ).length;
                    const isCap = mod.kind === 'capability';
                    const dot = MODULE_COLOR_CLASSES[mod.color] || 'bg-slate-500';
                    return (
                      <div
                        key={mod.id}
                        className={`rounded-2xl border p-3.5 ${
                          isCap
                            ? 'border-slate-300 bg-gradient-to-br from-slate-50 via-white to-slate-100 dark:from-slate-900 dark:via-slate-950 dark:to-slate-900 dark:border-slate-600'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${dot}`} />
                              <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                                {mod.name}
                              </h3>
                              {isCap ? (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900">
                                  <Lock className="w-2.5 h-2.5" /> Capability
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 pl-[18px]">
                              {mod.description || `${grantedCount}/${mod.tabs.length} pages`}
                              {!mod.description
                                ? ''
                                : ` · ${grantedCount}/${mod.tabs.length} on`}
                            </p>
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleGrantAllModule(mod.id)}
                              disabled={applying}
                              className="text-[10px] font-bold px-2 py-1 rounded-lg bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
                            >
                              All
                            </button>
                            <button
                              type="button"
                              onClick={() => handleClearModule(mod.id)}
                              disabled={applying}
                              className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {mod.tabs.map((tab) => {
                            const on = isTabGranted(selectedRole.id, mod.id, tab.id);
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                disabled={applying}
                                title={tab.hint || tab.label}
                                onClick={() => handleToggleTab(mod.id, tab.id)}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all touch-manipulation ${
                                  on
                                    ? isCap
                                      ? 'bg-slate-800 border-slate-800 text-white shadow-sm dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                                      : 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-sm dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-600'
                                    : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300 dark:bg-slate-950 dark:border-slate-700 dark:hover:border-slate-500'
                                }`}
                              >
                                {on ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5 shrink-0 opacity-60" />
                                )}
                                <span className="text-left leading-tight">
                                  {tab.label}
                                  {tab.hint ? (
                                    <span className="block text-[9px] font-normal opacity-70 mt-0.5">
                                      {tab.hint}
                                    </span>
                                  ) : null}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <footer className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap bg-slate-50/80 dark:bg-slate-900/50 rounded-br-xl">
                <p className="text-[11px] text-slate-500 max-w-[55%]">
                  Local draft until Apply. Users on this role sync after save. Data Lock controls
                  account month freeze on ledgers.
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!isDirty || applying}
                    onClick={handleDiscard}
                    className="inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isDirty || applying}
                    onClick={handleApply}
                    className="bg-brand-red text-white inline-flex items-center gap-1.5 min-w-[7.5rem] justify-center shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {applying ? 'Applying…' : 'Apply'}
                  </Button>
                </div>
              </footer>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
              Select a role to edit grants
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
};

export default ManagePermissionsModal;
