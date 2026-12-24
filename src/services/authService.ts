import type { AppSettings, AuthSession, AuthUser, UserRole } from '../types/hrga';
import { isDemoMode, isSupabaseConfigured } from '../utils/appConfig';
import { formatSupabaseError, requireSupabase, supabase } from '../lib/supabaseClient';
import { clearSignedUrlCache } from './supabaseMediaService';

const USERS_STORAGE_KEY = isDemoMode ? 'hrga_ops_sandbox_auth_users_v1' : 'hrga_ops_auth_users_v1';
const SESSION_STORAGE_KEY = 'hrga_ops_auth_session_v1';
const DEV_SESSION_STORAGE_KEY = 'hrga_ops_dev_session_v1';
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const DEV_SESSION_DURATION_MS = 1000 * 60 * 60 * 12; // 12 hours maintenance window
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,32}$/;
const AUTH_DOMAIN = 'hrga.local';

/**
 * Menormalkan input login (username maupun email penuh) agar kompatibel
 * dengan Supabase Auth (signInWithPassword).
 */
export function toAuthEmail(identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return '';
  return normalized.includes('@') ? normalized : `${normalized}@${AUTH_DOMAIN}`;
}

interface StoredUserRecord extends AuthUser {
  salt: string;
  passwordHash: string;
}

export interface CreateUserInput {
  username: string;
  fullName: string;
  role: UserRole;
  department: string;
  password: string;
}

export interface UpdateUserInput {
  id: string;
  fullName: string;
  role: UserRole;
  department: string;
  isActive: boolean;
}

/**
 * Akun darurat/awal khusus role Developer untuk akses lokal sebelum GAS terpasang.
 * Tidak ditampilkan di halaman login.
 */
const EMERGENCY_DEV_ACCOUNT = {
  username: 'developer',
  fullName: 'Tim Developer',
  department: 'Platform & Maintenance',
  code: 'DevOps123!',
} as const;

/**
 * Akun dummy klien hanya di-seed saat VITE_APP_MODE=sandbox/demo.
 * Pada mode produksi, akun Admin HRGA & Staf harus dibuat oleh Developer atau melalui GAS.
 */
const SANDBOX_CLIENT_ACCOUNTS = [
  { username: 'admin', fullName: 'Dewi Anggraini', role: 'admin' as const, department: 'HRGA & Umum', code: 'Admin123!' },
  { username: 'staf', fullName: 'Budi Santoso', role: 'field' as const, department: 'Operasional GA', code: 'Staf123!' },
] as const;

