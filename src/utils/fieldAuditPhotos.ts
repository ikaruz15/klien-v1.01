import type { FieldAuditPhoto, FieldAuditRecord } from '../types/hrga';

export const MAX_FIELD_AUDIT_PHOTOS = 3;
export const MAX_AUDIT_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB before compression
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Returns normalized list of photos (up to 3) from a FieldAuditRecord,
 * falling back to legacy single photoDataUrl / photoName fields.
 */
export function getFieldAuditPhotos(
  audit: Pick<FieldAuditRecord, 'id' | 'photos' | 'photoDataUrl' | 'photoName'>
): FieldAuditPhoto[] {
  if (Array.isArray(audit.photos) && audit.photos.length > 0) {
    return audit.photos
      .filter((p) => Boolean(p && (p.url || p.storagePath)))
      .slice(0, MAX_FIELD_AUDIT_PHOTOS);
  }
  if (audit.photoDataUrl) {
    return [
      {
        id: `${audit.id}-p1`,
        url: audit.photoDataUrl,
        name: audit.photoName,
        caption: 'Foto 1',
      },
    ];
  }
  return [];
}

/**
 * Validates file type/size and compresses image via canvas so previews remain crisp
 * and safe for local cache fallback before/alongside hrga-media upload.
 */
export function validateAndCompressAuditImage(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return Promise.reject(
      new Error(`Format "${file.name}" tidak didukung. Gunakan JPG, PNG, atau WebP.`)
    );
  }
  if (file.size > MAX_AUDIT_PHOTO_BYTES) {
    return Promise.reject(
      new Error(`Ukuran "${file.name}" melebihi batas maksimal 10 MB.`)
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('File gambar tidak valid atau rusak.'));
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
