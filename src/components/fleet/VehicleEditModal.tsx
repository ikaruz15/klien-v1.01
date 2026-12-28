import { useEffect, useMemo, useState } from 'react';
import { Lock, Pencil, Save, ShieldCheck, X } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type {
  SpareKeyState,
  Vehicle,
  VehicleAvailabilityStatus,
  VehicleType,
} from '../../types/hrga';
import { buildPlannedLocationOptions } from '../../utils/placement';
import { CurrencyInput } from '../ui/CurrencyInput';
import { ImageUploadField } from '../ui/ImageUploadField';
import { SearchableSelect } from '../ui/SearchableSelect';
import { formatDateTimeId } from '../../utils/format';

const VEHICLE_TYPES: VehicleType[] = [
  'MPV',
  'SUV',
  'Pickup / Box',
  'Minibus',
  'Sedan',
  'Motor Operasional',
];

const AVAILABILITY_OPTIONS: VehicleAvailabilityStatus[] = [
  'Tersedia di Garasi',
  'Sedang Dipinjam',
  'Servis/Bengkel',
  'Nonaktif',
];

const SPARE_KEY_STATES: SpareKeyState[] = ['Ada', 'Tidak Ada', 'Hilang'];

interface VehicleEditModalProps {
  vehicle: Vehicle | null;
  onClose: () => void;
  onSave: (updated: Vehicle) => boolean;
}

function stateToLegacySpareKeyStatus(state: SpareKeyState): Vehicle['spareKeyStatus'] {
  if (state === 'Ada') return 'Tersedia di Lemari HRGA';
  return 'Tidak Ada';
}