export function formatActorIdentity(user: Pick<AuthUser, 'fullName' | 'username'>): string {
  return `${user.fullName} (@${user.username})`;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

/**
 * Salted SHA-256 hashing via Web Crypto API.
 * Plaintext passwords are never stored in LocalStorage or React state.
 */
async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `hrga-ops-v2:${salt}:${password}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function sanitizeUser(record: StoredUserRecord): AuthUser {
  return {
    id: record.id,
    username: record.username,
    fullName: record.fullName,
    role: record.role,
    department: record.department,
    isActive: record.isActive,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastLoginAt: record.lastLoginAt,
  };
}

function readStoredUsers(): StoredUserRecord[] {
  try {
    const raw = window.localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStoredUsers(records: StoredUserRecord[]): void {
  window.localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(records));
}

async function ensureLocalUsers(): Promise<StoredUserRecord[]> {
  const existing = readStoredUsers();
  const now = new Date().toISOString();

  if (existing.length === 0) {
    const devSalt = randomHex(16);
    const starter: StoredUserRecord[] = [
      {
        id: 'usr-dev-01',
        username: EMERGENCY_DEV_ACCOUNT.username,
        fullName: EMERGENCY_DEV_ACCOUNT.fullName,
        role: 'developer',
        department: EMERGENCY_DEV_ACCOUNT.department,
        isActive: true,
        salt: devSalt,
        passwordHash: await hashPassword(EMERGENCY_DEV_ACCOUNT.code, devSalt),
        createdAt: now,
        updatedAt: now,
      },
    ];

    if (isDemoMode) {
      for (let i = 0; i < SANDBOX_CLIENT_ACCOUNTS.length; i += 1) {
        const acct = SANDBOX_CLIENT_ACCOUNTS[i];
        const salt = randomHex(16);
        starter.push({
          id: i === 0 ? 'usr-admin-01' : 'usr-staff-01',
          username: acct.username,
          fullName: acct.fullName,
          role: acct.role,
          department: acct.department,
          isActive: true,
          salt,
          passwordHash: await hashPassword(acct.code, salt),
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    writeStoredUsers(starter);
    return starter;
  }

  // Pastikan selalu ada minimal satu akun Developer darurat untuk akses lokal sebelum GAS terpasang
  const hasDeveloper = existing.some((u) => u.role === 'developer');
  if (!hasDeveloper) {
    const devSalt = randomHex(16);
    const devUser: StoredUserRecord = {
      id: 'usr-dev-01',
      username: EMERGENCY_DEV_ACCOUNT.username,
      fullName: EMERGENCY_DEV_ACCOUNT.fullName,
      role: 'developer',
      department: EMERGENCY_DEV_ACCOUNT.department,
      isActive: true,
      salt: devSalt,
      passwordHash: await hashPassword(EMERGENCY_DEV_ACCOUNT.code, devSalt),
      createdAt: now,
      updatedAt: now,
    };
    const next = [devUser, ...existing];
    writeStoredUsers(next);
    return next;
  }

  return existing;
}

function saveSessionByKey(key: string, session: AuthSession): void {
  window.localStorage.setItem(key, JSON.stringify(session));
}

function clearSessionByKey(key: string): void {
  window.localStorage.removeItem(key);
}

export function isValidRestEndpoint(settings: AppSettings): boolean {
  if (settings.activeAdapter !== 'rest') return false;
  const raw = settings.apiEndpointUrl.trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isNetworkUnreachableError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof TypeError) return true;
  return false;
}

async function postAuthEndpoint<T>(
  settings: AppSettings,
  payload: Record<string, unknown>,
  token?: string
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'text/plain;charset=utf-8',
    };
    const body = JSON.stringify({
      ...payload,
      token: token || settings.apiAuthToken.trim() || undefined,
    });
    const res = await fetch(settings.apiEndpointUrl.trim(), {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    const data = (await res.json()) as { ok?: boolean; message?: string; error?: string } & T;
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || data.error || `Gagal terhubung ke server (HTTP ${res.status}).`);
    }
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

function validateUsername(raw: string): string {
  const username = raw.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error(
      'Username harus 3–32 karakter dan hanya boleh huruf, angka, titik (.), garis bawah (_), atau strip (-).'
    );
  }
  return username;
}

function validatePassword(password: string): void {
  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }
}

function countActiveByRole(users: StoredUserRecord[], role: UserRole): number {
  return users.filter((u) => u.role === role && u.isActive).length;
}

async function restoreByKey(key: string, settings: AppSettings): Promise<AuthSession | null> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed || !parsed.token || !parsed.user?.id || !parsed.expiresAt) {
      clearSessionByKey(key);
      return null;
    }
    if (Date.now() > new Date(parsed.expiresAt).getTime()) {
      clearSessionByKey(key);
      return null;
    }

    if (isValidRestEndpoint(settings) && parsed.adapter === 'rest') {
      const res = await postAuthEndpoint<{ user?: AuthUser }>(
        settings,
        { action: 'verifySession' },
        parsed.token
      );
      if (!res.user || !res.user.isActive) {
        clearSessionByKey(key);
        return null;
      }
      const refreshed: AuthSession = { ...parsed, user: res.user };
      saveSessionByKey(key, refreshed);
      return refreshed;
    }

    const users = await ensureLocalUsers();
    const matched = users.find((u) => u.id === parsed.user.id);
    if (!matched || !matched.isActive) {
      clearSessionByKey(key);
      return null;
    }
    const synced: AuthSession = {
      ...parsed,
      user: sanitizeUser(matched),
    };
    saveSessionByKey(key, synced);
    return synced;
  } catch {
    return null;
  }
}

async function verifyLocalCredentials(
  username: string,
  password: string,
  durationMs: number,
  developerOnlyFallback = false
): Promise<AuthSession> {
  const users = await ensureLocalUsers();
  const record = users.find((u) => u.username.toLowerCase() === username);
  if (!record || (developerOnlyFallback && record.role !== 'developer')) {
    throw new Error(
      developerOnlyFallback
        ? 'Tidak dapat terhubung ke server autentikasi GAS. Pastikan endpoint aktif atau gunakan akun Developer darurat.'
        : 'Username atau password tidak sesuai.'
    );
  }
  const candidateHash = await hashPassword(password, record.salt);
  let valid = timingSafeEqualStr(candidateHash, record.passwordHash);
  if (!valid && typeof window !== 'undefined' && window.crypto?.subtle) {
    const legacyInput = `hrga-ops-v1:${record.salt}:${password}`;
    const digest = await window.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(legacyInput)
    );
    valid = timingSafeEqualStr(bytesToHex(new Uint8Array(digest)), record.passwordHash);
  }

  if (!valid) {
    throw new Error('Username atau password tidak sesuai.');
  }
  if (!record.isActive) {
    throw new Error('Akun ini sedang dinonaktifkan.');
  }

  const now = new Date().toISOString();
  writeStoredUsers(users.map((u) => (u.id === record.id ? { ...u, lastLoginAt: now } : u)));

  return {
    token: `sess_${randomHex(24)}`,
    user: sanitizeUser({ ...record, lastLoginAt: now }),
    loggedInAt: now,
    expiresAt: new Date(Date.now() + durationMs).toISOString(),
    adapter: 'local',
  };
}

async function authenticateCredentials(
  usernameInput: string,
  password: string,
  settings: AppSettings,
  durationMs: number
): Promise<AuthSession> {
  const username = usernameInput.trim().toLowerCase();
  if (!username || !password) {
    throw new Error('Username dan password wajib diisi.');
  }

  if (isValidRestEndpoint(settings)) {
    try {
      const res = await postAuthEndpoint<{ token: string; user: AuthUser; expiresAt?: string }>(
        settings,
        { action: 'login', username, password }
      );
      if (!res.token || !res.user) {
        throw new Error('Respons server autentikasi tidak valid.');
      }
      return {
        token: res.token,
        user: res.user,
        loggedInAt: new Date().toISOString(),
        expiresAt: res.expiresAt ?? new Date(Date.now() + durationMs).toISOString(),
        adapter: 'rest',
      };
    } catch (err) {
      // Saat endpoint GAS tidak dapat dijangkau (error jaringan/timeout), izinkan login darurat khusus role Developer lokal
      if (isNetworkUnreachableError(err)) {
        return verifyLocalCredentials(username, password, durationMs, true);
      }
      throw err;
    }
  }

  // Tanpa VITE_API_ENDPOINT / mode belum terhubung ke GAS: gunakan autentikasi lokal
  return verifyLocalCredentials(username, password, durationMs, false);
}

interface SupabaseProfileRow {
  id: string;
  email?: string | null;
  username: string;
  full_name: string;
  role: UserRole;
  department: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
}

function mapSupabaseProfile(row: SupabaseProfileRow): AuthUser {
  return {
    id: row.id,
    username: row.username || row.email || row.id,
    fullName: row.full_name || row.username,
    role: row.role,
    department: row.department || 'Operasional',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at ?? undefined,
  };
}

async function fetchSupabaseProfile(userId: string): Promise<AuthUser> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id, email, username, full_name, role, department, is_active, created_at, updated_at, last_login_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(formatSupabaseError(error, 'Gagal memuat profil pengguna.').message);
  }
  if (!data) {
    throw new Error(
      'Profil pengguna tidak ditemukan di tabel profiles. Hubungi Developer untuk mengaktifkan akun Anda.'
    );
  }
  const user = mapSupabaseProfile(data as SupabaseProfileRow);
  if (!user.isActive) {
    await client.auth.signOut();
    throw new Error('Akun ini sedang dinonaktifkan.');
  }
  return user;
}

/**
 * AuthService adapter layer (3-tier hierarchy: developer > admin > field).
 * Uses Supabase Auth (email + password) & public.profiles when Supabase is configured;
 * falls back to local/GAS adapter when Supabase env vars are not set.
 */
export const authService = {
  async init(
    settings: AppSettings
  ): Promise<{ session: AuthSession | null; devSession: AuthSession | null }> {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session?.user) {
          return { session: null, devSession: null };
        }
        const user = await fetchSupabaseProfile(data.session.user.id);
        const active: AuthSession = {
          token: data.session.access_token,
          user,
          loggedInAt: new Date().toISOString(),
          expiresAt: data.session.expires_at
            ? new Date(data.session.expires_at * 1000).toISOString()
            : new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
          adapter: 'rest',
        };
        return {
          session: active,
          devSession: user.role === 'developer' ? active : null,
        };
      } catch {
        return { session: null, devSession: null };
      }
    }

    if (!isValidRestEndpoint(settings)) {
      await ensureLocalUsers();
    }
    const [session, devSession] = await Promise.all([
      restoreByKey(SESSION_STORAGE_KEY, settings),
      restoreByKey(DEV_SESSION_STORAGE_KEY, settings),
    ]);
    return {
      session,
      devSession: devSession && devSession.user.role === 'developer' ? devSession : null,
    };
  },

  async login(
    usernameInput: string,
    password: string,
    settings: AppSettings,
    requireDeveloper = false
  ): Promise<AuthSession> {
    if (isSupabaseConfigured && supabase) {
      const email = toAuthEmail(usernameInput);
      if (!email || !password) {
        throw new Error('Username atau email dan password wajib diisi.');
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        const formatted = formatSupabaseError(error);
        if (formatted.isNetworkError) throw new Error(formatted.message);
        throw new Error('Username/email atau password tidak sesuai.');
      }
      if (!data.session || !data.user) {
        throw new Error('Gagal membuat sesi login Supabase.');
      }
      const user = await fetchSupabaseProfile(data.user.id);
      if (requireDeveloper && user.role !== 'developer') {
        await supabase.auth.signOut();
        throw new Error('Akses ditolak: akun ini bukan role DEVELOPER.');
      }
      const now = new Date().toISOString();
      void supabase.from('profiles').update({ last_login_at: now }).eq('id', user.id);
      return {
        token: data.session.access_token,
        user: { ...user, lastLoginAt: now },
        loggedInAt: now,
        expiresAt: data.session.expires_at
          ? new Date(data.session.expires_at * 1000).toISOString()
          : new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
        adapter: 'rest',
      };
    }

    const session = await authenticateCredentials(
      usernameInput,
      password,
      settings,
      SESSION_DURATION_MS
    );
    if (requireDeveloper && session.user.role !== 'developer') {
      throw new Error('Akses ditolak: akun ini bukan role DEVELOPER.');
    }
    saveSessionByKey(SESSION_STORAGE_KEY, session);
    return session;
  },

  async loginDeveloperMaintenance(
    usernameInput: string,
    password: string,
    settings: AppSettings
  ): Promise<AuthSession> {
    const session = await authenticateCredentials(
      usernameInput,
      password,
      settings,
      DEV_SESSION_DURATION_MS
    );
    if (session.user.role !== 'developer') {
      throw new Error('Akses ditolak: hanya kredensial role DEVELOPER yang dapat membuka Konsol Maintenance.');
    }
    saveSessionByKey(DEV_SESSION_STORAGE_KEY, session);
    return session;
  },

  async logout(session: AuthSession | null, settings: AppSettings): Promise<void> {
    clearSignedUrlCache();
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore signOut errors when offline
      }
      return;
    }
    if (session && isValidRestEndpoint(settings) && session.adapter === 'rest') {
      try {
        await postAuthEndpoint(settings, { action: 'logout' }, session.token);
      } catch {
        // tetap hapus sesi lokal
      }
    }
    clearSessionByKey(SESSION_STORAGE_KEY);
  },

  async logoutDeveloperMaintenance(devSession: AuthSession | null, settings: AppSettings): Promise<void> {
    if (devSession && isValidRestEndpoint(settings) && devSession.adapter === 'rest') {
      try {
        await postAuthEndpoint(settings, { action: 'logout' }, devSession.token);
      } catch {
        // tetap hapus sesi lokal
      }
    }
    clearSessionByKey(DEV_SESSION_STORAGE_KEY);
  },

  async listUsers(settings: AppSettings, actorSession: AuthSession): Promise<AuthUser[]> {
    const actorRole = actorSession.user.role;
    if (actorRole === 'field') {
      throw new Error('Akses ditolak: Staf Lapangan tidak memiliki izin melihat daftar user.');
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, username, full_name, role, department, is_active, created_at, updated_at, last_login_at')
        .order('full_name', { ascending: true });
      if (error) {
        throw new Error(formatSupabaseError(error, 'Gagal memuat daftar pengguna.').message);
      }
      const roleOrder: Record<UserRole, number> = { developer: 0, admin: 1, field: 2 };
      const list = ((data as SupabaseProfileRow[]) ?? []).map(mapSupabaseProfile);
      return list
        .filter((u) => (actorRole === 'developer' ? true : u.role === 'field'))
        .sort((a, b) => {
          if (roleOrder[a.role] !== roleOrder[b.role]) return roleOrder[a.role] - roleOrder[b.role];
          return a.fullName.localeCompare(b.fullName, 'id-ID');
        });
    }

    if (isValidRestEndpoint(settings)) {
      const res = await postAuthEndpoint<{ users: AuthUser[] }>(
        settings,
        { action: 'listUsers', actorRole },
        actorSession.token
      );
      const list = Array.isArray(res.users) ? res.users : [];
      return actorRole === 'developer'
        ? list
        : list.filter((u) => u.role === 'field');
    }

    const users = await ensureLocalUsers();
    const roleOrder: Record<UserRole, number> = { developer: 0, admin: 1, field: 2 };
    return users
      .filter((u) => (actorRole === 'developer' ? true : u.role === 'field'))
      .map(sanitizeUser)
      .sort((a, b) => {
        if (roleOrder[a.role] !== roleOrder[b.role]) return roleOrder[a.role] - roleOrder[b.role];
        return a.fullName.localeCompare(b.fullName, 'id-ID');
      });
  },

  async createUser(
    input: CreateUserInput,
    settings: AppSettings,
    actorSession: AuthSession
  ): Promise<AuthUser> {
    const actorRole = actorSession.user.role;
    if (actorRole === 'field') {
      throw new Error('Akses ditolak.');
    }
    if (actorRole === 'admin' && input.role !== 'field') {
      throw new Error('Admin HRGA hanya dapat menambahkan akun Staf Lapangan.');
    }

    const username = validateUsername(input.username);
    const fullName = input.fullName.trim();
    const department = input.department.trim() || 'Operasional';
    if (!fullName) throw new Error('Nama lengkap wajib diisi.');
    validatePassword(input.password);

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.functions.invoke('create-user', {
        body: {
          username,
          full_name: fullName,
          division: department,
          role: input.role,
          password: input.password,
        },
      });

      if (error || (data && typeof data === 'object' && 'error' in data && data.error)) {
        let serverMessage = '';
        if (data && typeof data === 'object' && 'error' in data && data.error) {
          serverMessage = String(data.error);
        } else if (error && typeof error === 'object' && 'context' in error) {
          const ctx = (error as { context?: { clone?: () => Response; json?: () => Promise<unknown> } }).context;
          try {
            const payload = ctx?.clone ? await ctx.clone().json() : await ctx?.json?.();
            if (payload && typeof payload === 'object') {
              const p = payload as { error?: unknown; message?: unknown };
              serverMessage = String(p.error ?? p.message ?? '');
            }
          } catch {
            // fallback to error.message below
          }
        }
        const fallback =
          error instanceof Error
            ? formatSupabaseError(error, 'Gagal membuat akun baru melalui server cloud.').message
            : 'Gagal membuat akun baru melalui server cloud.';
        throw new Error(serverMessage.trim() || fallback);
      }

      const payload = (data ?? {}) as {
        user?: Partial<SupabaseProfileRow> & { id?: string; email?: string };
        profile?: Partial<SupabaseProfileRow>;
        id?: string;
      };
      const created = payload.profile ?? payload.user ?? {};
      const now = new Date().toISOString();
      return {
        id: String(created.id ?? payload.id ?? `usr-${username}`),
        username: String(created.username ?? username),
        fullName: String(created.full_name ?? fullName),
        role: (created.role as UserRole | undefined) ?? input.role,
        department: String(created.department ?? department),
        isActive: created.is_active !== false,
        createdAt: String(created.created_at ?? now),
        updatedAt: String(created.updated_at ?? now),
      };
    }

    if (isValidRestEndpoint(settings)) {
      const res = await postAuthEndpoint<{ user: AuthUser }>(
        settings,
        {
          action: 'createUser',
          actorRole,
          username,
          fullName,
          role: input.role,
          department,
          password: input.password,
        },
        actorSession.token
      );
      return res.user;
    }

    const users = await ensureLocalUsers();
    if (users.some((u) => u.username.toLowerCase() === username)) {
      throw new Error(`Username "${username}" sudah digunakan.`);
    }
    const now = new Date().toISOString();
    const salt = randomHex(16);
    const nextRecord: StoredUserRecord = {
      id: `usr-${randomHex(6)}`,
      username,
      fullName,
      role: input.role,
      department,
      isActive: true,
      salt,
      passwordHash: await hashPassword(input.password, salt),
      createdAt: now,
      updatedAt: now,
    };
    writeStoredUsers([nextRecord, ...users]);
    return sanitizeUser(nextRecord);
  },

  async updateUser(
    input: UpdateUserInput,
    settings: AppSettings,
    actorSession: AuthSession
  ): Promise<AuthUser> {
    const actorRole = actorSession.user.role;
    if (actorRole === 'field') {
      throw new Error('Akses ditolak.');
    }
    const fullName = input.fullName.trim();
    if (!fullName) throw new Error('Nama lengkap tidak boleh kosong.');

    if (isSupabaseConfigured && supabase) {
      if (actorRole === 'admin' && input.role !== 'field') {
        throw new Error('Admin HRGA hanya dapat mengelola akun Staf Lapangan.');
      }
      const { data, error } = await supabase
        .from('profiles')
        .update({
          full_name: fullName,
          role: input.role,
          department: input.department.trim() || 'Operasional',
          is_active: input.isActive,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.id)
        .select('id, email, username, full_name, role, department, is_active, created_at, updated_at, last_login_at')
        .single();
      if (error) {
        throw new Error(formatSupabaseError(error, 'Gagal memperbarui profil pengguna.').message);
      }
      return mapSupabaseProfile(data as SupabaseProfileRow);
    }

    if (isValidRestEndpoint(settings)) {
      const res = await postAuthEndpoint<{ user: AuthUser }>(
        settings,
        { action: 'updateUser', actorRole, ...input, fullName },
        actorSession.token
      );
      return res.user;
    }

    const users = await ensureLocalUsers();
    const target = users.find((u) => u.id === input.id);
    if (!target) throw new Error('Akun user tidak ditemukan.');

    // Admin HRGA can ONLY manage field staff accounts
    if (actorRole === 'admin') {
      if (target.role !== 'field' || input.role !== 'field') {
        throw new Error('Admin HRGA hanya dapat mengelola akun Staf Lapangan.');
      }
    }

    if (target.id === actorSession.user.id && !input.isActive) {
      throw new Error('Anda tidak dapat menonaktifkan akun yang sedang dipakai.');
    }
    if (target.id === actorSession.user.id && input.role !== target.role) {
      throw new Error('Anda tidak dapat mengubah role akun Anda sendiri.');
    }
    const removingDev =
      target.role === 'developer' &&
      target.isActive &&
      (input.role !== 'developer' || !input.isActive);
    if (removingDev && countActiveByRole(users, 'developer') <= 1) {
      throw new Error('Minimal harus ada 1 akun DEVELOPER yang aktif.');
    }

    const updatedRecord: StoredUserRecord = {
      ...target,
      fullName,
      role: input.role,
      department: input.department.trim() || target.department,
      isActive: input.isActive,
      updatedAt: new Date().toISOString(),
    };
    writeStoredUsers(users.map((u) => (u.id === input.id ? updatedRecord : u)));

    if (target.id === actorSession.user.id) {
      const sessionKey =
        actorSession.user.role === 'developer' && window.localStorage.getItem(DEV_SESSION_STORAGE_KEY)
          ? DEV_SESSION_STORAGE_KEY
          : SESSION_STORAGE_KEY;
      saveSessionByKey(sessionKey, { ...actorSession, user: sanitizeUser(updatedRecord) });
    }
    return sanitizeUser(updatedRecord);
  },

  async resetUserPassword(
    userId: string,
    newPassword: string,
    settings: AppSettings,
    actorSession: AuthSession
  ): Promise<void> {
    const actorRole = actorSession.user.role;
    if (actorRole === 'field') {
      throw new Error('Akses ditolak.');
    }
    validatePassword(newPassword);

    if (isSupabaseConfigured) {
      throw new Error(
        'Pada mode Supabase Cloud, reset password dilakukan melalui Supabase Dashboard → Authentication → Users.'
      );
    }

    if (isValidRestEndpoint(settings)) {
      await postAuthEndpoint(
        settings,
        { action: 'resetPassword', actorRole, userId, newPassword },
        actorSession.token
      );
      return;
    }

    const users = await ensureLocalUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) throw new Error('Akun user tidak ditemukan.');

    if (actorRole === 'admin' && target.role !== 'field') {
      throw new Error('Admin HRGA hanya dapat mereset password akun Staf Lapangan.');
    }

    const salt = randomHex(16);
    const passwordHash = await hashPassword(newPassword, salt);
    const now = new Date().toISOString();
    writeStoredUsers(
      users.map((u) => (u.id === userId ? { ...u, salt, passwordHash, updatedAt: now } : u))
    );
  },
};
