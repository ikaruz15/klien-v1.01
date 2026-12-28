export const DEFAULT_APP_NAME = 'HRGA Ops';
export const DEFAULT_APP_TAGLINE = 'Sistem Operasional & Fasilitas';
export const DEFAULT_ORG_NAME = 'Operasional HRGA';
export const DEFAULT_LOGO_URL = '/logo-hrga.svg';
export const DEFAULT_FAVICON_URL = '/favicon.png';
export const DEFAULT_APPLE_ICON_URL = '/apple-touch-icon.png';
export const BRANDING_CACHE_KEY = 'hrga_ops_branding_cache_v1';

export interface BrandingConfig {
  appName: string;
  organizationName: string;
  logoUrl?: string;
  logoPath?: string;
}

/**
 * Validates logo image source URLs so only safe HTTP(S), root-relative paths, or image data URIs can render.
 */
export function getSafeLogoSrc(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed)) return trimmed;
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

/**
 * Generates a clean SVG data URI monogram favicon (only alphanumeric initials allowed).
 */
export function buildDefaultFaviconDataUri(appName?: string | null): string {
  const words = (appName?.trim() || DEFAULT_APP_NAME)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const rawInitials =
    words.length >= 2 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? 'H').slice(0, 2);
  const initials = rawInitials.replace(/[^A-Z0-9]/g, '') || 'H';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1e3a8a"/><text x="32" y="34" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,sans-serif" font-size="${initials.length > 1 ? 26 : 30}" font-weight="700" fill="#ffffff" letter-spacing="-1">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function detectFaviconMime(href: string): string | undefined {
  const lower = href.toLowerCase();
  if (lower.startsWith('data:image/svg+xml')) return 'image/svg+xml';
  if (lower.startsWith('data:image/png')) return 'image/png';
  if (lower.startsWith('data:image/jpeg') || lower.startsWith('data:image/jpg')) return 'image/jpeg';
  if (lower.startsWith('data:image/webp')) return 'image/webp';
  if (lower.startsWith('data:image/gif')) return 'image/gif';
  const cleanPath = lower.split('?')[0].split('#')[0];
  if (cleanPath.endsWith('.svg')) return 'image/svg+xml';
  if (cleanPath.endsWith('.png')) return 'image/png';
  if (cleanPath.endsWith('.webp')) return 'image/webp';
  if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanPath.endsWith('.ico')) return 'image/x-icon';
  return undefined;
}

function upsertLinkIcon(rel: string, href: string, type?: string): void {
  const existing = document.head.querySelectorAll<HTMLLinkElement>(`link[rel="${rel}"]`);
  const link = existing[0] ?? document.createElement('link');
  link.rel = rel;
  if (type) {
    link.type = type;
  } else {
    link.removeAttribute('type');
  }
  if (link.getAttribute('href') !== href) {
    link.href = href;
  }
  if (!existing[0]) {
    document.head.appendChild(link);
  }
  for (let i = 1; i < existing.length; i += 1) {
    existing[i].remove();
  }
}

/**
 * Updates browser favicon links (icon, shortcut icon, apple-touch-icon) dynamically
 * from branding logo_url or falls back to the replaceable public/logo-hrga.svg & favicon PNG assets.
 */
export function updateFavicon(logoUrl?: string | null, _appName?: string | null): void {
  if (typeof document === 'undefined' || !document.head) return;
  const safeLogo = getSafeLogoSrc(logoUrl);

  if (safeLogo) {
    const mime = detectFaviconMime(safeLogo);
    upsertLinkIcon('icon', safeLogo, mime);
    upsertLinkIcon('shortcut icon', safeLogo, mime);
    upsertLinkIcon('apple-touch-icon', safeLogo, mime);
    return;
  }

  upsertLinkIcon('icon', DEFAULT_LOGO_URL, 'image/svg+xml');
  upsertLinkIcon('shortcut icon', DEFAULT_FAVICON_URL, 'image/png');
  upsertLinkIcon('apple-touch-icon', DEFAULT_APPLE_ICON_URL, 'image/png');
}
