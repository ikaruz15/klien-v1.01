import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, Lock, Trash2, X } from 'lucide-react';
import type { Vehicle } from '../../types/hrga';

export type VehicleLifecycleAction = 'deactivate' | 'reactivate' | 'delete';

export interface VehicleLifecycleTarget {
  kind: VehicleLifecycleAction;
  vehicle: Vehicle;
}

interface VehicleLifecycleModalProps {
  target: VehicleLifecycleTarget | null;
  historyBreakdown?: string;
  onClose: () => void;
  onConfirm: (kind: VehicleLifecycleAction, vehicleId: string, reason: string) => boolean;
}

const QUICK_REASONS_ARCHIVE = ['Dijual', 'Ditarik vendor', 'Rusak berat', 'Salah input'];
const QUICK_REASONS_DELETE = ['Salah input', 'Data duplikat', 'Unit uji coba'];

export function VehicleLifecycleModal({
  target,
  historyBreakdown,
  onClose,
  onConfirm,
}: VehicleLifecycleModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (target) {
      setReason('');
      setError('');
    }
  }, [target]);

  if (!target) return null;

  const { kind, vehicle } = target;
  const requiresReason = kind === 'deactivate' || kind === 'delete';

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (requiresReason && !trimmed) {
      setError('Catatan alasan wajib diisi agar tercatat di Audit Log.');
      return;
    }
    const ok = onConfirm(
      kind,
      vehicle.id,
      trimmed || 'Diaktifkan kembali untuk operasional.'
    );
    if (ok) {
      setReason('');
      setError('');
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehicle-lifecycle-modal-title"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border border-slate-200 rounded-md overflow-hidden shadow-xl"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {kind === 'deactivate' ? (
              <Archive className="w-4 h-4 text-amber-700 shrink-0" />
            ) : kind === 'reactivate' ? (
              <ArchiveRestore className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Trash2 className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <h3
              id="vehicle-lifecycle-modal-title"
              className="text-sm font-semibold text-slate-900 truncate"
            >
              {kind === 'deactivate'
                ? 'Nonaktifkan / Arsipkan Unit Armada'
                : kind === 'reactivate'
                  ? 'Aktifkan Kembali Unit Armada'
                  : 'Hapus Permanen Unit Armada'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-md bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold">
                {vehicle.unitCode}
              </span>
              <p className="font-semibold text-slate-900">
                <span className="font-mono">{vehicle.plateNumber}</span> — {vehicle.brandModel} (
                {vehicle.year})
              </p>
            </div>
            <p className="text-slate-600 leading-relaxed">
              {kind === 'deactivate'
                ? 'Status unit diubah menjadi Nonaktif dan disembunyikan dari form operasional baru. Seluruh riwayat servis, peminjaman, audit lapangan, dan Control Card tetap tersimpan utuh.'
                : kind === 'reactivate'
                  ? 'Status unit akan kembali menjadi "Tersedia di Garasi" dan kembali tampil di seluruh form operasional.'
                  : 'Data master unit akan dihapus permanen dari penyimpanan lokal dan Supabase Cloud karena belum memiliki riwayat transaksi. Catatan penghapusan tetap disimpan di Audit Log.'}
            </p>
            {kind === 'deactivate' && historyBreakdown && (
              <p className="text-[11px] text-amber-800 pt-0.5 flex items-center gap-1">
                <Lock className="w-3 h-3 shrink-0" />
                Riwayat yang tetap aman tersimpan: {historyBreakdown}
              </p>
            )}
          </div>

          {requiresReason && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-600">Pilih alasan cepat:</p>
              <div className="flex flex-wrap gap-1.5">
                {(kind === 'deactivate' ? QUICK_REASONS_ARCHIVE : QUICK_REASONS_DELETE).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setReason(preset);
                        setError('');
                      }}
                      className={`px-2.5 py-1 rounded border text-xs cursor-pointer transition-colors ${
                        reason === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="vehicle-lifecycle-reason"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Catatan Alasan {requiresReason ? '*' : '(Opsional)'}
            </label>
            <textarea
              id="vehicle-lifecycle-reason"
              rows={2}
              required={requiresReason}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder={
                kind === 'deactivate'
                  ? 'Contoh: Unit dijual per Desember 2026 / ditarik vendor sewa'
                  : kind === 'reactivate'
                    ? 'Contoh: Selesai masa istirahat / kembali operasional cabang'
                    : 'Contoh: Salah input plat nomor saat pendaftaran awal'
              }
              className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
            {error && <p className="text-xs text-red-700 mt-1">{error}</p>}
            <p className="text-[11px] text-slate-500 mt-1">
              Tindakan, nama petugas, waktu, dan alasan akan dicatat otomatis di Audit Log Armada.
            </p>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className={`px-4 py-2 rounded-md text-xs font-medium text-white cursor-pointer ${
              kind === 'delete'
                ? 'bg-red-700 hover:bg-red-800'
                : kind === 'deactivate'
                  ? 'bg-amber-700 hover:bg-amber-800'
                  : 'bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            {kind === 'deactivate'
              ? 'Ya, Nonaktifkan'
              : kind === 'reactivate'
                ? 'Aktifkan Kembali'
                : 'Ya, Hapus Permanen'}
          </button>
        </div>
      </form>
    </div>
  );
}
