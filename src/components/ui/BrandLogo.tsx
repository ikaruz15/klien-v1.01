import { useEffect, useMemo, useState } from 'react';
import {
  buildDefaultFaviconDataUri,
  DEFAULT_LOGO_URL,
  resolveAppName,
  resolveLogoUrl,
} from '../../utils/branding';

interface BrandLogoProps {
  settings?: { appName?: string; logoUrl?: string } | null;
  alt?: string;
  className?: string;
  ariaHidden?: boolean;
}

interface LogoCandidate {
  src: string;
  crossOrigin?: 'anonymous';
}

function isExternalHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/**
 * Reusable brand logo with CORS-safe cascading fallback:
 * 1. Custom branding logo (tries crossOrigin="anonymous" first, then standard load)
 * 2. Default local SVG asset (/logo-hrga.svg)
 * 3. Inline SVG monogram data URI (guaranteed never to break in modal/print)
 */
export function BrandLogo({
  settings,
  alt,
  className = 'h-8 w-8 object-contain rounded shrink-0',
  ariaHidden = false,
}: BrandLogoProps) {
  const appName = resolveAppName(settings);
  const customLogo = resolveLogoUrl(settings);

  const candidates = useMemo<LogoCandidate[]>(() => {
    const list: LogoCandidate[] = [];
    if (customLogo) {
      if (isExternalHttpUrl(customLogo)) {
        list.push({ src: customLogo, crossOrigin: 'anonymous' });
        list.push({ src: customLogo });
      } else {
        list.push({ src: customLogo });
      }
    }
    if (customLogo !== DEFAULT_LOGO_URL) {
      list.push({ src: DEFAULT_LOGO_URL });
    }
    list.push({ src: buildDefaultFaviconDataUri(appName) });
    return list;
  }, [customLogo, appName]);

  const [candidateIdx, setCandidateIdx] = useState(0);

  // Reset fallback index when branding source changes
  useEffect(() => {
    setCandidateIdx(0);
  }, [customLogo, appName]);

  const active = candidates[Math.min(candidateIdx, candidates.length - 1)];

  function handleError() {
    setCandidateIdx((prev) => (prev + 1 < candidates.length ? prev + 1 : prev));
  }

  return (
    <img
      src={active.src}
      alt={ariaHidden ? '' : alt ?? `Logo ${appName}`}
      aria-hidden={ariaHidden || undefined}
      referrerPolicy="no-referrer"
      crossOrigin={active.crossOrigin}
      onError={handleError}
      className={className}
    />
  );
}