export function VehicleEditModal({ vehicle, onClose, onSave }: VehicleEditModalProps) {
  const { db } = useHrga();
  const [form, setForm] = useState<Vehicle | null>(vehicle);
  const [error, setError] = useState<string | null>(null);

  const plannedLocationOptions = useMemo(
    () =>
      buildPlannedLocationOptions(
        db.placementLocations ?? [],
        db.locations ?? [],
        form?.plannedLocation
      ).map((name) => ({ value: name, label: name })),
    [db.placementLocations, db.locations, form?.plannedLocation]
  );

  useEffect(() => {
    setForm(vehicle ? { ...vehicle } : null);
    setError(null);
  }, [vehicle]);

  useEffect(() => {
    if (!vehicle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vehicle, onClose]);

  if (!vehicle || !form) return null;

  const setField = <K extends keyof Vehicle>(key: K, val: Vehicle[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: val } : prev));
    if (error) setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const plate = form.plateNumber.trim().toUpperCase();
    const brand = form.brandModel.trim();
    if (!plate) {
      setError('Nopol aktif wajib diisi.');
      return;
    }
    if (!brand) {
      setError('Jenis / Merk kendaraan wajib diisi.');
      return;
    }
    if (!form.stnkDueDate) {
      setError('Jatuh tempo STNK tahunan wajib diisi.');
      return;
    }
    if (!form.plate5YearDueDate) {
      setError('Masa berlaku STNK 5 tahunan wajib diisi.');
      return;
    }

    const updated: Vehicle = {
      ...form,
      // Pastikan ID Unit tidak pernah berubah agar relasi data aman
      unitCode: vehicle.unitCode,
      plateNumber: plate,
      oldPlateNumber: form.oldPlateNumber?.trim().toUpperCase() || undefined,
      brandModel: brand,
      bodyType: form.bodyType?.trim() || undefined,
      color: form.color?.trim() || undefined,
      chassisNumber: form.chassisNumber?.trim().toUpperCase() || undefined,
      engineNumber: form.engineNumber?.trim().toUpperCase() || undefined,
      ownerEntity: form.ownerEntity?.trim() || undefined,
      assetHolder: form.assetHolder?.trim() || undefined,
      bpkbNumber: form.bpkbNumber?.trim().toUpperCase() || undefined,
      bpkbLocation: form.bpkbLocation?.trim() || undefined,
      karoseriNotes: form.karoseriNotes?.trim() || undefined,
      assignedUnit: form.assignedUnit.trim() || 'Belum Ditempatkan',
      plannedLocation: form.plannedLocation?.trim() || undefined,
      placementRemarks: form.placementRemarks?.trim() || undefined,
      spareKeyStatus: stateToLegacySpareKeyStatus(form.spareKeyState),
      spareKeyLocation: form.spareKeyLocation.trim() || 'Brankas HRGA',
      notes: form.notes?.trim() || undefined,
      kirRequired: Boolean(form.kirRequired),
      kirNumber: form.kirRequired ? form.kirNumber?.trim().toUpperCase() || undefined : undefined,
      kirLastTestDate: form.kirRequired ? form.kirLastTestDate || undefined : undefined,
      kirExpiryDate: form.kirRequired ? form.kirExpiryDate || undefined : undefined,
      kirCost: form.kirRequired ? form.kirCost ?? 0 : undefined,
      kirPhotoDataUrl: form.kirRequired ? form.kirPhotoDataUrl : undefined,
      kirPhotoName: form.kirRequired ? form.kirPhotoName : undefined,
    };

    const ok = onSave(updated);
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit Master Armada ${vehicle.unitCode}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 text-blue-800">
              <Pencil className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Edit Master Armada
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {vehicle.unitCode} · {vehicle.plateNumber} · {vehicle.brandModel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal edit"
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {/* Bagian 1: Identitas & Spesifikasi */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1.5">
              1. Identitas & Spesifikasi Kendaraan
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-slate-700 mb-1">
                  <Lock className="w-3 h-3 text-slate-400" />
                  ID Unit (Terkunci)
                </label>
                <input
                  type="text"
                  value={vehicle.unitCode}
                  readOnly
                  disabled
                  className="w-full h-10 px-3 rounded-md border border-slate-200 bg-slate-100 text-sm font-mono font-semibold text-slate-600 cursor-not-allowed"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Relasi Control Card, servis, audit, & pajak tetap aman.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nopol Aktif <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.plateNumber}
                  onChange={(e) => setField('plateNumber', e.target.value.toUpperCase())}
                  required
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nopol Lama (Opsional)
                </label>
                <input
                  type="text"
                  value={form.oldPlateNumber ?? ''}
                  onChange={(e) => setField('oldPlateNumber', e.target.value.toUpperCase())}
                  placeholder="Contoh: B 1234 XYZ"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kategori <span className="text-red-600">*</span>
                </label>
                <select
                  value={form.type}
                  onChange={(e) => setField('type', e.target.value as VehicleType)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                >
                  {VEHICLE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis / Merk Kendaraan <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.brandModel}
                  onChange={(e) => setField('brandModel', e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tipe Bodi</label>
                <input
                  type="text"
                  value={form.bodyType ?? ''}
                  onChange={(e) => setField('bodyType', e.target.value)}
                  placeholder="Contoh: Box, Blind Van, SUV"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tahun</label>
                <input
                  type="number"
                  min={1980}
                  max={2100}
                  value={form.year}
                  onChange={(e) => setField('year', Number(e.target.value) || new Date().getFullYear())}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Warna</label>
                <input
                  type="text"
                  value={form.color ?? ''}
                  onChange={(e) => setField('color', e.target.value)}
                  placeholder="Contoh: Putih"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">No. Rangka</label>
                <input
                  type="text"
                  value={form.chassisNumber ?? ''}
                  onChange={(e) => setField('chassisNumber', e.target.value.toUpperCase())}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">No. Mesin</label>
                <input
                  type="text"
                  value={form.engineNumber ?? ''}
                  onChange={(e) => setField('engineNumber', e.target.value.toUpperCase())}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
            </div>
          </section>

          {/* Bagian 2: Kepemilikan & BPKB */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1.5">
              2. Kepemilikan, BPKB & Lokasi
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pemilik / PT</label>
                <input
                  type="text"
                  value={form.ownerEntity ?? ''}
                  onChange={(e) => setField('ownerEntity', e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pemegang Asset</label>
                <input
                  type="text"
                  value={form.assetHolder ?? ''}
                  onChange={(e) => setField('assetHolder', e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">No. BPKB</label>
                <input
                  type="text"
                  value={form.bpkbNumber ?? ''}
                  onChange={(e) => setField('bpkbNumber', e.target.value.toUpperCase())}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Posisi BPKB</label>
                <input
                  type="text"
                  value={form.bpkbLocation ?? ''}
                  onChange={(e) => setField('bpkbLocation', e.target.value)}
                  placeholder="Contoh: Brankas Pusat / Leasing"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lokasi Terkini (Fisik Unit)
                </label>
                <input
                  type="text"
                  value={form.assignedUnit}
                  onChange={(e) => setField('assignedUnit', e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alokasi / Rencana Penempatan (Home Branch)
                </label>
                <SearchableSelect
                  options={plannedLocationOptions}
                  value={form.plannedLocation ?? ''}
                  onChange={(val) => setField('plannedLocation', val || undefined)}
                  placeholder="Cadangan bebas (opsional)"
                  searchPlaceholder="Cari cabang / dapur..."
                  clearable
                  clearValue=""
                  clearLabel="Kosongkan (unit cadangan bebas)"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Terpisah dari lokasi fisik saat ini (berguna saat unit di Pool/Garasi/Karoseri).
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Remarks / Catatan Penempatan (Opsional)
                </label>
                <input
                  type="text"
                  value={form.placementRemarks ?? ''}
                  onChange={(e) => setField('placementRemarks', e.target.value)}
                  placeholder="Contoh: Unit milik Dapur Candi 1, parkir sementara di Pool menunggu karoseri selesai"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">KM Terakhir</label>
                <input
                  type="number"
                  min={0}
                  value={form.lastOdometerKm}
                  onChange={(e) => setField('lastOdometerKm', Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">Karoseri / Keterangan Tambahan</label>
                <input
                  type="text"
                  value={form.karoseriNotes ?? ''}
                  onChange={(e) => setField('karoseriNotes', e.target.value)}
                  placeholder="Opsional (box pendingin, modifikasi rak, dll.)"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
            </div>
          </section>

          {/* Bagian 3: Status, STNK & Kunci Cadangan */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1.5">
              3. Status Ketersediaan, STNK & Kunci Cadangan
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status Ketersediaan
                </label>
                <select
                  value={form.availabilityStatus}
                  onChange={(e) =>
                    setField('availabilityStatus', e.target.value as VehicleAvailabilityStatus)
                  }
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                >
                  {AVAILABILITY_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jatuh Tempo STNK Tahunan <span className="text-red-600">*</span>
                </label>
                <input
                  type="date"
                  value={form.stnkDueDate}
                  onChange={(e) => setField('stnkDueDate', e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Berlaku STNK 5 Thn <span className="text-red-600">*</span>
                </label>
                <input
                  type="date"
                  value={form.plate5YearDueDate}
                  onChange={(e) => setField('plate5YearDueDate', e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status Kunci Cadangan
                </label>
                <select
                  value={form.spareKeyState}
                  onChange={(e) => setField('spareKeyState', e.target.value as SpareKeyState)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                >
                  {SPARE_KEY_STATES.map((sk) => (
                    <option key={sk} value={sk}>
                      {sk}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lokasi Penyimpanan Kunci Cadangan
                </label>
                <input
                  type="text"
                  value={form.spareKeyLocation}
                  onChange={(e) => setField('spareKeyLocation', e.target.value)}
                  placeholder="Contoh: Lemari HRGA Rak A-2"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
            </div>
          </section>

          {/* Bagian 4: Data Uji KIR */}
          <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-800" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  4. Data Uji KIR
                </h3>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.kirRequired)}
                  onChange={(e) => setField('kirRequired', e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-800 focus:ring-blue-800"
                />
                Unit Wajib Uji KIR
              </label>
            </div>
            {form.kirRequired ? (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">No. Uji KIR</label>
                    <input
                      type="text"
                      value={form.kirNumber ?? ''}
                      onChange={(e) => setField('kirNumber', e.target.value.toUpperCase())}
                      placeholder="Contoh: JKT 123456"
                      className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Tgl Uji Terakhir</label>
                    <input
                      type="date"
                      value={form.kirLastTestDate ?? ''}
                      onChange={(e) => setField('kirLastTestDate', e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Masa Aktif KIR</label>
                    <input
                      type="date"
                      value={form.kirExpiryDate ?? ''}
                      onChange={(e) => setField('kirExpiryDate', e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Biaya Uji KIR</label>
                    <CurrencyInput
                      value={form.kirCost ?? 0}
                      onChange={(v) => setField('kirCost', v)}
                      placeholder="0"
                    />
                  </div>
                </div>
                <ImageUploadField
                  label="Foto Buku KIR (Opsional)"
                  helperText="JPG/PNG, otomatis dikompres untuk preview & tersimpan aman."
                  value={form.kirPhotoDataUrl}
                  fileName={form.kirPhotoName}
                  onChange={(dataUrl, name) => {
                    setForm((prev) =>
                      prev
                        ? { ...prev, kirPhotoDataUrl: dataUrl, kirPhotoName: name }
                        : prev
                    );
                  }}
                />
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Unit ini ditandai tidak wajib Uji KIR. Centang kotak di atas bila kendaraan memerlukan pencatatan buku KIR dan pengingat jatuh tempo.
              </p>
            )}
          </section>

          {/* Catatan umum */}
          <section>
            <label className="block text-xs font-medium text-slate-700 mb-1">Catatan Unit (Opsional)</label>
            <textarea
              rows={2}
              value={form.notes ?? ''}
              onChange={(e) => setField('notes', e.target.value)}
              placeholder="Catatan tambahan kondisi atau riwayat khusus unit..."
              className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-y"
            />
          </section>

          {/* Audit metadata info */}
          {(vehicle.updatedBy || vehicle.updatedAt) && (
            <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              Terakhir diperbarui
              {vehicle.updatedBy ? ` oleh ${vehicle.updatedBy}` : ''}
              {vehicle.updatedAt ? ` · ${formatDateTimeId(vehicle.updatedAt)}` : ''}
            </div>
          )}

          {/* Footer actions */}
          <div className="sticky bottom-0 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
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
