import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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
        if (dueFilter === 'due' && daysUntil(r.annualTaxDueDate) > db.settings.reminderDaysStnk) {
          return false;
        }
        if (q) {
          const hay = `${r.unitCode} ${r.plateNumber} ${r.oldPlateNumber ?? ''} ${r.kitchenLocation} ${r.requestMonth} ${r.budgetYear} ${r.notes ?? ''}`.toLowerCase();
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
      db.vehicles.map((v) => ({
        value: v.id,
        label: `${v.unitCode} · ${v.plateNumber}`,
        subtitle: `${v.brandModel} · ${v.assignedUnit}`,
        keywords: `${v.oldPlateNumber ?? ''} ${v.ownerEntity ?? ''} ${v.assetHolder ?? ''}`,
      })),
    [db.vehicles]
  );

  function openAddForm() {
    const firstVeh = db.vehicles[0];
    setEditing(null);
    setVehicleId(firstVeh?.id ?? '');
    setStnk5YearExpiry(firstVeh?.plate5YearDueDate ?? getRelativeIsoDate(730));
    setAnnualTaxDueDate(firstVeh?.stnkDueDate ?? getRelativeIsoDate(90));
    setTaxBudgetAmount(0);
    setRequestMonth('Januari');
    setBudgetYear(new Date().getFullYear());
    setKitchenLocation(firstVeh?.assignedUnit ?? '');
    setNotes('');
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
    setFormOpen(true);
  }

  function handleVehiclePick(nextVehId: string) {
    setVehicleId(nextVehId);
    const v = db.vehicles.find((item) => item.id === nextVehId);
    if (v && !editing) {
      setStnk5YearExpiry(v.plate5YearDueDate);
      setAnnualTaxDueDate(v.stnkDueDate);
      setKitchenLocation(v.assignedUnit);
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
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatRupiah(rec.taxBudgetAmount)}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {rec.requestMonth}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {rec.budgetYear}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{rec.kitchenLocation}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canManage ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditForm(rec)}
                                  className="p-1.5 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                                  title="Edit jadwal pajak"
                                  aria-label="Edit jadwal pajak"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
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
                    </div>
                    {canManage && (
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(rec)}
                          className="px-2.5 py-1 rounded border border-slate-300 text-slate-700"
                        >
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
            className="w-full max-w-lg bg-white border border-slate-200 rounded-md overflow-hidden"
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

            <div className="p-5 space-y-4">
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
                  <select
                    value={requestMonth}
                    onChange={(e) => setRequestMonth(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                  >
                    {MONTHS_ID.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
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
    </div>
  );
}
