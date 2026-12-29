import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Gauge,
  KeyRound,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type {
  FieldAuditChecklist,
  FieldAuditPhoto,
  FieldAuditRecord,
  PhysicalConditionStatus,
  SpareKeyState,
} from '../../types/hrga';
import { formatDateId, formatNumberId, getTodayIsoDate } from '../../utils/format';
import { getFieldAuditPhotos, MAX_FIELD_AUDIT_PHOTOS } from '../../utils/fieldAuditPhotos';
import { isAdminOrDev } from '../../utils/permissions';
import { SearchableSelect } from '../ui/SearchableSelect';
import { FieldAuditPhotoGrid } from './FieldAuditPhotoGrid';
import { SpareKeyBadge } from '../ui/UnitBadges';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface FieldAuditPanelProps {
  onOpenControlCard: (vehicleId: string, mode: 'general' | 'service') => void;
}

const CHECKLIST_ITEMS: Array<{ key: keyof FieldAuditChecklist; label: string; hint: string }> = [
  { key: 'body', label: 'Bodi & Eksterior', hint: 'Cat, kaca, spion, bumper, box' },
  { key: 'tires', label: 'Ban & Tekanan', hint: 'Alur ban, velg, tekanan, ban serep' },
  { key: 'brakes', label: 'Rem & Kaki-kaki', hint: 'Rem utama, rem tangan, suspensi' },
  { key: 'lights', label: 'Lampu & Kelistrikan', hint: 'Lampu utama, sein, rem, klakson, aki' },
  { key: 'interior', label: 'Interior & Kabin', hint: 'Jok, AC, sabuk pengaman, kebersihan' },
  { key: 'engine', label: 'Mesin, Oli & Cairan', hint: 'Suara mesin, oli, radiator, air wiper' },
];

const CONDITION_OPTIONS: PhysicalConditionStatus[] = ['Baik', 'Perlu Perhatian', 'Rusak'];
const SPARE_KEY_OPTIONS: SpareKeyState[] = ['Ada', 'Tidak Ada', 'Hilang'];

function computeOverallCondition(checklist: FieldAuditChecklist): PhysicalConditionStatus {
  const vals = Object.values(checklist);
  if (vals.includes('Rusak')) return 'Rusak';
  if (vals.includes('Perlu Perhatian')) return 'Perlu Perhatian';
  return 'Baik';
}

function defaultChecklist(): FieldAuditChecklist {
  return {
    body: 'Baik',
    tires: 'Baik',
    brakes: 'Baik',
    lights: 'Baik',
    interior: 'Baik',
    engine: 'Baik',
  };
}

function ConditionBadge({ status }: { status: PhysicalConditionStatus }) {
  const styles =
    status === 'Baik'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : status === 'Perlu Perhatian'
        ? 'bg-amber-50 text-amber-900 border-amber-200'
        : 'bg-red-50 text-red-800 border-red-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${styles}`}
    >
      {status}
    </span>
  );
}

