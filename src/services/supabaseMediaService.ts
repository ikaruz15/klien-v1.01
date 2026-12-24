import { formatSupabaseError, requireSupabase } from '../lib/supabaseClient';

export const HRGA_MEDIA_BUCKET = 'hrga-media';
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedMediaMime = (typeof ALLOWED_MEDIA_MIME_TYPES)[number];

const MIME_TO_EXT: Record<AllowedMediaMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/** Signed URL validity window: 1 hour; refreshed automatically 5 minutes before expiry. */
const SIGNED_URL_TTL_SECONDS = 3600;
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

interface CachedSignedUrl {
  url: string;
  expiresAtMs: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();

export type MediaFolder = 'fleet-logs' | 'loans' | 'building-tickets' | 'branding';

export interface UploadedMediaResult {
  path: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  signedUrl: string;
}

function sanitizeSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'file';
}

export function validateMediaFile(mimeType: string, sizeBytes: number): AllowedMediaMime {
  const normalized = mimeType.trim().toLowerCase();
  if (!ALLOWED_MEDIA_MIME_TYPES.includes(normalized as AllowedMediaMime)) {
    throw new Error(
      'Tipe file tidak didukung. Gunakan foto JPG, PNG, WebP, atau dokumen PDF.'
    );
  }
  if (sizeBytes <= 0) {
    throw new Error('File lampiran kosong.');
  }
  if (sizeBytes > MAX_MEDIA_BYTES) {
    throw new Error('Ukuran file maksimal 5 MB. Kompres foto terlebih dahulu sebelum diunggah.');
  }
  return normalized as AllowedMediaMime;
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Format lampiran tidak valid.');
  }
  const mimeType = match[1];
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mimeType }), mimeType };
}

/**
 * Uploads a File/Blob or Base64 data URL into private bucket `hrga-media`
 * after strict MIME type & size validation.
 */
export async function uploadMediaAttachment(params: {
  folder: MediaFolder;
  recordId: string;
  fileName: string;
  file?: File | Blob;
  dataUrl?: string;
}): Promise<UploadedMediaResult> {
  const client = requireSupabase();
  let blob: Blob;
  let mimeType: string;

  if (params.file) {
    blob = params.file;
    mimeType = params.file.type || '';
  } else if (params.dataUrl) {
    const converted = dataUrlToBlob(params.dataUrl);
    blob = converted.blob;
    mimeType = converted.mimeType;
  } else {
    throw new Error('Tidak ada file lampiran untuk diunggah.');
  }

  const validMime = validateMediaFile(mimeType, blob.size);
  const ext = MIME_TO_EXT[validMime];
  const safeRecord = sanitizeSegment(params.recordId);
  const baseName = sanitizeSegment(params.fileName.replace(/\.[^.]+$/, ''));
  const objectPath = `${params.folder}/${safeRecord}/${Date.now()}-${baseName}.${ext}`;

  const { error } = await client.storage
    .from(HRGA_MEDIA_BUCKET)
    .upload(objectPath, blob, {
      contentType: validMime,
      upsert: false,
      cacheControl: '3600',
    });

  if (error) {
    throw new Error(formatSupabaseError(error, 'Gagal mengunggah foto ke penyimpanan cloud.').message);
  }

  const signedMap = await getSignedMediaUrls([objectPath], true);
  const signedUrl = signedMap.get(objectPath) ?? '';
  if (!signedUrl) {
    throw new Error('File berhasil diunggah, tetapi gagal membuat tautan pratinjau aman.');
  }

  return {
    path: objectPath,
    fileName: params.fileName,
    mimeType: validMime,
    sizeBytes: blob.size,
    signedUrl,
  };
}

/**
 * Batch signed URL resolver with in-memory expiry cache.
 * Automatically refreshes URLs 5 minutes before expiry so historical photos never break.
 */
export async function getSignedMediaUrls(
  paths: Array<string | null | undefined>,
  forceRefresh = false
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniquePaths = Array.from(
    new Set(paths.map((p) => (typeof p === 'string' ? p.trim() : '')).filter(Boolean))
  );
  if (uniquePaths.length === 0) return result;

  const now = Date.now();
  const toFetch: string[] = [];

  for (const path of uniquePaths) {
    // Allow already-valid external URLs to pass through untouched
    if (/^https?:\/\//i.test(path) || path.startsWith('data:')) {
      result.set(path, path);
      continue;
    }
    const cached = signedUrlCache.get(path);
    if (!forceRefresh && cached && cached.expiresAtMs - now > REFRESH_BUFFER_MS) {
      result.set(path, cached.url);
    } else {
      toFetch.push(path);
    }
  }

  if (toFetch.length === 0) return result;

  const client = requireSupabase();
  // Batch in chunks of 100 paths to stay comfortably under API limits
  const chunkSize = 100;
  for (let i = 0; i < toFetch.length; i += chunkSize) {
    const chunk = toFetch.slice(i, i + chunkSize);
    const { data, error } = await client.storage
      .from(HRGA_MEDIA_BUCKET)
      .createSignedUrls(chunk, SIGNED_URL_TTL_SECONDS);

    if (error || !data) {
      continue;
    }

    const expiresAtMs = Date.now() + SIGNED_URL_TTL_SECONDS * 1000;
    for (const item of data) {
      if (item.path && item.signedUrl) {
        signedUrlCache.set(item.path, { url: item.signedUrl, expiresAtMs });
        result.set(item.path, item.signedUrl);
      }
    }
  }

  return result;
}

export async function getSignedMediaUrl(
  path: string | null | undefined,
  forceRefresh = false
): Promise<string> {
  if (!path) return '';
  const map = await getSignedMediaUrls([path], forceRefresh);
  return map.get(path.trim()) ?? '';
}

export async function deleteMediaAttachment(path: string | null | undefined): Promise<void> {
  if (!path || /^https?:\/\//i.test(path) || path.startsWith('data:')) return;
  const client = requireSupabase();
  const cleanPath = path.trim();
  const { error } = await client.storage.from(HRGA_MEDIA_BUCKET).remove([cleanPath]);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Gagal menghapus file lampiran.').message);
  }
  signedUrlCache.delete(cleanPath);
}

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}
