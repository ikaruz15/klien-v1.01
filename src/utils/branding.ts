export const DEFAULT_APP_NAME = 'HRGA Ops';
export const DEFAULT_ORG_NAME = 'Operasional HRGA';
export const BRANDING_CACHE_KEY = 'hrga_ops_branding_cache_v1';

export interface BrandingConfig {
  appName: string;
  organizationName: string;
  logoUrl?: string;
  logoPath?: string;
}

/**
 * Validates logo image source URLs so only safe HTTP(S) or image data URIs can render.
 */
export function getSafeLogoSrc(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  return undefined;
}

export function isExpiringSignedUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes('/storage/v1/object/sign/');
}

export function loadCachedBranding(): BrandingConfig {
  const fallback: BrandingConfig = {
    appName: DEFAULT_APP_NAME,
    organizationName: DEFAULT_ORG_NAME,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BrandingConfig>;
    return {
      appName: parsed.appName?.trim() || DEFAULT_APP_NAME,
      organizationName: parsed.organizationName?.trim() || DEFAULT_ORG_NAME,
      logoUrl: getSafeLogoSrc(parsed.logoUrl),
      logoPath: typeof parsed.logoPath === 'string' && parsed.logoPath.trim() ? parsed.logoPath.trim() : undefined,
    };
  } catch {
    return fallback;
  }
}

export function saveCachedBranding(cfg: Partial<BrandingConfig>): void {
  if (typeof window === 'undefined') return;
  try {
    const next: BrandingConfig = {
      appName: cfg.appName?.trim() || DEFAULT_APP_NAME,
      organizationName: cfg.organizationName?.trim() || DEFAULT_ORG_NAME,
      logoUrl: getSafeLogoSrc(cfg.logoUrl),
      logoPath: typeof cfg.logoPath === 'string' && cfg.logoPath.trim() ? cfg.logoPath.trim() : undefined,
    };
    window.localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function resolveAppName(settings?: { appName?: string } | null): string {
  return settings?.appName?.trim() || DEFAULT_APP_NAME;
}

export function resolveOrgName(settings?: { organizationName?: string } | null): string {
  return settings?.organizationName?.trim() || DEFAULT_ORG_NAME;
}

export function resolveLogoUrl(settings?: { logoUrl?: string } | null): string | undefined {
  return getSafeLogoSrc(settings?.logoUrl);
}