export function FieldAuditPanel({ onOpenControlCard }: FieldAuditPanelProps) {
  const { db, role, session, addFieldAudit, deleteFieldAudit, notify } = useHrga();
  const canDelete = isAdminOrDev(role);
  const autoInspectorName = session?.user?.fullName || session?.user?.username || 'Petugas HRGA';

  const audits = useMemo(
    () =>
      [...(db.fieldAudits ?? [])].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
    [db.fieldAudits]
  );

  const [subView, setSubView] = useState<'form' | 'history'>(() =>
    role === 'field' || audits.length === 0 ? 'form' : 'history'
  );

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [conditionFilter, setConditionFilter] = useState<'all' | PhysicalConditionStatus>('all');
  const [previewGallery, setPreviewGallery] = useState<{
    photos: FieldAuditPhoto[];
    index: number;
    auditCode: string;
  } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Form state
  const activeVehicles = useMemo(
    () => db.vehicles.filter((v) => v.availabilityStatus !== 'Nonaktif'),
    [db.vehicles]
  );
  const [vehicleId, setVehicleId] = useState<string>(activeVehicles[0]?.id ?? '');
  const [auditDate, setAuditDate] = useState(getTodayIsoDate());
  const [odometerKm, setOdometerKm] = useState<number>(activeVehicles[0]?.lastOdometerKm ?? 0);
  const [checklist, setChecklist] = useState<FieldAuditChecklist>(defaultChecklist);
  const [spareKeyState, setSpareKeyState] = useState<SpareKeyState>(
    activeVehicles[0]?.spareKeyState ?? 'Ada'
  );
  const [spareKeyLocation, setSpareKeyLocation] = useState<string>(
    activeVehicles[0]?.spareKeyLocation ?? 'Brankas HRGA'
  );
  const [findings, setFindings] = useState('');
  const [photos, setPhotos] = useState<FieldAuditPhoto[]>([]);

  useEffect(() => {
    if (!vehicleId && activeVehicles.length > 0) {
      const first = activeVehicles[0];
      setVehicleId(first.id);
      setOdometerKm(first.lastOdometerKm);
      setSpareKeyState(first.spareKeyState);
      setSpareKeyLocation(first.spareKeyLocation);
    }
  }, [activeVehicles, vehicleId]);

  const vehicleOptions = useMemo(
    () =>
      activeVehicles.map((v) => ({
        value: v.id,
        label: `${v.unitCode} · ${v.plateNumber}`,
        subtitle: `${v.brandModel} · ${v.assignedUnit}`,
        keywords: `${v.oldPlateNumber ?? ''} ${v.type} ${v.assetHolder ?? ''} ${v.assignedUnit}`,
      })),
    [activeVehicles]
  );

  const selectedVehicle = useMemo(
    () => activeVehicles.find((v) => v.id === vehicleId) ?? null,
    [activeVehicles, vehicleId]
  );

  const overallCondition = useMemo(() => computeOverallCondition(checklist), [checklist]);

  function handleVehiclePick(nextId: string) {
    setVehicleId(nextId);
    const v = activeVehicles.find((item) => item.id === nextId);
    if (v) {
      setOdometerKm(v.lastOdometerKm);
      setSpareKeyState(v.spareKeyState);
      setSpareKeyLocation(v.spareKeyLocation);
    }
  }

  function setItemCondition(key: keyof FieldAuditChecklist, val: PhysicalConditionStatus) {
    setChecklist((prev) => ({ ...prev, [key]: val }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedVehicle) {
      notify('error', 'Validasi gagal', 'Pilih unit kendaraan terlebih dahulu.');
      return;
    }
    if (!auditDate) {
      notify('error', 'Validasi gagal', 'Tanggal pemeriksaan wajib diisi.');
      return;
    }
    const sanitizedPhotos = photos.slice(0, MAX_FIELD_AUDIT_PHOTOS);
    const ok = addFieldAudit({
      date: auditDate,
      vehicleId: selectedVehicle.id,
      unitCode: selectedVehicle.unitCode,
      plateNumber: selectedVehicle.plateNumber,
      inspectorName: autoInspectorName,
      odometerKm: Math.max(0, Math.round(Number(odometerKm) || 0)),
      checklist,
      overallCondition,
      spareKeyState,
      spareKeyLocation: spareKeyLocation.trim() || 'Brankas HRGA',
      findings: findings.trim(),
      photos: sanitizedPhotos.length > 0 ? sanitizedPhotos : undefined,
      photoDataUrl: sanitizedPhotos[0]?.url,
      photoName: sanitizedPhotos[0]?.name,
    });
    if (ok) {
      setFindings('');
      setPhotos([]);
      setChecklist(defaultChecklist());
      setAuditDate(getTodayIsoDate());
      setSubView('history');
    }
  }

  const filteredAudits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audits.filter((a) => {
      if (conditionFilter !== 'all' && a.overallCondition !== conditionFilter) return false;
      if (q) {
        const captions = getFieldAuditPhotos(a)
          .map((p) => `${p.caption ?? ''} ${p.name ?? ''}`)
          .join(' ');
        const hay = `${a.auditCode} ${a.unitCode} ${a.plateNumber} ${a.inspectorName} ${a.spareKeyState} ${a.spareKeyLocation} ${a.findings} ${a.overallCondition} ${captions}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [audits, searchQuery, conditionFilter]);

  function summarizeIssues(audit: FieldAuditRecord): string {
    const damaged: string[] = [];
    const attention: string[] = [];
    for (const item of CHECKLIST_ITEMS) {
      const val = audit.checklist[item.key];
      if (val === 'Rusak') damaged.push(item.label);
      else if (val === 'Perlu Perhatian') attention.push(item.label);
    }
    const parts: string[] = [];
    if (damaged.length > 0) parts.push(`Rusak: ${damaged.join(', ')}`);
    if (attention.length > 0) parts.push(`Perhatian: ${attention.join(', ')}`);
    return parts.length > 0 ? parts.join(' · ') : 'Seluruh poin fisik dalam kondisi baik';
  }

  return (
    <div className="space-y-4">
      {/* Sub-view switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-md self-start">
          <button
            type="button"
            onClick={() => setSubView('form')}
            className={`min-h-9 px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
              subView === 'form'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Input Audit Baru
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`min-h-9 px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
              subView === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Riwayat Audit ({audits.length})
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Setiap audit otomatis terhubung ke <strong className="text-slate-700">Control Card Umum</strong> &amp; sinkron status kunci cadangan.
        </p>
      </div>

      {subView === 'form' && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-md overflow-hidden max-w-3xl"
        >
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Form Audit Lapangan Kendaraan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dirancang nyaman untuk HP. KM unit dan status kunci cadangan ikut diperbarui otomatis.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Hasil Umum:</span>
              <ConditionBadge status={overallCondition} />
            </div>
          </div>

          {activeVehicles.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada unit armada aktif untuk diaudit.
            </div>
          ) : (
            <div className="p-4 sm:p-5 space-y-5">
              {/* Identitas Unit & Pemeriksa */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Pilih Unit Armada *
                  </label>
                  <SearchableSelect
                    id="audit-vehicle"
                    options={vehicleOptions}
                    value={vehicleId}
                    onChange={handleVehiclePick}
                    placeholder="Pilih unit kendaraan..."
                    searchPlaceholder="Ketik GA-001, plat nomor, merk, atau lokasi..."
                  />
                  {selectedVehicle && (
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      {selectedVehicle.brandModel} · Lokasi: {selectedVehicle.assignedUnit} · KM terakhir:{' '}
                      <span className="font-mono font-medium text-slate-700">
                        {formatNumberId(selectedVehicle.lastOdometerKm)} km
                      </span>
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="audit-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tanggal Pemeriksaan *
                  </label>
                  <input
                    id="audit-date"
                    type="date"
                    required
                    value={auditDate}
                    onChange={(e) => setAuditDate(e.target.value)}
                    className="w-full min-h-11 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                  />
                </div>

                <div>
                  <label htmlFor="audit-inspector" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Pemeriksa (otomatis)
                  </label>
                  <input
                    id="audit-inspector"
                    type="text"
                    readOnly
                    value={autoInspectorName}
                    className="w-full min-h-11 px-3 rounded-md border border-slate-200 bg-slate-50 text-sm text-slate-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="audit-km" className="block text-xs font-medium text-slate-700 mb-1.5">
                    KM Terkini (Odometer) *
                  </label>
                  <div className="relative">
                    <Gauge className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="audit-km"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      required
                      value={odometerKm}
                      onChange={(e) => setOdometerKm(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full min-h-11 pl-9 pr-12 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                    />
                    <span className="text-xs font-mono text-slate-500 absolute right-3 top-1/2 -translate-y-1/2">
                      km
                    </span>
                  </div>
                </div>
              </div>

              {/* Checklist Kondisi Fisik */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                    Checklist Kondisi Fisik
                  </h3>
                  <span className="text-[11px] text-slate-500">Pilih status tiap bagian</span>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
                  {CHECKLIST_ITEMS.map((item) => {
                    const current = checklist[item.key];
                    return (
                      <div
                        key={item.key}
                        className="p-3 sm:p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">{item.label}</p>
                          <p className="text-[11px] text-slate-500">{item.hint}</p>
                        </div>
                        <div className="grid grid-cols-3 sm:flex items-center gap-1.5 shrink-0">
                          {CONDITION_OPTIONS.map((opt) => {
                            const active = current === opt;
                            const activeCls =
                              opt === 'Baik'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : opt === 'Perlu Perhatian'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-red-700 text-white border-red-700';
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setItemCondition(item.key, opt)}
                                className={`min-h-10 sm:min-h-9 px-2 sm:px-2.5 rounded border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                                  active
                                    ? activeCls
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {opt === 'Perlu Perhatian' ? 'Perhatian' : opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Status & Lokasi Kunci Cadangan */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-slate-500" />
                  <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                    Kunci Cadangan
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Status Kunci Cadangan
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SPARE_KEY_OPTIONS.map((st) => {
                        const active = spareKeyState === st;
                        const activeCls =
                          st === 'Ada'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : st === 'Tidak Ada'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-red-700 text-white border-red-700';
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setSpareKeyState(st)}
                            className={`min-h-11 px-2 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                              active
                                ? activeCls
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="audit-key-loc" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Lokasi Kunci Cadangan
                    </label>
                    <input
                      id="audit-key-loc"
                      type="text"
                      value={spareKeyLocation}
                      onChange={(e) => setSpareKeyLocation(e.target.value)}
                      placeholder="Contoh: Brankas HRGA · Rak A-01"
                      className="w-full min-h-11 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                    />
                  </div>
                </div>
              </div>

              {/* Temuan & Foto Bukti */}
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div>
                  <label htmlFor="audit-findings" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Catatan Temuan
                  </label>
                  <textarea
                    id="audit-findings"
                    rows={3}
                    value={findings}
                    onChange={(e) => setFindings(e.target.value)}
                    placeholder="Contoh: Ban belakang kiri mulai tipis, lampu sein kanan agak redup..."
                    className="w-full p-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                  />
                </div>

                <FieldAuditPhotoGrid photos={photos} onChange={setPhotos} />
              </div>
            </div>
          )}

          {activeVehicles.length > 0 && (
            <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubView('history')}
                className="min-h-11 px-4 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Lihat Riwayat
              </button>
              <button
                type="submit"
                className="min-h-11 px-5 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Simpan Audit Lapangan
              </button>
            </div>
          )}
        </form>
      )}

      {subView === 'history' && (
        <div className="space-y-4">
          {/* Filter bar */}
          <div className="bg-white border border-slate-200 rounded-md p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode audit, nopol, pemeriksa, temuan..."
                className="w-full min-h-10 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={conditionFilter}
                onChange={(e) =>
                  setConditionFilter(e.target.value as 'all' | PhysicalConditionStatus)
                }
                aria-label="Filter kondisi fisik"
                className="min-h-10 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
              >
                <option value="all">Semua Kondisi</option>
                {CONDITION_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSubView('form')}
                className="min-h-10 px-3.5 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Input Audit
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
            {filteredAudits.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <ClipboardCheck className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  {audits.length === 0
                    ? 'Belum ada riwayat audit lapangan'
                    : 'Tidak ada audit yang cocok dengan filter'}
                </p>
                {audits.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setSubView('form')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-800 text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Mulai Audit Pertama
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-3 px-4">Kode / Tanggal</th>
                        <th className="py-3 px-4">Unit</th>
                        <th className="py-3 px-4">Pemeriksa</th>
                        <th className="py-3 px-4 text-right">KM</th>
                        <th className="py-3 px-4">Kondisi Fisik</th>
                        <th className="py-3 px-4">Kunci Cadangan</th>
                        <th className="py-3 px-4">Temuan &amp; Bukti</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredAudits.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50/70 align-top">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono font-semibold text-slate-900">{a.auditCode}</p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500">
                              {formatDateId(a.date)}
                            </p>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenControlCard(a.vehicleId, 'general')}
                              className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 hover:bg-blue-800 text-white font-mono text-[10px] font-semibold cursor-pointer"
                              title="Buka Control Card Umum"
                            >
                              {a.unitCode}
                            </button>
                            <p className="font-mono font-semibold text-slate-900 mt-0.5">
                              {a.plateNumber}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                            {a.inspectorName}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                            {formatNumberId(a.odometerKm)}
                          </td>
                          <td className="py-3 px-4">
                            <ConditionBadge status={a.overallCondition} />
                            <p className="text-[11px] text-slate-500 mt-1 max-w-[200px]">
                              {summarizeIssues(a)}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <SpareKeyBadge state={a.spareKeyState} />
                            <p className="text-[11px] text-slate-500 mt-1 max-w-[160px]">
                              {a.spareKeyLocation}
                            </p>
                          </td>
                          <td className="py-3 px-4 max-w-[260px]">
                            <p className="text-slate-700 whitespace-pre-line">
                              {a.findings || '-'}
                            </p>
                            {(() => {
                              const auditPhotos = getFieldAuditPhotos(a);
                              if (auditPhotos.length === 0) return null;
                              return (
                                <div className="mt-2 space-y-1">
                                  <div className="grid grid-cols-3 gap-1.5 w-44">
                                    {auditPhotos.map((p, idx) => (
                                      <button
                                        key={p.id}
                                        type="button"
                                        onClick={() =>
                                          setPreviewGallery({
                                            photos: auditPhotos,
                                            index: idx,
                                            auditCode: a.auditCode,
                                          })
                                        }
                                        title={p.caption || p.name || `Foto ${idx + 1}`}
                                        className="relative aspect-square rounded border border-slate-200 overflow-hidden bg-slate-100 hover:border-blue-600 cursor-pointer"
                                      >
                                        <img
                                          src={p.url}
                                          alt={p.caption || p.name || `Foto ${idx + 1}`}
                                          className="w-full h-full object-cover"
                                        />
                                        <span className="absolute bottom-0 inset-x-0 bg-slate-900/65 text-white text-[9px] leading-tight px-0.5 truncate">
                                          {p.caption || `Foto ${idx + 1}`}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                  <p className="text-[10px] text-slate-500 inline-flex items-center gap-1">
                                    <Camera className="w-3 h-3" />
                                    {auditPhotos.length} foto bukti (klik untuk perbesar)
                                  </p>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenControlCard(a.vehicleId, 'general')}
                                className="p-1.5 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                                title="Buka Control Card Umum"
                                aria-label="Buka Control Card Umum"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteId(a.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                  title="Hapus audit"
                                  aria-label="Hapus audit"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-200">
                  {filteredAudits.map((a) => (
                    <div key={a.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-slate-900">{a.auditCode}</span>
                            <button
                              type="button"
                              onClick={() => onOpenControlCard(a.vehicleId, 'general')}
                              className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold"
                            >
                              {a.unitCode}
                            </button>
                            <span className="font-mono font-semibold text-slate-800">
                              {a.plateNumber}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatDateId(a.date)} · {a.inspectorName} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatNumberId(a.odometerKm)} km
                            </span>
                          </p>
                        </div>
                        <ConditionBadge status={a.overallCondition} />
                      </div>

                      <p className="text-[11px] text-slate-600">{summarizeIssues(a)}</p>

                      <div className="flex items-center gap-2 flex-wrap">
                        <SpareKeyBadge state={a.spareKeyState} />
                        <span className="text-[11px] text-slate-500">{a.spareKeyLocation}</span>
                      </div>

                      {a.findings && (
                        <p className="text-slate-700 bg-slate-50 border border-slate-200 rounded p-2 whitespace-pre-line">
                          {a.findings}
                        </p>
                      )}

                      {(() => {
                        const auditPhotos = getFieldAuditPhotos(a);
                        if (auditPhotos.length === 0) return null;
                        return (
                          <div className="grid grid-cols-3 gap-2 pt-0.5">
                            {auditPhotos.map((p, idx) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  setPreviewGallery({
                                    photos: auditPhotos,
                                    index: idx,
                                    auditCode: a.auditCode,
                                  })
                                }
                                className="relative aspect-[4/3] rounded border border-slate-200 overflow-hidden bg-slate-100"
                              >
                                <img
                                  src={p.url}
                                  alt={p.caption || p.name || `Foto ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute bottom-0 inset-x-0 bg-slate-900/65 text-white text-[10px] leading-tight px-1 py-0.5 truncate">
                                  {p.caption || `Foto ${idx + 1}`}
                                </span>
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onOpenControlCard(a.vehicleId, 'general')}
                            className="inline-flex items-center gap-1 text-slate-700 font-medium"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Control Card
                          </button>
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteId(a.id)}
                            className="px-2.5 py-1 rounded border border-red-200 text-red-700"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Photo Gallery Lightbox */}
      {previewGallery && previewGallery.photos[previewGallery.index] && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewGallery(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {previewGallery.photos[previewGallery.index].caption ||
                    previewGallery.photos[previewGallery.index].name ||
                    `Foto Audit ${previewGallery.auditCode}`}
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  {previewGallery.auditCode} · Foto {previewGallery.index + 1} dari{' '}
                  {previewGallery.photos.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewGallery(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewGallery.photos[previewGallery.index].url}
                alt={
                  previewGallery.photos[previewGallery.index].caption ||
                  previewGallery.photos[previewGallery.index].name ||
                  `Foto ${previewGallery.index + 1}`
                }
                className="max-h-[75vh] w-auto object-contain"
              />
              {previewGallery.photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm cursor-pointer"
                    aria-label="Foto sebelumnya"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index + 1) % prev.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm cursor-pointer"
                    aria-label="Foto berikutnya"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus Riwayat Audit Lapangan?"
        description="Catatan audit ini akan dihapus dari daftar riwayat dan Control Card Umum."
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteFieldAudit(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}
