import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Plus,
  Pause,
  Play,
  Pencil,
  Trash2,
  KeyRound,
  RefreshCw,
  MapPin,
  Phone,
  Search,
  Eye,
  EyeOff,
} from 'lucide-react';
import { toast } from 'sonner';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { useAuthStore, useUserManagementStore } from '@/store/authManagementStore';
import { dbOperations } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';
import { isApiModeEnabled } from '@/api/client';
import { isOnline } from '@/utils/networkStatus';
import { apiCreateManagedUser, apiUpdateManagedUser } from '@/api/auth';
import { getAccessForRole } from '@/utils/roleModuleAccess';

const emptyBranchForm = () => ({
  name: '',
  code: '',
  status: 'active',
  address: '',
  city: '',
  phone: '',
  email: '',
  manager_name: '',
});

const emptyCredForm = () => ({
  username: '',
  password: '',
  confirmPassword: '',
  name: '',
  role: 'Manager',
});

const newId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `br_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

async function hashPasswordLocal(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Super Admin — Branch Management
 * Add / edit / pause / start branches + set branch login ID & password.
 */
export default function BranchManagementTab() {
  const { user } = useAuthStore();
  const {
    branches,
    fetchBranches,
    addBranch,
    updateBranch,
    deleteBranch,
  } = useUserManagementStore();

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [credOpen, setCredOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [credBranch, setCredBranch] = useState(null);
  const [form, setForm] = useState(emptyBranchForm);
  const [credForm, setCredForm] = useState(emptyCredForm);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [branchUsers, setBranchUsers] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await fetchBranches();
      const profiles = (await dbOperations.getAll('profiles')) || [];
      setBranchUsers(Array.isArray(profiles) ? profiles : []);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load branches');
    } finally {
      setLoading(false);
    }
  }, [fetchBranches]);

  useEffect(() => {
    load();
  }, [load]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = Array.isArray(branches) ? [...branches] : [];
    rows.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    if (!q) return rows;
    return rows.filter((b) =>
      [b.name, b.code, b.city, b.phone, b.email, b.manager_name, b.login_username]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [branches, search]);

  const stats = useMemo(() => {
    const all = Array.isArray(branches) ? branches : [];
    return {
      total: all.length,
      active: all.filter((b) => (b.status || 'active') === 'active').length,
      paused: all.filter((b) => b.status === 'paused').length,
    };
  }, [branches]);

  const usersForBranch = (branchId) =>
    branchUsers.filter((p) => String(p.branch_id || '') === String(branchId || ''));

  const openAdd = () => {
    setEditing(null);
    setForm(emptyBranchForm());
    setFormOpen(true);
  };

  const openEdit = (b) => {
    setEditing(b);
    setForm({
      name: b.name || '',
      code: b.code || '',
      status: b.status || 'active',
      address: b.address || '',
      city: b.city || '',
      phone: b.phone || '',
      email: b.email || '',
      manager_name: b.manager_name || '',
    });
    setFormOpen(true);
  };

  const openCreds = (b) => {
    setCredBranch(b);
    setCredForm({
      ...emptyCredForm(),
      username: b.login_username || '',
      name: b.manager_name || b.name || '',
    });
    setShowPassword(false);
    setCredOpen(true);
  };

  const saveBranch = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Branch name is required');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      if (editing) {
        await updateBranch({
          ...editing,
          ...form,
          name: form.name.trim(),
          code: (form.code || form.name).trim().toUpperCase().replace(/\s+/g, '_').slice(0, 32),
          updated_at: now,
        });
      } else {
        await addBranch({
          id: newId(),
          ...form,
          name: form.name.trim(),
          code: (form.code || form.name).trim().toUpperCase().replace(/\s+/g, '_').slice(0, 32),
          status: form.status || 'active',
          created_at: now,
          updated_at: now,
        });
      }
      setFormOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async (b) => {
    const next = (b.status || 'active') === 'paused' ? 'active' : 'paused';
    try {
      await updateBranch({
        ...b,
        status: next,
        updated_at: new Date().toISOString(),
      });
      toast.success(next === 'paused' ? `${b.name} paused` : `${b.name} started`);
      await load();
    } catch (err) {
      console.error(err);
    }
  };

  const removeBranch = async (b) => {
    if (!window.confirm(`Delete branch "${b.name}"? Users linked to it will keep accounts but lose branch link.`)) {
      return;
    }
    try {
      await deleteBranch(b.id);
      await load();
    } catch (err) {
      console.error(err);
    }
  };

  const saveCredentials = async (e) => {
    e.preventDefault();
    if (!credBranch) return;
    if (!credForm.username.trim() || !credForm.password) {
      toast.error('Login ID and password are required');
      return;
    }
    if (credForm.password !== credForm.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    if (credForm.password.length < 4) {
      toast.error('Password must be at least 4 characters');
      return;
    }

    setSaving(true);
    try {
      const username = credForm.username.trim();
      const displayName = (credForm.name || credBranch.manager_name || credBranch.name || username).trim();
      const role = credForm.role || 'Manager';
      const email = `${username}@branch.local`;
      const now = new Date().toISOString();
      let userId = credBranch.login_user_id || null;

      // Prefer existing linked user, else match by username
      if (!userId) {
        const existing = branchUsers.find(
          (p) =>
            String(p.username || '').toLowerCase() === username.toLowerCase() ||
            String(p.email || '').toLowerCase() === email.toLowerCase()
        );
        if (existing) userId = existing.id;
      }

      const roleAccess = await getAccessForRole({ roleName: role });
      const permissionCodes = roleAccess.permissionCodes || [];
      const pageAccessFromRole = roleAccess.pageAccess || {};

      if (isApiModeEnabled() && isOnline()) {
        if (userId) {
          await apiUpdateManagedUser(userId, {
            email,
            username,
            name: displayName,
            password: credForm.password,
            role,
            status: 'active',
            branch_id: credBranch.id,
          });
        } else {
          const created = await apiCreateManagedUser({
            email,
            username,
            name: displayName,
            password: credForm.password,
            role,
            status: 'active',
            branch_id: credBranch.id,
            permissions: permissionCodes,
          });
          userId = created?.user?.id || created?.profile?.id;
        }
      }

      if (!userId) {
        userId = newId();
        const hashed = await hashPasswordLocal(credForm.password);
        await dbOperations.put('users', {
          id: userId,
          email,
          username,
          password: hashed,
          name: displayName,
          role,
          status: 'active',
          branch_id: credBranch.id,
          created_at: now,
          updated_at: now,
        });
      } else if (!(isApiModeEnabled() && isOnline())) {
        const hashed = await hashPasswordLocal(credForm.password);
        const existingUser = await dbOperations.getById('users', userId);
        await dbOperations.put('users', {
          ...(existingUser || {}),
          id: userId,
          email,
          username,
          password: hashed,
          name: displayName,
          role,
          status: 'active',
          branch_id: credBranch.id,
          updated_at: now,
        });
      }

      await dbOperations.put('profiles', {
        id: userId,
        user_id: userId,
        name: displayName,
        email,
        username,
        role,
        status: 'Active',
        branch_id: credBranch.id,
        permissions: permissionCodes,
        created_at: now,
        updated_at: now,
      });

      await dbOperations.put('user_page_visibility', {
        id: 'visibility_' + userId,
        userId,
        pageAccess: pageAccessFromRole,
        created_at: now,
        updated_at: now,
      });

      await updateBranch({
        ...credBranch,
        login_username: username,
        login_user_id: userId,
        manager_name: displayName,
        updated_at: now,
      });

      try {
        broadcastDataChange('branches', 'updated', { id: credBranch.id });
        broadcastDataChange('users', 'updated', { id: userId });
      } catch {
        /* ignore */
      }

      toast.success(`Login set for ${credBranch.name}: ${username}`);
      setCredOpen(false);
      setCredBranch(null);
      await load();
    } catch (err) {
      console.error(err);
      toast.error(err?.message || 'Failed to set credentials');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-brand-red flex items-center gap-2">
            <Building2 className="h-6 w-6" />
            Branch Management
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Add branches, pause / start, and set login ID &amp; password for each branch
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button type="button" onClick={openAdd} className="bg-green-600 hover:bg-green-700">
            <Plus className="h-4 w-4 mr-2" />
            Add Branch
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4">
          <p className="text-xs text-gray-500">Total Branches</p>
          <p className="text-2xl font-bold text-blue-600">{stats.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-gray-500">Active</p>
          <p className="text-2xl font-bold text-green-600">{stats.active}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-gray-500">Paused</p>
          <p className="text-2xl font-bold text-amber-600">{stats.paused}</p>
        </Card>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search branch, code, city…"
          className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading && (
          <p className="text-sm text-gray-500 col-span-full py-8 text-center">Loading branches…</p>
        )}
        {!loading && list.length === 0 && (
          <Card className="p-8 col-span-full text-center text-gray-500 text-sm">
            No branches yet. Click <strong>Add Branch</strong> to create Khategaon, Sahil, etc.
          </Card>
        )}
        {list.map((b) => {
          const paused = (b.status || 'active') === 'paused';
          const linked = usersForBranch(b.id);
          return (
            <Card
              key={b.id}
              className={`p-5 border ${
                paused
                  ? 'border-amber-200 bg-amber-50/40 dark:bg-amber-950/10'
                  : 'border-gray-100 dark:border-gray-700'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white truncate">
                      {b.name}
                    </h3>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        paused
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {paused ? 'Paused' : 'Active'}
                    </span>
                    {b.code && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {b.code}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 space-y-1 text-xs text-gray-500">
                    {(b.city || b.address) && (
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        {[b.address, b.city].filter(Boolean).join(', ')}
                      </p>
                    )}
                    {b.phone && (
                      <p className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        {b.phone}
                      </p>
                    )}
                    {b.login_username && (
                      <p className="flex items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-300">
                        <KeyRound className="h-3.5 w-3.5 shrink-0" />
                        Login ID: {b.login_username}
                      </p>
                    )}
                    <p>
                      Linked users: <strong>{linked.length}</strong>
                      {b.manager_name ? ` · Manager: ${b.manager_name}` : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => togglePause(b)}
                  className={
                    paused
                      ? '!text-emerald-700 !border-emerald-200 hover:!bg-emerald-50'
                      : '!text-amber-700 !border-amber-200 hover:!bg-amber-50'
                  }
                >
                  {paused ? (
                    <>
                      <Play className="h-3.5 w-3.5 mr-1.5" /> Start
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5 mr-1.5" /> Pause
                    </>
                  )}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => openCreds(b)}>
                  <KeyRound className="h-3.5 w-3.5 mr-1.5" />
                  Set ID / Password
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(b)}>
                  <Pencil className="h-3.5 w-3.5 mr-1.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="!text-red-600 !border-red-200 hover:!bg-red-50"
                  onClick={() => removeBranch(b)}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  Delete
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add / Edit Branch */}
      <Modal
        isOpen={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editing ? 'Edit Branch' : 'Add Branch'}
        size="lg"
      >
        <form onSubmit={saveBranch} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-gray-600">Branch Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                placeholder="Khategaon / Sahil / Head Office"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Code</label>
              <input
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                placeholder="KHAT / SAHIL"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-gray-600">Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Email</label>
              <input
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Manager Name</label>
              <input
                value={form.manager_name}
                onChange={(e) => setForm((f) => ({ ...f, manager_name: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Update Branch' : 'Create Branch'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Set Login ID / Password */}
      <Modal
        isOpen={credOpen && !!credBranch}
        onClose={() => !saving && setCredOpen(false)}
        title={`Login for ${credBranch?.name || 'Branch'}`}
        size="md"
      >
        <form onSubmit={saveCredentials} className="space-y-3">
          <p className="text-xs text-gray-500">
            Creates / updates a branch user linked to <strong>{credBranch?.name}</strong>. They can
            log in with this ID. If the branch is paused, login is blocked.
          </p>
          <div>
            <label className="text-xs font-semibold text-gray-600">Display Name</label>
            <input
              value={credForm.name}
              onChange={(e) => setCredForm((f) => ({ ...f, name: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              placeholder="Branch manager name"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Login ID *</label>
            <input
              required
              value={credForm.username}
              onChange={(e) => setCredForm((f) => ({ ...f, username: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              placeholder="khategaon / sahil"
              autoComplete="off"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Role</label>
            <select
              value={credForm.role}
              onChange={(e) => setCredForm((f) => ({ ...f, role: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
            >
              <option value="Manager">Manager</option>
              <option value="Admin">Admin</option>
              <option value="Accountant">Accountant</option>
              <option value="Employee">Employee</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Password *</label>
            <div className="relative mt-1">
              <input
                required
                type={showPassword ? 'text' : 'password'}
                value={credForm.password}
                onChange={(e) => setCredForm((f) => ({ ...f, password: e.target.value }))}
                className="w-full px-3 py-2 pr-10 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Confirm Password *</label>
            <input
              required
              type={showPassword ? 'text' : 'password'}
              value={credForm.confirmPassword}
              onChange={(e) => setCredForm((f) => ({ ...f, confirmPassword: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              autoComplete="new-password"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setCredOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <KeyRound className="h-4 w-4 mr-2" />
              {saving ? 'Saving…' : 'Save Login'}
            </Button>
          </div>
        </form>
      </Modal>

      <p className="text-[11px] text-gray-400">
        Signed in as {user?.email || 'admin'} · Branch pause blocks login for linked users.
      </p>
    </div>
  );
}
