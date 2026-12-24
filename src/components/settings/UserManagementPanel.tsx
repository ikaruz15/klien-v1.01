import { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Terminal,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { authService } from '../../services/authService';
import type { AuthUser, UserRole } from '../../types/hrga';
import { getRoleShortLabel, isAdminOrDev, isDeveloper } from '../../utils/permissions';
import { isSupabaseConfigured } from '../../utils/appConfig';

export function UserManagementPanel() {
  const { db, session, currentUser, role, notify, refreshSessionUser, appendSystemAuditLog } =
    useHrga();

  const isDev = isDeveloper(role);
  const canManageUsers = isAdminOrDev(role);

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);

  // Create form
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newDepartment, setNewDepartment] = useState('Operasional GA');
  const [newRole, setNewRole] = useState<UserRole>('field');
  const [newPassword, setNewPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('field');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [savingReset, setSavingReset] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const list = await authService.listUsers(db.settings, session);
      setUsers(list);
    } catch (err) {
      notify(
        'error',
        'Gagal memuat daftar user',
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      );
    } finally {
      setLoading(false);
    }
  }, [db.settings, notify, session]);

  useEffect(() => {
    if (canManageUsers && session) {
      void loadUsers();
    }
  }, [canManageUsers, session, loadUsers]);

  if (!canManageUsers || !session) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-md p-6 text-sm text-amber-900">
        <p className="font-semibold">Akses Khusus Admin HRGA / Developer</p>
        <p className="text-xs mt-1">
          Menu Manajemen User hanya dapat diakses oleh akun dengan role <strong>Admin HRGA</strong> atau <strong>Developer</strong>.
        </p>
      </div>
    );
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    setCreating(true);
    try {
      const created = await authService.createUser(
        {
          username: newUsername,
          fullName: newFullName,
          department: newDepartment,
          role: newRole,
          password: newPassword,
        },
        db.settings,
        session
      );
      setNewUsername('');
      setNewFullName('');
      setNewDepartment('Operasional GA');
      setNewRole('field');
      setNewPassword('');
      if (isDev) {
        appendSystemAuditLog(
          'MANAJEMEN_USER_DEV',
          `Membuat akun baru @${created.username} (${created.fullName}) dengan role ${created.role.toUpperCase()}.`
        );
      }
      notify('success', 'Akun user dibuat', `${created.fullName} (@${created.username})`);
      await loadUsers();
    } catch (err) {
      notify('error', 'Gagal menambah user', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(user: AuthUser) {
    setEditingUser(user);
    setEditFullName(user.fullName);
    setEditDepartment(user.department);
    setEditRole(user.role);
    setEditActive(user.isActive);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser || !session) return;
    setSavingEdit(true);
    try {
      const updated = await authService.updateUser(
        {
          id: editingUser.id,
          fullName: editFullName,
          department: editDepartment,
          role: editRole,
          isActive: editActive,
        },
        db.settings,
        session
      );
      if (updated.id === currentUser?.id) {
        refreshSessionUser(updated);
      }
      if (isDev) {
        appendSystemAuditLog(
          'MANAJEMEN_USER_DEV',
          `Memperbarui akun @${updated.username} (role: ${updated.role.toUpperCase()}, status: ${updated.isActive ? 'Aktif' : 'Nonaktif'}).`
        );
      }
      setEditingUser(null);
      notify('success', 'Akun diperbarui', `${updated.fullName} (@${updated.username})`);
      await loadUsers();
    } catch (err) {
      notify('error', 'Gagal memperbarui user', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleActive(user: AuthUser) {
    if (!session) return;
    try {
      const updated = await authService.updateUser(
        {
          id: user.id,
          fullName: user.fullName,
          department: user.department,
          role: user.role,
          isActive: !user.isActive,
        },
        db.settings,
        session
      );
      if (isDev) {
        appendSystemAuditLog(
          'MANAJEMEN_USER_DEV',
          `${updated.isActive ? 'Mengaktifkan' : 'Menonaktifkan'} akun @${updated.username}.`
        );
      }
      notify(
        'success',
        updated.isActive ? 'Akun diaktifkan' : 'Akun dinonaktifkan',
        `@${updated.username}`
      );
      await loadUsers();
    } catch (err) {
      notify('error', 'Perubahan ditolak', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleSaveResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget || !session) return;
    if (resetPassword !== resetConfirm) {
      notify('error', 'Validasi gagal', 'Konfirmasi password tidak cocok.');
      return;
    }
    setSavingReset(true);
    try {
      await authService.resetUserPassword(resetTarget.id, resetPassword, db.settings, session);
      if (isDev) {
        appendSystemAuditLog(
          'MANAJEMEN_USER_DEV',
          `Mereset password akun @${resetTarget.username}.`
        );
      }
      notify('success', 'Password berhasil direset', `Akun @${resetTarget.username} telah diperbarui.`);
      setResetTarget(null);
      setResetPassword('');
      setResetConfirm('');
    } catch (err) {
      notify('error', 'Gagal reset password', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingReset(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Add User Form */}
      <form
        onSubmit={handleCreateUser}
        className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {isDev ? 'Tambah Akun User (Semua Role)' : 'Tambah Akun Staf Lapangan / GA'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isDev
              ? 'Sebagai Developer, Anda dapat mengelola akun Developer, Admin HRGA, dan Staf Lapangan.'
              : 'Admin HRGA mengelola akun Staf Lapangan / GA. Pembuatan akun Admin atau Developer dilakukan oleh Developer.'}{' '}
            Password disimpan dalam bentuk hash teracak.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="usr-username" className="block text-[11px] font-medium text-slate-600 mb-1">
              Username *
            </label>
            <input
              id="usr-username"
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="mis. rina.ga"
              className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="usr-name" className="block text-[11px] font-medium text-slate-600 mb-1">
              Nama Lengkap *
            </label>
            <input
              id="usr-name"
              type="text"
              required
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder="Rina Kusuma"
              className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="usr-dept" className="block text-[11px] font-medium text-slate-600 mb-1">
              Divisi / Unit
            </label>
            <input
              id="usr-dept"
              type="text"
              value={newDepartment}
              onChange={(e) => setNewDepartment(e.target.value)}
              placeholder="Operasional GA"
              className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="usr-role" className="block text-[11px] font-medium text-slate-600 mb-1">
              Role Akses
            </label>
            <select
              id="usr-role"
              value={isDev ? newRole : 'field'}
              disabled={!isDev}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-600"
            >
              <option value="field">Staf Lapangan / GA</option>
              {isDev && <option value="admin">Admin / Manajer HRGA</option>}
              {isDev && <option value="developer">Developer / Maintenance</option>}
            </select>
          </div>

          <div>
            <label htmlFor="usr-pass" className="block text-[11px] font-medium text-slate-600 mb-1">
              Password Awal (min. 6) *
            </label>
            <input
              id="usr-pass"
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs sm:text-sm font-medium text-white disabled:opacity-60 cursor-pointer"
        >
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Tambah Akun
        </button>
      </form>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Daftar Akun ({users.length})</h3>
          <span className="text-xs text-slate-500">
            {isSupabaseConfigured
              ? 'Sumber: Supabase Cloud'
              : db.settings.activeAdapter === 'rest'
                ? 'Sumber: Backend API'
                : 'Sumber: Sandbox Lokal'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Memuat akun user...
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {users.map((user) => {
              const isSelf = user.id === currentUser?.id;
              return (
                <div
                  key={user.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{user.fullName}</p>
                      <span className="text-xs font-mono text-slate-500">@{user.username}</span>
                      {isSelf && (
                        <span className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 leading-none">
                          Sesi Anda
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 border font-medium leading-none ${
                          user.role === 'developer'
                            ? 'text-blue-100 bg-slate-900 border-slate-800'
                            : user.role === 'admin'
                              ? 'text-blue-900 bg-blue-50 border-blue-200'
                              : 'text-slate-700 bg-slate-100 border-slate-200'
                        }`}
                      >
                        {user.role === 'developer' ? (
                          <Terminal className="w-3 h-3" />
                        ) : user.role === 'admin' ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <UserCheck className="w-3 h-3" />
                        )}
                        {getRoleShortLabel(user.role)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 border font-medium leading-none ${
                          user.isActive
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            : 'text-red-800 bg-red-50 border-red-200'
                        }`}
                      >
                        {user.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <span>{user.department}</span>
                      {user.lastLoginAt && (
                        <span className="text-slate-400">
                          · Login terakhir: {new Date(user.lastLoginAt).toLocaleString('id-ID')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(user)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(user);
                        setResetPassword('');
                        setResetConfirm('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Reset Password
                    </button>
                    <button
                      type="button"
                      disabled={isSelf}
                      onClick={() => handleToggleActive(user)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        user.isActive
                          ? 'border-red-200 text-red-700 bg-white hover:bg-red-50'
                          : 'border-emerald-200 text-emerald-700 bg-white hover:bg-emerald-50'
                      }`}
                      title={
                        isSelf
                          ? 'Tidak dapat menonaktifkan akun sendiri'
                          : user.isActive
                            ? 'Nonaktifkan akun'
                            : 'Aktifkan akun'
                      }
                    >
                      <UserX className="w-3.5 h-3.5" />
                      {user.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setEditingUser(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Edit Akun @{editingUser.username}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Divisi / Unit
                </label>
                <input
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Role Akses
                </label>
                <select
                  value={isDev ? editRole : 'field'}
                  disabled={!isDev || editingUser.id === currentUser?.id}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100"
                >
                  <option value="field">Staf Lapangan / GA</option>
                  {isDev && <option value="admin">Admin / Manajer HRGA</option>}
                  {isDev && <option value="developer">Developer / Maintenance</option>}
                </select>
                {editingUser.id === currentUser?.id && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Role akun yang sedang digunakan tidak dapat diturunkan.
                  </p>
                )}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  disabled={editingUser.id === currentUser?.id}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="accent-blue-800"
                />
                Akun aktif (diizinkan login)
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setResetTarget(null)}
        >
          <form
            onSubmit={handleSaveResetPassword}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Reset Password @{resetTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password Baru (min. 6 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Konfirmasi Password Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetConfirm}
                  onChange={(e) => setResetConfirm(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingReset}
                className="px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
              >
                {savingReset ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
