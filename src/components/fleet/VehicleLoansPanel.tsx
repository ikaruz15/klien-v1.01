import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type { VehicleAvailabilityStatus, VehicleLoan } from '../../types/hrga';
import {
  formatDateTimeId,
  formatNumberId,
  getCurrentDateTimeLocal,
} from '../../utils/format';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ImageUploadField } from '../ui/ImageUploadField';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getLoanDisplayInfo } from '../../utils/loanDisplay';

export function VehicleLoansPanel() {
  const { db, role, addVehicleLoan, completeVehicleLoan, deleteVehicleLoan, notify } = useHrga();

  const [showLoanForm, setShowLoanForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'Aktif' | 'Selesai'>('all');
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [borrowerSearch, setBorrowerSearch] = useState('');

  // Loan creation form
  const activeVehicles = useMemo(
    () => db.vehicles.filter((v) => v.availabilityStatus !== 'Nonaktif'),
    [db.vehicles]
  );
  const availableVehicles = useMemo(
    () => activeVehicles.filter((v) => v.availabilityStatus === 'Tersedia di Garasi'),
    [activeVehicles]
  );
  const [formVehicleId, setFormVehicleId] = useState(
    availableVehicles[0]?.id ?? activeVehicles[0]?.id ?? ''
  );
  const [borrowerName, setBorrowerName] = useState('');
  const [department, setDepartment] = useState('');
  const [purpose, setPurpose] = useState('');
  const [outDateTime, setOutDateTime] = useState(getCurrentDateTimeLocal());
  const [startKm, setStartKm] = useState(
    (availableVehicles[0] ?? activeVehicles[0])?.lastOdometerKm ?? 0
  );
  const [outConditionNotes, setOutConditionNotes] = useState('');
  const [outPhotoUrl, setOutPhotoUrl] = useState<string | undefined>(undefined);
  const [outPhotoName, setOutPhotoName] = useState<string | undefined>(undefined);

  // Return modal state
  const [returningLoan, setReturningLoan] = useState<VehicleLoan | null>(null);
  const [retDateTime, setRetDateTime] = useState(getCurrentDateTimeLocal());
  const [retEndKm, setRetEndKm] = useState(0);
  const [retCondition, setRetCondition] = useState<'Baik' | 'Ada Kendala Ringan' | 'Rusak / Perlu Servis'>('Baik');
  const [retNotes, setRetNotes] = useState('');
  const [retNextStatus, setRetNextStatus] = useState<VehicleAvailabilityStatus>('Tersedia di Garasi');
  const [retPhotoUrl, setRetPhotoUrl] = useState<string | undefined>(undefined);
  const [retPhotoName, setRetPhotoName] = useState<string | undefined>(undefined);

  const [deleteLoanId, setDeleteLoanId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  const vehicleMap = useMemo(() => new Map(db.vehicles.map((v) => [v.id, v])), [db.vehicles]);

  // Exclude Nonaktif vehicles and put "Tersedia di Garasi" at top
  const loanVehicleOptions = useMemo(
    () =>
      [...activeVehicles]
        .sort((a, b) => {
          const aAvail = a.availabilityStatus === 'Tersedia di Garasi' ? 0 : 1;
          const bAvail = b.availabilityStatus === 'Tersedia di Garasi' ? 0 : 1;
          return aAvail - bAvail;
        })
        .map((v) => {
          const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
          return {
            value: v.id,
            label: v.plateNumber,
            subtitle: `${v.brandModel} · ${loanInfo.permanentLocation} · ${v.availabilityStatus}`,
            keywords: `${loanInfo.permanentLocation} ${v.type}`,
          };
        }),
    [activeVehicles, db.vehicleLoans]
  );

  const filteredLoans = useMemo(() => {
    const q = borrowerSearch.trim().toLowerCase();
    return db.vehicleLoans
      .filter((l) => {
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        if (vehicleFilter !== 'all' && l.vehicleId !== vehicleFilter) return false;
        if (q) {
          const v = vehicleMap.get(l.vehicleId);
          const hay = `${l.loanCode} ${l.borrowerName} ${l.department} ${l.purpose} ${v?.plateNumber ?? ''} ${v?.brandModel ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.outDateTime.localeCompare(a.outDateTime));
  }, [db.vehicleLoans, statusFilter, vehicleFilter, borrowerSearch, vehicleMap]);

  function openNewLoanForm() {
    const preferred = availableVehicles[0] ?? activeVehicles[0];
    setFormVehicleId(preferred?.id ?? '');
    setStartKm(preferred?.lastOdometerKm ?? 0);
    setOutDateTime(getCurrentDateTimeLocal());
    setBorrowerName('');
    setDepartment('');
    setPurpose('');
    setOutConditionNotes('');
    setOutPhotoUrl(undefined);
    setOutPhotoName(undefined);
    setShowLoanForm(true);
  }

  function handleVehiclePick(vehId: string) {
    setFormVehicleId(vehId);
    const v = vehicleMap.get(vehId);
    if (v) setStartKm(v.lastOdometerKm);
  }

  function handleCreateLoan(e: React.FormEvent) {
    e.preventDefault();
    const selectedVeh = vehicleMap.get(formVehicleId);
    if (!selectedVeh) {
      notify('error', 'Validasi gagal', 'Pilih unit kendaraan terlebih dahulu.');
      return;
    }
    if (selectedVeh.availabilityStatus === 'Nonaktif') {
      notify('error', 'Unit berstatus Nonaktif', `${selectedVeh.plateNumber} sudah diarsipkan.`);
      return;
    }
    if (selectedVeh.availabilityStatus === 'Sedang Dipinjam') {
      notify('error', 'Unit sedang dipinjam', `${selectedVeh.plateNumber} belum dikembalikan.`);
      return;
    }
    if (!borrowerName.trim()) {
      notify('error', 'Validasi gagal', 'Nama peminjam wajib diisi.');
      return;
    }

    const ok = addVehicleLoan({
      vehicleId: formVehicleId,
      borrowerName: borrowerName.trim(),
      department: department.trim() || 'Umum',
      purpose: purpose.trim() || '-',
      outDateTime,
      startKm: Math.max(0, Number(startKm) || 0),
      outConditionNotes: outConditionNotes.trim() || undefined,
      outPhotoDataUrl: outPhotoUrl,
      outPhotoName: outPhotoName,
    });
    if (ok) setShowLoanForm(false);
  }

  function openReturnModal(loan: VehicleLoan) {
    setReturningLoan(loan);
    setRetDateTime(getCurrentDateTimeLocal());
    setRetEndKm(loan.startKm);
    setRetCondition('Baik');
    setRetNotes('');
    setRetNextStatus('Tersedia di Garasi');
    setRetPhotoUrl(undefined);
    setRetPhotoName(undefined);
  }

  function handleCompleteReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returningLoan) return;
    const ok = completeVehicleLoan(returningLoan.id, {
      returnDateTime: retDateTime,
      endKm: Number(retEndKm) || 0,
      returnCondition: retCondition,
      returnNotes: retNotes.trim() || undefined,
      returnPhotoDataUrl: retPhotoUrl,
      returnPhotoName: retPhotoName,
      nextVehicleStatus: retNextStatus,
    });
    if (ok) setReturningLoan(null);
  }

  const activeCount = db.vehicleLoans.filter((l) => l.status === 'Aktif').length;
  const distancePreview = returningLoan ? retEndKm - returningLoan.startKm : 0;

  return (
    <div className="space-y-5">
      {/* Summary & Action Header */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm text-slate-600">
          <span>
            <strong className="font-mono tabular-nums text-emerald-700">
              {availableVehicles.length}
            </strong>{' '}
            unit tersedia di garasi
          </span>
          <span>
            <strong className="font-mono tabular-nums text-blue-800">{activeCount}</strong>{' '}
            peminjaman aktif
          </span>
        </div>

        <button
          type="button"
          onClick={() => (showLoanForm ? setShowLoanForm(false) : openNewLoanForm())}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
        >
          {showLoanForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showLoanForm ? 'Tutup Form' : 'Catat Peminjaman'}
        </button>
      </div>

      {/* Create Loan Form */}
      {showLoanForm && (
        <form
          onSubmit={handleCreateLoan}
          className="bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
            <h3 className="text-sm font-semibold text-slate-900">Form Peminjaman Unit Garasi</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Unit berstatus &ldquo;Tersedia di Garasi&rdquo; ditampilkan paling atas. Status unit otomatis berubah menjadi &ldquo;Sedang Dipinjam&rdquo;.
            </p>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Pilih Unit Kendaraan *
              </label>
              <SearchableSelect
                options={loanVehicleOptions}
                value={formVehicleId}
                onChange={handleVehiclePick}
                placeholder="Pilih unit..."
                searchPlaceholder="Cari plat nomor atau merk..."
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Peminjam *
              </label>
              <input
                type="text"
                required
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                placeholder="Contoh: Arif Rahman"
                className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Divisi / Departemen
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Contoh: Sales & Kemitraan"
                className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal &amp; Jam Keluar *
              </label>
              <input
                type="datetime-local"
                required
                value={outDateTime}
                onChange={(e) => setOutDateTime(e.target.value)}
                className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                KM Awal *
              </label>
              <input
                type="number"
                min={0}
                required
                value={startKm}
                onChange={(e) => setStartKm(Number(e.target.value) || 0)}
                className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Keperluan / Tujuan
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Contoh: Kunjungan klien ke Karawang & Cikarang"
                className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Kondisi Awal (BBM, Bodi, Kelengkapan)
              </label>
              <textarea
                rows={2}
                value={outConditionNotes}
                onChange={(e) => setOutConditionNotes(e.target.value)}
                placeholder="Contoh: BBM 3/4 penuh, STNK & e-Toll ada di laci."
                className="w-full p-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <ImageUploadField
                label="Foto Kondisi Awal Unit (Opsional)"
                value={outPhotoUrl}
                fileName={outPhotoName}
                onChange={(url, name) => {
                  setOutPhotoUrl(url);
                  setOutPhotoName(name);
                }}
              />
            </div>
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLoanForm(false)}
              className="px-4 py-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white cursor-pointer"
            >
              Simpan Peminjaman
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={borrowerSearch}
            onChange={(e) => setBorrowerSearch(e.target.value)}
            placeholder="Cari peminjam, divisi, kode pinjam, atau plat..."
            className="w-full h-10 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
          />
        </div>
        <SearchableSelect
          className="sm:w-64"
          ariaLabel="Filter unit"
          value={vehicleFilter}
          onChange={setVehicleFilter}
          placeholder="Semua Unit"
          searchPlaceholder="Cari plat, merk, atau ID unit..."
          clearable
          clearValue="all"
          clearLabel="Reset filter unit"
          options={[
            { value: 'all', label: 'Semua Unit' },
            ...db.vehicles.map((v) => {
              const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
              return {
                value: v.id,
                label: v.plateNumber,
                subtitle: v.brandModel,
                keywords: `${v.unitCode} ${loanInfo.permanentLocation}`,
              };
            }),
          ]}
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'Aktif' | 'Selesai')}
          className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs sm:text-sm text-slate-800"
          aria-label="Filter status peminjaman"
        >
          <option value="all">Semua Status</option>
          <option value="Aktif">Aktif (Dipinjam)</option>
          <option value="Selesai">Selesai (Kembali)</option>
        </select>
      </div>

      {/* Loan History List */}
      <div className="space-y-3">
        {filteredLoans.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">
            <ArrowLeftRight className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            Belum ada riwayat peminjaman yang cocok dengan filter.
          </div>
        ) : (
          filteredLoans.map((loan) => {
            const veh = vehicleMap.get(loan.vehicleId);
            const canDelete = !(loan.status === 'Selesai' && role === 'field');

            return (
              <article
                key={loan.id}
                className="bg-white border border-slate-200 rounded-md p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{loan.loanCode}</span>
                      {' · '}
                      <span className="font-mono font-semibold text-slate-900">
                        {veh?.plateNumber ?? '-'}
                      </span>{' '}
                      {veh?.brandModel ?? ''}
                    </p>
                    <h4 className="text-sm sm:text-base font-semibold text-slate-900 mt-1">
                      {loan.borrowerName}{' '}
                      <span className="font-normal text-slate-500">· {loan.department}</span>
                    </h4>
                    <p className="text-xs text-slate-600 mt-0.5">Keperluan: {loan.purpose}</p>
                    {veh && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Lokasi penempatan asal:{' '}
                        <span className="font-medium text-slate-700">
                          {getLoanDisplayInfo(veh, db.vehicleLoans).permanentLocation}
                        </span>
                      </p>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border self-start whitespace-nowrap ${
                      loan.status === 'Aktif'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    {loan.status === 'Aktif' ? 'Aktif (Sedang Dipinjam)' : 'Selesai'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
                  <div>
                    <p className="text-slate-500">Waktu Keluar &amp; KM Awal</p>
                    <p className="font-medium text-slate-900 mt-0.5">
                      {formatDateTimeId(loan.outDateTime)}
                    </p>
                    <p className="font-mono tabular-nums text-slate-700">
                      {formatNumberId(loan.startKm)} km
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Waktu Kembali &amp; KM Akhir</p>
                    <p className="font-medium text-slate-900 mt-0.5">
                      {loan.returnDateTime ? formatDateTimeId(loan.returnDateTime) : 'Belum kembali'}
                    </p>
                    {loan.endKm !== undefined && (
                      <p className="font-mono tabular-nums text-slate-700">
                        {formatNumberId(loan.endKm)} km
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-slate-500">Jarak Tempuh &amp; Kondisi</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {loan.distanceKm !== undefined ? `${formatNumberId(loan.distanceKm)} km` : '-'}
                    </p>
                    {loan.returnCondition && (
                      <p className="text-slate-700">{loan.returnCondition}</p>
                    )}
                  </div>
                </div>

                {(loan.outConditionNotes || loan.returnNotes) && (
                  <div className="text-xs text-slate-600 space-y-0.5">
                    {loan.outConditionNotes && <p>Kondisi awal: {loan.outConditionNotes}</p>}
                    {loan.returnNotes && <p>Catatan kembali: {loan.returnNotes}</p>}
                  </div>
                )}

                <p className="text-[11px] text-slate-500">
                  Diserahkan: {loan.createdBy}
                  {loan.returnedBy ? ` · Diterima kembali: ${loan.returnedBy}` : ''}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-3 text-xs">
                    {loan.outPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url: loan.outPhotoDataUrl!,
                            title: `Foto Kondisi Awal — ${loan.loanCode}`,
                          })
                        }
                        className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Foto Awal
                      </button>
                    )}
                    {loan.returnPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url: loan.returnPhotoDataUrl!,
                            title: `Foto Kondisi Kembali — ${loan.loanCode}`,
                          })
                        }
                        className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Foto Kembali
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {loan.status === 'Aktif' && (
                      <button
                        type="button"
                        onClick={() => openReturnModal(loan)}
                        className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        Catat Pengembalian
                      </button>
                    )}
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => setDeleteLoanId(loan.id)}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        aria-label="Hapus log peminjaman"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Lock className="w-3.5 h-3.5" />
                        Terkunci
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Return Vehicle Modal */}
      {returningLoan && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setReturningLoan(null)}
        >
          <form
            onSubmit={handleCompleteReturn}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pengembalian Unit — {returningLoan.loanCode}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {vehicleMap.get(returningLoan.vehicleId)?.plateNumber} · Peminjam: {returningLoan.borrowerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturningLoan(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tanggal &amp; Jam Kembali *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={retDateTime}
                    onChange={(e) => setRetDateTime(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    KM Akhir * (Awal: {formatNumberId(returningLoan.startKm)} km)
                  </label>
                  <input
                    type="number"
                    min={returningLoan.startKm}
                    required
                    value={retEndKm}
                    onChange={(e) => setRetEndKm(Number(e.target.value) || 0)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                <span className="text-slate-600">Selisih jarak tempuh otomatis:</span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    distancePreview < 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {formatNumberId(Math.max(0, distancePreview))} km
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Kondisi Unit Saat Kembali
                  </label>
                  <select
                    value={retCondition}
                    onChange={(e) => {
                      const val = e.target.value as 'Baik' | 'Ada Kendala Ringan' | 'Rusak / Perlu Servis';
                      setRetCondition(val);
                      if (val === 'Rusak / Perlu Servis') setRetNextStatus('Servis/Bengkel');
                    }}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm"
                  >
                    <option value="Baik">Baik</option>
                    <option value="Ada Kendala Ringan">Ada Kendala Ringan</option>
                    <option value="Rusak / Perlu Servis">Rusak / Perlu Servis</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Status Unit Setelah Kembali
                  </label>
                  <select
                    value={retNextStatus}
                    onChange={(e) => setRetNextStatus(e.target.value as VehicleAvailabilityStatus)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm"
                  >
                    <option value="Tersedia di Garasi">Tersedia di Garasi</option>
                    <option value="Servis/Bengkel">Servis/Bengkel</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan Kendala / Kerusakan
                </label>
                <textarea
                  rows={2}
                  value={retNotes}
                  onChange={(e) => setRetNotes(e.target.value)}
                  placeholder="Isi jika ada baret, kendala rem, BBM kurang, dll."
                  className="w-full p-3 rounded-md border border-slate-300 text-sm"
                />
              </div>

              <ImageUploadField
                label="Foto Kondisi Kembali (Opsional)"
                value={retPhotoUrl}
                fileName={retPhotoName}
                onChange={(url, name) => {
                  setRetPhotoUrl(url);
                  setRetPhotoName(name);
                }}
              />
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturningLoan(null)}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-sm font-medium text-white cursor-pointer"
              >
                Konfirmasi Kembali
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteLoanId)}
        title="Hapus Log Peminjaman?"
        description="Log peminjaman ini akan dihapus. Jika status masih Aktif, unit akan otomatis dikembalikan ke status Tersedia di Garasi."
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteLoanId(null)}
        onConfirm={() => {
          if (deleteLoanId) deleteVehicleLoan(deleteLoanId);
          setDeleteLoanId(null);
        }}
      />

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">{lightbox.title}</p>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img src={lightbox.url} alt={lightbox.title} className="max-h-[75vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
