import { useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Trash2, X } from 'lucide-react';

interface ImageUploadFieldProps {
  label: string;
  helperText?: string;
  value?: string;
  fileName?: string;
  onChange: (dataUrl?: string, name?: string) => void;
  disabled?: boolean;
}

/**
 * Compresses image on client canvas so preview stays safe inside LocalStorage.
 */
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const maxDim = 900;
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

export function ImageUploadField({
  label,
  helperText = 'JPG/PNG, otomatis dikompres untuk preview sandbox.',
  value,
  fileName,
  onChange,
  disabled = false,
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Mohon pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Ukuran foto terlalu besar (maksimal 10 MB sebelum kompresi).');
      return;
    }
    try {
      const dataUrl = await compressImage(file);
      onChange(dataUrl, file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 mb-1.5">{label}</label>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        disabled={disabled}
        className="hidden"
      />

      {value ? (
        <div className="border border-slate-200 rounded-md p-2.5 bg-slate-50 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="w-16 h-16 rounded border border-slate-200 overflow-hidden shrink-0 bg-white cursor-pointer"
            title="Lihat foto penuh"
          >
            <img src={value} alt={label} className="w-full h-full object-cover" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-900 truncate">
              {fileName ?? 'Foto terlampir'}
            </p>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="text-xs text-blue-800 hover:underline mt-0.5 cursor-pointer"
            >
              Perbesar preview
            </button>
          </div>
          {!disabled && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded cursor-pointer"
                title="Ganti foto"
                aria-label="Ganti foto"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onChange(undefined, undefined)}
                className="p-2 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                title="Hapus foto"
                aria-label="Hapus foto"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="w-full min-h-16 px-4 py-3 rounded-md border border-dashed border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 flex items-center justify-center gap-2.5 text-sm text-slate-600 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="font-medium">Unggah / Ambil Foto</span>
        </button>
      )}

      {error ? (
        <p className="text-xs text-red-700 mt-1">{error}</p>
      ) : (
        <p className="text-xs text-slate-500 mt-1">{helperText}</p>
      )}

      {previewOpen && value && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {fileName ?? label}
              </p>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img src={value} alt={label} className="max-h-[75vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
