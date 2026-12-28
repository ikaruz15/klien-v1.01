import { useEffect, useMemo, useState } from 'react';
import { Building2, Save, X } from 'lucide-react';
import type {
  AssetCategory,
  BuildingConditionStatus,
  BuildingLocation,
} from '../../types/hrga';
import { SearchableSelect } from '../ui/SearchableSelect';
import { formatDateTimeId } from '../../utils/format';

const CONDITION_OPTIONS: BuildingConditionStatus[] = [
  'Baik',
  'Perlu Perhatian',
  'Perbaikan',
  'Nonaktif',
];

interface BuildingLocationEditModalProps {
  location: BuildingLocation | null;
  categories: AssetCategory[];
  onClose: () => void;
  onSave: (updated: BuildingLocation) => boolean;
}

export function BuildingLocationEditModal({
  location,
  categories,
  onClose,
  onSave,
}: BuildingLocationEditModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [areasText, setAreasText] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [conditionStatus, setConditionStatus] = useState<BuildingConditionStatus>('Baik');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!location) return;
    setName(location.name);
    setAddress(location.address ?? '');
    setAreasText((location.areas ?? []).join(', '));
    setCategoryId(location.categoryId ?? '');
    setConditionStatus(location.conditionStatus ?? 'Baik');
    setNotes(location.notes ?? '');
    setError(null);
  }, [location]);

  useEffect(() => {
    if (!location) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [location, onClose]);

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: c.description || undefined,
      })),
    [categories]
  );

  if (!location) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Nama lokasi / gedung wajib diisi.');
      return;
    }
    const parsedAreas = areasText
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    const updated: BuildingLocation = {
      ...location,
      name: trimmedName,
      address: address.trim(),
      areas: parsedAreas.length > 0 ? parsedAreas : ['Area Umum'],
      categoryId: categoryId || undefined,
      conditionStatus,
      notes: notes.trim() || undefined,
    };

    const ok = onSave(updated);
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit Master Bangunan ${location.name}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 text-blue-800">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Edit Master Bangunan & Fasilitas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">{location.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal edit bangunan"
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lokasi / Gedung <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              required
              className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Alamat Lengkap</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat gedung / cabang..."
              className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Area / Ruangan <span className="text-slate-400 font-normal">(pisahkan dengan koma atau baris baru)</span>
            </label>
            <textarea
              rows={3}
              value={areasText}
              onChange={(e) => setAreasText(e.target.value)}
              placeholder="Lobi Utama, Ruang Rapat, Gudang, Toilet Lantai 1"
              className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kategori Aset Default (Opsional)
              </label>
              <SearchableSelect
                options={categoryOptions}
                value={categoryId}
                onChange={setCategoryId}
                placeholder="Pilih kategori..."
                searchPlaceholder="Cari kategori..."
                clearable
                clearValue=""
                clearLabel="Kosongkan kategori"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Status Kondisi
              </label>
              <select
                value={conditionStatus}
                onChange={(e) => setConditionStatus(e.target.value as BuildingConditionStatus)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              >
                {CONDITION_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Catatan (Opsional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan fasilitas, PIC gedung, atau jadwal perawatan..."
              className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-y"
            />
          </div>

          {(location.updatedBy || location.updatedAt) && (
            <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              Terakhir diperbarui
              {location.updatedBy ? ` oleh ${location.updatedBy}` : ''}
              {location.updatedAt ? ` · ${formatDateTimeId(location.updatedAt)}` : ''}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="h-10 px-4 rounded-md bg-blue-800 text-white text-sm font-semibold hover:bg-blue-900 transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Simpan Perubahan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
