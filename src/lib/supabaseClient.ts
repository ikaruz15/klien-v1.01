import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from '../utils/appConfig';

export { isSupabaseConfigured };

/**
 * Shared Supabase client (single-tenant: 1 proyek Supabase per klien).
 * Returns null when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not yet set,
 * allowing the app to run smoothly in local mode without throwing at startup.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Koneksi database cloud Supabase belum dikonfigurasi (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY kosong).'
    );
  }
  return supabase;
}

export interface FormattedDbError {
  code?: string;
  isPermissionDenied: boolean;
  isNetworkError: boolean;
  isAuthExpired: boolean;
  message: string;
}

/**
 * Mengubah error teknis Supabase / PostgreSQL menjadi pesan Bahasa Indonesia
 * yang ramah pengguna untuk kebutuhan rollback & notifikasi di UI.
 */
export function formatSupabaseError(err: unknown, fallbackMessage = 'Gagal memproses data di server cloud.'): FormattedDbError {
  if (!err || typeof err !== 'object') {
    return {
      isPermissionDenied: false,
      isNetworkError: false,
      isAuthExpired: false,
      message: fallbackMessage,
    };
  }

  const raw = err as { code?: string; message?: string; status?: number; name?: string };
  const code = String(raw.code ?? '');
  const text = String(raw.message ?? '').toLowerCase();

  // Offline / jaringan terputus
  if (
    raw.name === 'TypeError' ||
    raw.name === 'AbortError' ||
    text.includes('failed to fetch') ||
    text.includes('network') ||
    text.includes('load failed') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      code,
      isPermissionDenied: false,
      isNetworkError: true,
      isAuthExpired: false,
      message:
        'Koneksi internet terputus atau server cloud tidak dapat dijangkau. Perubahan dibatalkan agar data tetap aman.',
    };
  }

  // Sesi habis / token tidak valid
  if (code === 'PGRST301' || raw.status === 401 || text.includes('jwt expired')) {
    return {
      code,
      isPermissionDenied: false,
      isNetworkError: false,
      isAuthExpired: true,
      message: 'Sesi login Anda sudah berakhir. Silakan masuk kembali untuk melanjutkan.',
    };
  }

  // Ditolak oleh Row Level Security (RLS) / izin role
  if (
    code === '42501' ||
    raw.status === 403 ||
    text.includes('row-level security') ||
    text.includes('permission denied')
  ) {
    return {
      code,
      isPermissionDenied: true,
      isNetworkError: false,
      isAuthExpired: false,
      message:
        'Akses ditolak oleh aturan keamanan database (RLS). Perubahan dibatalkan — pastikan akun Anda memiliki hak akses yang sesuai atau data belum dikunci.',
    };
  }

  // Duplikat kode unik (mis. unit_code / loan_code / ticket_code)
  if (code === '23505') {
    return {
      code,
      isPermissionDenied: false,
      isNetworkError: false,
      isAuthExpired: false,
      message: 'Data dengan kode/ID tersebut sudah terdaftar di database. Perubahan dibatalkan.',
    };
  }

  // Relasi masih dipakai (ON DELETE RESTRICT)
  if (code === '23503') {
    return {
      code,
      isPermissionDenied: false,
      isNetworkError: false,
      isAuthExpired: false,
      message:
        'Data tidak dapat dihapus karena masih terhubung dengan riwayat lain. Gunakan opsi Nonaktifkan / Arsipkan.',
    };
  }

  // Validasi CHECK constraint
  if (code === '23514') {
    return {
      code,
      isPermissionDenied: false,
      isNetworkError: false,
      isAuthExpired: false,
      message: 'Format atau nilai status tidak sesuai aturan database. Periksa kembali isian formulir.',
    };
  }

  return {
    code,
    isPermissionDenied: false,
    isNetworkError: false,
    isAuthExpired: false,
    message: raw.message?.trim() || fallbackMessage,
  };
}
