const rawAppMode = (import.meta.env.VITE_APP_MODE ?? 'production')
  .toString()
  .trim()
  .toLowerCase();

/**
 * When false (default 'production'), automatic dummy/seed data is disabled
 * and the app boots with a clean empty database ready for live client data.
 * Set VITE_APP_MODE=sandbox to enable demo/sandbox seed data.
 */
export const isDemoMode: boolean =
  rawAppMode === 'demo' || rawAppMode === 'sandbox' || rawAppMode === 'development';

export const APP_MODE_LABEL: 'production' | 'sandbox' = isDemoMode ? 'sandbox' : 'production';

/**
 * Optional Google Apps Script Web App / REST endpoint URL.
 * Supports both VITE_API_ENDPOINT_URL and VITE_API_ENDPOINT and is never required
 * when the app is running in local mode prior to connecting GAS.
 */
export const ENV_API_ENDPOINT_URL: string = (
  import.meta.env.VITE_API_ENDPOINT_URL ??
  import.meta.env.VITE_API_ENDPOINT ??
  ''
)
  .toString()
  .trim();

/**
 * Optional Supabase Cloud configuration (single-tenant: 1 Supabase project per client).
 * Only the public anon/publishable key is allowed in frontend VITE_* variables.
 * Protection is strictly enforced by PostgreSQL Row Level Security (RLS).
 */
export const SUPABASE_URL: string = (import.meta.env.VITE_SUPABASE_URL ?? '')
  .toString()
  .trim();

export const SUPABASE_ANON_KEY: string = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
  .toString()
  .trim();

export const isSupabaseConfigured: boolean = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    /^https?:\/\//i.test(SUPABASE_URL)
);
