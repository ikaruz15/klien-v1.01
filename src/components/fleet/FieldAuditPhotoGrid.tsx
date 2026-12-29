import { useRef, useState } from 'react';
import { Camera, Image as ImageIcon, RefreshCw, Trash2, X } from 'lucide-react';
import type { FieldAuditPhoto } from '../../types/hrga';
import {
  MAX_FIELD_AUDIT_PHOTOS,
  validateAndCompressAuditImage,
} from '../../utils/fieldAuditPhotos';

interface FieldAuditPhotoGridProps {
  photos: FieldAuditPhoto[];
  onChange: (next: FieldAuditPhoto[]) => void;
  disabled?: boolean;
}

function makePhotoId(): string {
  return `ph-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function FieldAuditPhotoGrid({
  photos,
  onChange,
  disabled = false,
}: FieldAuditPhotoGridProps) {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<FieldAuditPhoto | null>(null);

  const remaining = Math.max(0, MAX_FIELD_AUDIT_PHOTOS - photos.length);

  async function handleAddFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const files = Array.from(fileList);
    if (remaining <= 0) {
      setError(`Maksimal ${MAX_FIELD_AUDIT_PHOTOS} foto bukti per audit.`);
      return;
    }

    let warningMsg: string | null = null;
    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      warningMsg = `Maksimal ${MAX_FIELD_AUDIT_PHOTOS} foto per audit. Hanya ${remaining} file pertama yang ditambahkan.`;
    }

    setProcessing(true);
    const added: FieldAuditPhoto[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < toProcess.length; i++) {
        const file = toProcess[i];
        try {
          const dataUrl = await validateAndCompressAuditImage(file);
          const nextNum = photos.length + added.length + 1;
          added.push({
            id: makePhotoId(),
            url: dataUrl,
            name: file.name,
            caption: `Foto ${nextNum}`,
          });
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Gagal memproses "${file.name}".`);
        }
      }
      if (added.length > 0) {
        onChange([...photos, ...added].slice(0, MAX_FIELD_AUDIT_PHOTOS));
      }
      if (errors.length > 0) {
        setError(errors.join(' '));
      } else if (warningMsg) {
        setError(warningMsg);
      }
    } finally {
      setProcessing(false);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  }

  async function handleReplaceFile(fileList: FileList | null) {
    const file = fileList?.[0];
    const targetIdx = replaceIndex;
    setReplaceIndex(null);
    if (replaceInputRef.current) replaceInputRef.current.value = '';
    if (!file || targetIdx === null || !photos[targetIdx]) return;

    setError(null);
    setProcessing(true);
    try {
      const dataUrl = await validateAndCompressAuditImage(file);
      const next = photos.map((p, idx) =>
        idx === targetIdx
          ? {
              ...p,
              url: dataUrl,
              name: file.name,
              storagePath: undefined,
            }
          : p
      );
      onChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti foto.');
    } finally {
      setProcessing(false);
    }
  }

  function handleCaptionChange(idx: number, caption: string) {
    onChange(photos.map((p, i) => (i === idx ? { ...p, caption } : p)));
  }

  function handleRemove(idx: number) {
    onChange(photos.filter((_, i) => i !== idx));
    setError(null);
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          Foto Bukti Audit (Maksimal {MAX_FIELD_AUDIT_PHOTOS} Foto, Opsional)
        </label>
        <span className="text-[11px] font-mono tabular-nums text-slate-500">
          {photos.length} / {MAX_FIELD_AUDIT_PHOTOS} foto
        </span>
      </div>

      {/* Hidden inputs */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={(e) => void handleAddFiles(e.target.files)}
        disabled={disabled || processing || remaining === 0}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={(e) => void handleAddFiles(e.target.files)}
        disabled={disabled || processing || remaining === 0}
        className="hidden"
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void handleReplaceFile(e.target.files)}
        disabled={disabled || processing}
        className="hidden"
      />

      {/* Uploaded photo preview grid */}
      {photos.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {photos.map((photo, idx) => (
            <div
              key={photo.id}
              className="border border-slate-200 rounded-md overflow-hidden bg-white flex flex-col"
            >
              <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden group">
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(photo)}
                  className="w-full h-full block cursor-pointer"
                  title="Perbesar foto"
                >
                  <img
                    src={photo.url}
                    alt={photo.caption || photo.name || `Foto ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-semibold leading-none">
                  Foto {idx + 1}
                </span>
                {!disabled && (
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceIndex(idx);
                        replaceInputRef.current?.click();
                      }}
                      className="p-1.5 rounded bg-white/95 hover:bg-white text-slate-700 border border-slate-200 shadow-xs cursor-pointer"
                      title={`Ganti Foto ${idx + 1}`}
                      aria-label={`Ganti Foto ${idx + 1}`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      className="p-1.5 rounded bg-white/95 hover:bg-red-50 text-red-700 border border-slate-200 shadow-xs cursor-pointer"
                      title={`Hapus Foto ${idx + 1}`}
                      aria-label={`Hapus Foto ${idx + 1}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="p-2 space-y-1">
                <input
                  type="text"
                  maxLength={80}
                  value={photo.caption ?? ''}
                  disabled={disabled}
                  onChange={(e) => handleCaptionChange(idx, e.target.value)}
                  placeholder={`Caption Foto ${idx + 1} (opsional)`}
                  aria-label={`Label atau caption Foto ${idx + 1}`}
                  className="w-full h-8 px-2 rounded border border-slate-200 bg-slate-50 focus:bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
                {photo.name && (
                  <p className="text-[10px] text-slate-400 truncate" title={photo.name}>
                    {photo.name}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add buttons while slots remain */}
      {remaining > 0 && !disabled && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={processing}
            onClick={() => cameraInputRef.current?.click()}
            className="min-h-11 px-3 py-2.5 rounded-md border border-dashed border-slate-300 bg-white hover:bg-slate-50 hover:border-blue-400 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-700 font-medium cursor-pointer disabled:opacity-60 transition-colors"
          >
            <Camera className="w-4 h-4 text-blue-800 shrink-0" />
            <span>{processing ? 'Memproses foto...' : `Ambil Kamera (${remaining} slot tersisa)`}</span>
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={() => galleryInputRef.current?.click()}
            className="min-h-11 px-3 py-2.5 rounded-md border border-dashed border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-700 font-medium cursor-pointer disabled:opacity-60 transition-colors"
          >
            <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" />
            <span>{processing ? 'Memproses foto...' : 'Pilih dari Galeri / File'}</span>
          </button>
        </div>
      )}

      {error ? (
        <p className="text-xs text-red-700">{error}</p>
      ) : (
        <p className="text-[11px] text-slate-500">
          Format JPG, PNG, atau WebP (maks. 10 MB per file sebelum kompresi otomatis). Tersimpan ke bucket <span className="font-mono">hrga-media</span> atau cadangan lokal.
        </p>
      )}

      {/* Lightbox preview */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {previewPhoto.caption || previewPhoto.name || 'Preview Foto'}
              </p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.caption || previewPhoto.name || 'Preview Foto'}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
