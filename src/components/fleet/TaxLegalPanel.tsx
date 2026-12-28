import { useMemo, useState } from 'react';
import { Image as ImageIcon, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type { VehicleTaxRecord } from '../../types/hrga';
import {
  daysUntil,
  formatDateId,
  formatDueLabel,
  formatRupiah,
  getRelativeIsoDate,
} from '../../utils/format';
import { isAdminOrDev } from '../../utils/permissions';
import { CurrencyInput } from '../ui/CurrencyInput';
import { ImageUploadField } from '../ui/ImageUploadField';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ConfirmDialog } from '../ui/ConfirmDialog';

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

interface TaxLegalPanelProps {
  onOpenControlCard: (vehicleId: string, mode: 'general' | 'service') => void;
}

export function TaxLegalPanel({ onOpenControlCard }: TaxLegalPanelProps) {
  const { db, role, addTaxRecord, updateTaxRecord, deleteTaxRecord, notify } = useHrga();
  const canManage = isAdminOrDev(role);

  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [dueFilter, setDueFilter] = useState<'all' | 'due'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleTaxRecord | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Form state
  const [vehicleId, setVehicleId] = useState('');
  const [stnk5YearExpiry, setStnk5YearExpiry] = useState(getRelativeIsoDate(730));
  const [annualTaxDueDate, setAnnualTaxDueDate] = useState(getRelativeIsoDate(90));
  const [taxBudgetAmount, setTaxBudgetAmount] = useState(0);
  const [requestMonth, setRequestMonth] = useState('Januari');
  const [budgetYear, setBudgetYear] = useState(new Date().getFullYear());
  const [kitchenLocation, setKitchenLocation] = useState('');
  const [notes, setNotes] = useState('');
  // KIR form state
  const [kirRequired, setKirRequired] = useState(false);
  const [kirNumber, setKirNumber] = useState('');
  const [kirLastTestDate, setKirLastTestDate] = useState('');
  const [kirExpiryDate, setKirExpiryDate] = useState('');
  const [kirCost, setKirCost] = useState(0);
  const [kirPhotoDataUrl, setKirPhotoDataUrl] = useState<string | undefined>(undefined);
  const [kirPhotoName, setKirPhotoName] = useState<string | undefined>(undefined);
  const [kirPreview, setKirPreview] = useState<{ url: string; title: string } | null>(null);

  const records = useMemo(() => db.taxRecords ?? [], [db.taxRecords]);

  const availableYears = useMemo(() => {
    const s = new Set<string>();
    records.forEach((r) => s.add(String(r.budgetYear)));
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records
      .filter((r) => {
        if (yearFilter !== 'all' && String(r.budgetYear) !== yearFilter) return false;
        if (dueFilter === 'due') {
          const taxDue = daysUntil(r.annualTaxDueDate) <= db.settings.reminderDaysStnk;
          const kirDue =
            Boolean(r.kirRequired && r.kirExpiryDate) &&
            daysUntil(r.kirExpiryDate!) <= db.settings.reminderDaysStnk;
          if (!taxDue && !kirDue) return false;
        }
        if (q) {
          const hay = `${r.unitCode} ${r.plateNumber} ${r.oldPlateNumber ?? ''} ${r.kitchenLocation} ${r.requestMonth} ${r.budgetYear} ${r.kirNumber ?? ''} ${r.notes ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.annualTaxDueDate.localeCompare(b.annualTaxDueDate));
  }, [records, searchQuery, yearFilter, dueFilter, db.settings.reminderDaysStnk]);

  const totalBudget = useMemo(
    () => filtered.reduce((sum, r) => sum + r.taxBudgetAmount, 0),
    [filtered]
  );

  const vehicleOptions = useMemo(
    () =>
      db.vehicles
        .filter((v) => v.availabilityStatus !== 'Nonaktif' || v.id === editing?.vehicleId)
        .map((v) => ({
          value: v.id,
          label: `${v.unitCode} · ${v.plateNumber}`,
          subtitle: `${v.brandModel} · ${v.assignedUnit}`,
          keywords: `${v.oldPlateNumber ?? ''} ${v.ownerEntity ?? ''} ${v.assetHolder ?? ''}`,
        })),
    [db.vehicles, editing?.vehicleId]
  );

  function openAddForm() {
    const firstVeh =
      db.vehicles.find((v) => v.availabilityStatus !== 'Nonaktif') ?? db.vehicles[0];
    setEditing(null);
    setVehicleId(firstVeh?.id ?? '');
    setStnk5YearExpiry(firstVeh?.plate5YearDueDate ?? getRelativeIsoDate(730));
    setAnnualTaxDueDate(firstVeh?.stnkDueDate ?? getRelativeIsoDate(90));
    setTaxBudgetAmount(0);
    setRequestMonth('Januari');
    setBudgetYear(new Date().getFullYear());
    setKitchenLocation(firstVeh?.assignedUnit ?? '');
    setNotes('');
    setKirRequired(Boolean(firstVeh?.kirRequired));
    setKirNumber(firstVeh?.kirNumber ?? '');
    setKirLastTestDate(firstVeh?.kirLastTestDate ?? '');
    setKirExpiryDate(firstVeh?.kirExpiryDate ?? '');
    setKirCost(firstVeh?.kirCost ?? 0);
    setKirPhotoDataUrl(firstVeh?.kirPhotoDataUrl);
    setKirPhotoName(firstVeh?.kirPhotoName);
    setFormOpen(true);
  }

  function openEditForm(rec: VehicleTaxRecord) {
    setEditing(rec);
    setVehicleId(rec.vehicleId);
    setStnk5YearExpiry(rec.stnk5YearExpiry);
    setAnnualTaxDueDate(rec.annualTaxDueDate);
    setTaxBudgetAmount(rec.taxBudgetAmount);
    setRequestMonth(rec.requestMonth);
    setBudgetYear(rec.budgetYear);
    setKitchenLocation(rec.kitchenLocation);
    setNotes(rec.notes ?? '');
    setKirRequired(Boolean(rec.kirRequired));
    setKirNumber(rec.kirNumber ?? '');
    setKirLastTestDate(rec.kirLastTestDate ?? '');
    setKirExpiryDate(rec.kirExpiryDate ?? '');
    setKirCost(rec.kirCost ?? 0);
    setKirPhotoDataUrl(rec.kirPhotoDataUrl);
    setKirPhotoName(rec.kirPhotoName);
    setFormOpen(true);
  }

  function handleVehiclePick(nextVehId: string) {
    setVehicleId(nextVehId);
    const v = db.vehicles.find((item) => item.id === nextVehId);
    if (v && !editing) {
      setStnk5YearExpiry(v.plate5YearDueDate);
      setAnnualTaxDueDate(v.stnkDueDate);
      setKitchenLocation(v.assignedUnit);
      setKirRequired(Boolean(v.kirRequired));
      setKirNumber(v.kirNumber ?? '');
      setKirLastTestDate(v.kirLastTestDate ?? '');
      setKirExpiryDate(v.kirExpiryDate ?? '');
      setKirCost(v.kirCost ?? 0);
      setKirPhotoDataUrl(v.kirPhotoDataUrl);
      setKirPhotoName(v.kirPhotoName);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = db.vehicles.find((item) => item.id === vehicleId);
    if (!v) {
      notify('error', 'Validasi gagal', 'Pilih unit kendaraan terlebih dahulu.');
      return;
    }
    if (!annualTaxDueDate || !stnk5YearExpiry) {
      notify('error', 'Validasi gagal', 'Tanggal jatuh tempo pajak & STNK 5 tahunan wajib diisi.');
      return;
    }
    const payload = {
      vehicleId: v.id,
      unitCode: v.unitCode,
      plateNumber: v.plateNumber,
      oldPlateNumber: v.oldPlateNumber,
      stnk5YearExpiry,
      annualTaxDueDate,
      taxBudgetAmount,
      requestMonth,
      budgetYear: Number(budgetYear) || new Date().getFullYear(),
      kitchenLocation: kitchenLocation.trim() || v.assignedUnit,
      notes: notes.trim() || undefined,
      kirRequired,
      kirNumber: kirRequired ? kirNumber.trim() || undefined : undefined,
      kirLastTestDate: kirRequired ? kirLastTestDate || undefined : undefined,
      kirExpiryDate: kirRequired ? kirExpiryDate || undefined : undefined,
      kirCost: kirRequired ? kirCost : undefined,
      kirPhotoDataUrl: kirRequired ? kirPhotoDataUrl : undefined,
      kirPhotoName: kirRequired ? kirPhotoName : undefined,
    };
    const ok = editing
      ? updateTaxRecord({ ...editing, ...payload })
      : addTaxRecord(payload);
    if (ok) {
      setFormOpen(false);
      setEditing(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Summary & Filters */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-xs text-slate-500">Total Nominal Budget Pajak (sesuai filter)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {formatRupiah(totalBudget)}
            </p>
          </div>
          <div className="h-8 w-px bg-slate-200 hidden sm:block" />
          <div>
            <p className="text-xs text-slate-500">Jumlah Jadwal</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {filtered.length}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ID unit, nopol, dapur..."
              className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
            aria-label="Filter tahun budget"
          >
            <option value="all">Semua Tahun Budget</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Budget {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setDueFilter((prev) => (prev === 'all' ? 'due' : 'all'))}
            className={`h-9 px-3 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer ${
              dueFilter === 'due'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Jatuh Tempo
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openAddForm}
              className="h-9 px-3.5 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Jadwal Pajak
            </button>
          )}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada jadwal pajak &amp; legal yang cocok dengan filter.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">ID Unit</th>
                    <th className="py-3 px-4">Nopol Aktif / Lama</th>
                    <th className="py-3 px-4">STNK 5 Thn</th>
                    <th className="py-3 px-4">Jatuh Tempo Pajak Thn</th>
                    <th className="py-3 px-4">Data Uji KIR</th>
                    <th className="py-3 px-4 text-right">Nominal Budget (Rp)</th>
                    <th className="py-3 px-4">Bulan Dana</th>
                    <th className="py-3 px-4">Tahun</th>
                    <th className="py-3 px-4">Lokasi Dapur</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((rec) => {
                    const days = daysUntil(rec.annualTaxDueDate);
                    const isDue = days <= db.settings.reminderDaysStnk;
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenControlCard(rec.vehicleId, 'general')}
                            className="inline-flex items-center px-2 py-0.5 rounded bg-slate-900 hover:bg-blue-800 text-white font-mono text-[11px] font-semibold cursor-pointer"
                            title="Buka Control Card Umum"
                          >
                            {rec.unitCode}
                          </button>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-mono font-bold text-slate-900">{rec.plateNumber}</p>
                          {rec.oldPlateNumber && (
                            <p className="font-mono text-[11px] text-slate-500">
                              Lama: {rec.oldPlateNumber}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatDateId(rec.stnk5YearExpiry)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p
                            className={`font-mono tabular-nums font-medium ${
                              days < 0
                                ? 'text-red-700'
                                : isDue
                                  ? 'text-amber-800'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatDateId(rec.annualTaxDueDate)}
                          </p>
                          {isDue && (
                            <p className="text-[11px] text-slate-500">{formatDueLabel(days)}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {rec.kirRequired ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold">
                                Wajib KIR
                              </span>
                              {rec.kirNumber && (
                                <p className="font-mono text-[11px] text-slate-700">
                                  {rec.kirNumber}
                                </p>
                              )}
                              {rec.kirExpiryDate && (
                                <p
                                  className={`font-mono tabular-nums text-[11px] font-medium ${
                                    daysUntil(rec.kirExpiryDate) < 0
                                      ? 'text-red-700'
                                      : daysUntil(rec.kirExpiryDate) <=
                                          db.settings.reminderDaysStnk
                                        ? 'text-amber-800'
                                        : 'text-slate-700'
                                  }`}
                                >
                                  s/d {formatDateId(rec.kirExpiryDate)}
                                </p>
                              )}
                              {rec.kirCost !== undefined && rec.kirCost > 0 && (
                                <p className="font-mono tabular-nums text-[11px] text-slate-500">
                                  {formatRupiah(rec.kirCost)}
                                </p>
                              )}
                              {rec.kirPhotoDataUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setKirPreview({
                                      url: rec.kirPhotoDataUrl!,
                                      title: rec.kirPhotoName ?? `Buku KIR ${rec.plateNumber}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] text-blue-800 hover:underline font-medium cursor-pointer"
                                >
                                  <ImageIcon className="w-3 h-3" />
                                  Buku KIR
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Tidak wajib</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatRupiah(rec.taxBudgetAmount)}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {rec.requestMonth}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {rec.budgetYear}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <p>{rec.kitchenLocation}</p>
                          {rec.updatedBy && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Edit: {rec.updatedBy}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canManage ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditForm(rec)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 bg-white hover:text-blue-800 hover:border-blue-300 hover:bg-blue-50 rounded cursor-pointer"
                                  title="Edit jadwal pajak & Uji KIR"
                                  aria-label="Edit jadwal pajak & Uji KIR"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteId(rec.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                  title="Hapus jadwal pajak"
                                  aria-label="Hapus jadwal pajak"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400">Baca-saja</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((rec) => {
                const days = daysUntil(rec.annualTaxDueDate);
                const isDue = days <= db.settings.reminderDaysStnk;
                return (
                  <div key={rec.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenControlCard(rec.vehicleId, 'general')}
                            className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-semibold"
                          >
                            {rec.unitCode}
                          </button>
                          <span className="font-mono font-bold text-slate-900">
                            {rec.plateNumber}
                          </span>
                        </div>
                        {rec.oldPlateNumber && (
                          <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                            Nopol Lama: {rec.oldPlateNumber}
                          </p>
                        )}
                      </div>
                      <p className="font-mono tabular-nums font-bold text-slate-900">
                        {formatRupiah(rec.taxBudgetAmount)}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-slate-600">
                      <div>
                        <span className="text-slate-400">Pajak Thn:</span>{' '}
                        <span
                          className={`font-mono font-medium ${
                            days < 0 ? 'text-red-700' : isDue ? 'text-amber-800' : 'text-slate-800'
                          }`}
                        >
                          {formatDateId(rec.annualTaxDueDate)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">STNK 5 Thn:</span>{' '}
                        <span className="font-mono">{formatDateId(rec.stnk5YearExpiry)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Dana:</span> {rec.requestMonth}{' '}
                        {rec.budgetYear}
                      </div>
                      <div>
                        <span className="text-slate-400">Dapur:</span> {rec.kitchenLocation}
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400">Uji KIR:</span>{' '}
                        {rec.kirRequired ? (
                          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-800">
                            <span className="font-semibold text-blue-800">Wajib</span>
                            {rec.kirNumber && <span className="font-mono">{rec.kirNumber}</span>}
                            {rec.kirExpiryDate && (
                              <span
                                className={`font-mono font-medium ${
                                  daysUntil(rec.kirExpiryDate) < 0
                                    ? 'text-red-700'
                                    : daysUntil(rec.kirExpiryDate) <=
                                        db.settings.reminderDaysStnk
                                      ? 'text-amber-800'
                                      : 'text-slate-800'
                                }`}
                              >
                                s/d {formatDateId(rec.kirExpiryDate)}
                              </span>
                            )}
                            {rec.kirPhotoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setKirPreview({
                                    url: rec.kirPhotoDataUrl!,
                                    title: rec.kirPhotoName ?? `Buku KIR ${rec.plateNumber}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-blue-800 font-medium underline"
                              >
                                <ImageIcon className="w-3 h-3" />
                                Foto KIR
                              </button>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">Tidak wajib</span>
                        )}
                      </div>
                    </div>
                    {rec.updatedBy && (
                      <p className="text-[10px] text-slate-400">
                        Terakhir diubah oleh: {rec.updatedBy}
                      </p>
                    )}
                    {canManage && (
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 font-medium"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(rec.id)}
                          className="px-2.5 py-1 rounded border border-red-200 text-red-700"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setFormOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            className="w-full max-w-lg max-h-[92vh] bg-white border border-slate-200 rounded-md flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editing ? 'Edit Jadwal Pajak & Legal' : 'Tambah Jadwal Pajak & Legal'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pilih Unit (ID Unit / Nopol) *
                </label>
                <SearchableSelect
                  id="tax-vehicle"
                  options={vehicleOptions}
                  value={vehicleId}
                  onChange={handleVehiclePick}
                  placeholder="Pilih unit armada..."
                  searchPlaceholder="Ketik GA-001, plat nomor, atau dapur..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Jatuh Tempo Pajak Thn *
                  </label>
                  <input
                    type="date"
                    required
                    value={annualTaxDueDate}
                    onChange={(e) => setAnnualTaxDueDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Berlaku STNK 5 Thn *
                  </label>
                  <input
                    type="date"
                    required
                    value={stnk5YearExpiry}
                    onChange={(e) => setStnk5YearExpiry(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nominal Pajak / Budget (Rp)
                  </label>
                  <CurrencyInput
                    id="tax-budget"
                    value={taxBudgetAmount}
                    onChange={setTaxBudgetAmount}
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tahun Budget *
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2040}
                    required
                    value={budgetYear}
                    onChange={(e) => setBudgetYear(Number(e.target.value) || new Date().getFullYear())}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Bulan Permintaan Dana
                  </label>
                  <SearchableSelect
                    value={requestMonth}
                    onChange={setRequestMonth}
                    placeholder="Pilih bulan..."
                    searchPlaceholder="Cari bulan..."
                    options={MONTHS_ID.map((m) => ({ value: m, label: m }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Lokasi Dapur
                  </label>
                  <input
                    type="text"
                    value={kitchenLocation}
                    onChange={(e) => setKitchenLocation(e.target.value)}
                    placeholder="Contoh: Dapur Pusat — Cakung"
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Data Uji KIR */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">Data Uji KIR</p>
                  <div className="inline-flex rounded-md border border-slate-300 overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setKirRequired(true)}
                      className={`px-3 py-1 font-medium cursor-pointer ${
                        kirRequired ? 'bg-blue-800 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      Wajib: Ya
                    </button>
                    <button
                      type="button"
                      onClick={() => setKirRequired(false)}
                      className={`px-3 py-1 font-medium cursor-pointer border-l border-slate-300 ${
                        !kirRequired ? 'bg-slate-800 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      Tidak
                    </button>
                  </div>
                </div>

                {kirRequired && (
                  <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-md p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          No. Uji KIR
                        </label>
                        <input
                          type="text"
                          value={kirNumber}
                          onChange={(e) => setKirNumber(e.target.value)}
                          placeholder="Contoh: JKT-123456"
                          className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Biaya Uji KIR (Rp)
                        </label>
                        <CurrencyInput
                          id="tax-kir-cost"
                          value={kirCost}
                          onChange={setKirCost}
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Tanggal Uji Terakhir
                        </label>
                        <input
                          type="date"
                          value={kirLastTestDate}
                          onChange={(e) => setKirLastTestDate(e.target.value)}
                          className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Masa Aktif / Jatuh Tempo KIR
                        </label>
                        <input
                          type="date"
                          value={kirExpiryDate}
                          onChange={(e) => setKirExpiryDate(e.target.value)}
                          className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <ImageUploadField
                      label="Foto Buku KIR (Opsional)"
                      helperText="JPG/PNG/WebP untuk preview buku KIR."
                      value={kirPhotoDataUrl}
                      fileName={kirPhotoName}
                      onChange={(url, name) => {
                        setKirPhotoDataUrl(url);
                        setKirPhotoName(name);
                      }}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Pengajuan H-30 termasuk biaya jasa biro jasa..."
                  className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white cursor-pointer"
              >
                {editing ? 'Simpan Perubahan' : 'Simpan Jadwal'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus Jadwal Pajak & Legal?"
        description="Data jadwal budget pajak ini akan dihapus dari daftar Pajak & Legal."
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteTaxRecord(deleteId);
          setDeleteId(null);
        }}
      />

      {kirPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setKirPreview(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">{kirPreview.title}</p>
              <button
                type="button"
                onClick={() => setKirPreview(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={kirPreview.url}
                alt={kirPreview.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
