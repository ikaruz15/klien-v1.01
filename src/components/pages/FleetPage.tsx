import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Calendar,
  Car,
  Check,
  FileText,
  Gauge,
  Image as ImageIcon,
  Info,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { hrgaService } from '../../services/hrgaService';
import type {
  FleetRecordType,
  ServiceDocumentStatus,
  ServiceLineItem,
  TicketStatus,
  Vehicle,
  VehicleAvailabilityStatus,
} from '../../types/hrga';
import {
  daysUntil,
  formatDateId,
  formatDueLabel,
  formatNumberId,
  formatRupiah,
  getTodayIsoDate,
  isRecordLocked,
} from '../../utils/format';
import { isAdminOrDev, isDeveloper } from '../../utils/permissions';
import { isPoolOrKaroseriLocation } from '../../utils/placement';
import { getLoanDisplayInfo } from '../../utils/loanDisplay';
import { CurrencyInput } from '../ui/CurrencyInput';
import { ImageUploadField } from '../ui/ImageUploadField';
import { SearchableSelect } from '../ui/SearchableSelect';
import { StatusBadge } from '../ui/StatusBadge';
import { ActiveLoanBadge, AvailabilityBadge, SpareKeyBadge } from '../ui/UnitBadges';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { VehicleControlCardModal } from '../fleet/VehicleControlCardModal';
import { VehicleLoansPanel } from '../fleet/VehicleLoansPanel';
import { TaxLegalPanel } from '../fleet/TaxLegalPanel';
import { ServiceHistoryPpPanel } from '../fleet/ServiceHistoryPpPanel';
import { PlacementPanel } from '../fleet/PlacementPanel';
import { FieldAuditPanel } from '../fleet/FieldAuditPanel';
import { VehicleEditModal } from '../fleet/VehicleEditModal';
import { ServiceItemsEditor } from '../fleet/ServiceItemsEditor';
import { ServiceItemsBreakdown } from '../fleet/ServiceItemsBreakdown';
import {
  VehicleLifecycleModal,
  type VehicleLifecycleAction,
  type VehicleLifecycleTarget,
} from '../fleet/VehicleLifecycleModal';
import {
  buildBrandSummaryFromItems,
  buildWorkDescriptionFromItems,
  sumServiceItemQty,
  sumServiceItems,
} from '../../utils/serviceItems';
import {
  loadPersistedUiState,
  savePersistedUiState,
  useFormDraft,
  type ControlCardMode,
} from '../../utils/sessionState';

const RECORD_TYPES: FleetRecordType[] = [
  'Inspeksi Rutin',
  'Servis Berkala',
  'Perbaikan',
  'Ganti Suku Cadang',
  'Pajak / STNK',
];

const AVAILABILITY_OPTIONS: VehicleAvailabilityStatus[] = [
  'Tersedia di Garasi',
  'Sedang Dipinjam',
  'Servis/Bengkel',
  'Nonaktif',
];

const CHECKLIST_LABELS: Array<{ key: 'oli' | 'rem' | 'ban' | 'lampu' | 'kebersihan' | 'dokumen'; label: string }> = [
  { key: 'oli', label: 'Level Oli & Cairan' },
  { key: 'rem', label: 'Fungsi Rem & Kopling' },
  { key: 'ban', label: 'Tekanan & Alur Ban' },
  { key: 'lampu', label: 'Lampu & Klakson' },
  { key: 'kebersihan', label: 'Kebersihan Kabin' },
  { key: 'dokumen', label: 'STNK & Buku Servis' },
];

export function FleetPage() {
  const {
    db,
    role,
    navigate,
    fleetNavTarget,
    clearFleetNavTarget,
    addFleetLog,
    updateFleetLogStatus,
    updateVehicle,
    updateVehicleAvailability,
    deactivateVehicle,
    reactivateVehicle,
    deleteVehicle,
    deleteFleetLog,
    notify,
  } = useHrga();

  const canEditMaster = isAdminOrDev(role);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [lifecycleModal, setLifecycleModal] = useState<VehicleLifecycleTarget | null>(null);
  const [unitStatusFilter, setUnitStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const persisted = useMemo(() => loadPersistedUiState(), []);

  const [tab, setTab] = useState<
    'units' | 'placement' | 'tax' | 'serviceHistory' | 'form' | 'loans' | 'fieldAudit'
  >(persisted.fleetTab);
  const [searchQuery, setSearchQuery] = useState(persisted.fleetSearch);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    db.vehicles.some((v) => v.id === persisted.selectedVehicleId)
      ? persisted.selectedVehicleId
      : db.vehicles[0]?.id ?? ''
  );
  const [dueFilter, setDueFilter] = useState<'all' | 'due'>(persisted.fleetDueFilter);
  const [controlCardVehicleId, setControlCardVehicleId] = useState<string | null>(
    persisted.controlCardVehicleId &&
      db.vehicles.some((v) => v.id === persisted.controlCardVehicleId)
      ? persisted.controlCardVehicleId
      : null
  );
  const [controlCardMode, setControlCardMode] = useState<ControlCardMode>(
    persisted.controlCardMode
  );

  // Sync UI state across refresh
  useEffect(() => {
    savePersistedUiState({
      fleetTab: tab,
      fleetSearch: searchQuery,
      fleetDueFilter: dueFilter,
      selectedVehicleId,
      controlCardVehicleId,
      controlCardMode,
    });
  }, [tab, searchQuery, dueFilter, selectedVehicleId, controlCardVehicleId, controlCardMode]);

  // Autosaved draft for inspection & service entry form
  const initialDraft = useMemo(
    () => ({
      vehicleId: db.vehicles[0]?.id ?? '',
      date: getTodayIsoDate(),
      recordType: 'Servis Berkala' as FleetRecordType,
      workshop: '',
      odometerKm: db.vehicles[0]?.lastOdometerKm ?? 0,
      workDescription: '',
      qty: 1,
      partBrandType: '',
      documentStatus: 'PP Rencana' as ServiceDocumentStatus,
      cost: 0,
      serviceItems: [] as ServiceLineItem[],
      additionalCost: 0,
      useManualTotal: false,
      status: 'Menunggu Verifikasi' as TicketStatus,
      notes: '',
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const { draft: formDraft, setDraft: setFormDraft, hasDraft, clearDraft } = useFormDraft(
    'fleet_service_form',
    initialDraft,
    true
  );

  const formVehicleId = formDraft.vehicleId;
  const formDate = formDraft.date;
  const formType = formDraft.recordType;
  const formWorkshop = formDraft.workshop;
  const formKm = formDraft.odometerKm;
  const formWorkDesc = formDraft.workDescription ?? '';
  const formQty = formDraft.qty ?? 1;
  const formPartBrand = formDraft.partBrandType ?? '';
  const formServiceItems: ServiceLineItem[] = Array.isArray(formDraft.serviceItems)
    ? formDraft.serviceItems
    : [];
  const formAdditionalCost = Number(formDraft.additionalCost) || 0;
  const formUseManualTotal = Boolean(formDraft.useManualTotal);
  const formDocStatus: ServiceDocumentStatus = isAdminOrDev(role)
    ? formDraft.documentStatus ?? 'PP Rencana'
    : 'PP Rencana';
  const formCost = formDraft.cost;
  const formStatus = formDraft.status;
  const formNotes = formDraft.notes;

  const setFormVehicleId = (val: string) => setFormDraft((d) => ({ ...d, vehicleId: val }));
  const setFormDate = (val: string) => setFormDraft((d) => ({ ...d, date: val }));
  const setFormType = (val: FleetRecordType) => setFormDraft((d) => ({ ...d, recordType: val }));
  const setFormWorkshop = (val: string) => setFormDraft((d) => ({ ...d, workshop: val }));
  const setFormKm = (val: number) => setFormDraft((d) => ({ ...d, odometerKm: val }));
  const setFormWorkDesc = (val: string) => setFormDraft((d) => ({ ...d, workDescription: val }));
  const setFormQty = (val: number) => setFormDraft((d) => ({ ...d, qty: val }));
  const setFormPartBrand = (val: string) => setFormDraft((d) => ({ ...d, partBrandType: val }));
  const setFormServiceItems = (items: ServiceLineItem[]) =>
    setFormDraft((d) => ({ ...d, serviceItems: items }));
  const setFormAdditionalCost = (val: number) =>
    setFormDraft((d) => ({ ...d, additionalCost: val }));
  const setFormUseManualTotal = (val: boolean) =>
    setFormDraft((d) => ({ ...d, useManualTotal: val }));
  const setFormDocStatus = (val: ServiceDocumentStatus) =>
    setFormDraft((d) => ({
      ...d,
      documentStatus: val,
      status: val === 'Selesai (PP & History)' ? 'Selesai / Disetujui' : 'Menunggu Verifikasi',
    }));
  const setFormCost = (val: number) => setFormDraft((d) => ({ ...d, cost: val }));
  const setFormStatus = (val: TicketStatus) => setFormDraft((d) => ({ ...d, status: val }));
  const setFormNotes = (val: string) => setFormDraft((d) => ({ ...d, notes: val }));

  const [formPhotoUrl, setFormPhotoUrl] = useState<string | undefined>(undefined);
  const [formPhotoName, setFormPhotoName] = useState<string | undefined>(undefined);
  const [checklist, setChecklist] = useState({
    oli: true,
    rem: true,
    ban: true,
    lampu: true,
    kebersihan: true,
    dokumen: true,
  });

  const [deleteLogId, setDeleteLogId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    if (!fleetNavTarget) return;
    if (fleetNavTarget.vehicleId) {
      setSelectedVehicleId(fleetNavTarget.vehicleId);
      setFormVehicleId(fleetNavTarget.vehicleId);
      const veh = db.vehicles.find((v) => v.id === fleetNavTarget.vehicleId);
      if (veh) setFormKm(veh.lastOdometerKm);
    }
    if (fleetNavTarget.openLoansTab) {
      setTab('loans');
    } else if (fleetNavTarget.openControlCard && fleetNavTarget.vehicleId) {
      setTab('units');
      setControlCardVehicleId(fleetNavTarget.vehicleId);
      setControlCardMode(fleetNavTarget.controlCardMode ?? 'general');
    } else if (fleetNavTarget.openLogForm) {
      setTab('form');
    } else {
      setTab('units');
    }
    clearFleetNavTarget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fleetNavTarget, clearFleetNavTarget, db.vehicles]);

  const vehicleOptions = useMemo(
    () =>
      db.vehicles
        .filter((v) => v.availabilityStatus !== 'Nonaktif')
        .map((v) => {
          const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
          return {
            value: v.id,
            label: `${v.unitCode} · ${v.plateNumber}`,
            subtitle: `${v.brandModel} · ${loanInfo.permanentLocation}`,
            keywords: `${v.oldPlateNumber ?? ''} ${v.type} ${v.ownerEntity ?? ''} ${v.assetHolder ?? ''} ${v.availabilityStatus} ${v.spareKeyState} ${v.year} ${loanInfo.isLoaned ? loanInfo.loanBadgeLabel : ''}`,
          };
        }),
    [db.vehicles, db.vehicleLoans]
  );

  const activeVehicleCount = useMemo(
    () => db.vehicles.filter((v) => v.availabilityStatus !== 'Nonaktif').length,
    [db.vehicles]
  );
  const inactiveVehicleCount = useMemo(
    () => db.vehicles.filter((v) => v.availabilityStatus === 'Nonaktif').length,
    [db.vehicles]
  );

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return db.vehicles.filter((v) => {
      if (unitStatusFilter === 'active' && v.availabilityStatus === 'Nonaktif') return false;
      if (unitStatusFilter === 'inactive' && v.availabilityStatus !== 'Nonaktif') return false;
      const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
      const matchesQuery =
        !q ||
        `${v.unitCode} ${v.plateNumber} ${v.oldPlateNumber ?? ''} ${v.brandModel} ${v.type} ${v.bodyType ?? ''} ${v.ownerEntity ?? ''} ${v.assetHolder ?? ''} ${v.bpkbNumber ?? ''} ${loanInfo.permanentLocation} ${loanInfo.isLoaned ? loanInfo.loanBadgeLabel : ''} ${v.availabilityStatus} ${v.spareKeyState}`
          .toLowerCase()
          .includes(q);
      if (!matchesQuery) return false;
      if (dueFilter === 'due') {
        const stnkDays = daysUntil(v.stnkDueDate);
        const plateDays = daysUntil(v.plate5YearDueDate);
        const kirDue =
          Boolean(v.kirRequired && v.kirExpiryDate) &&
          daysUntil(v.kirExpiryDate!) <= db.settings.reminderDaysStnk;
        return (
          stnkDays <= db.settings.reminderDaysStnk ||
          plateDays <= db.settings.reminderDaysStnk ||
          kirDue
        );
      }
      return true;
    });
  }, [db.vehicles, db.vehicleLoans, db.settings.reminderDaysStnk, searchQuery, dueFilter, unitStatusFilter]);

  const selectedVehicle = useMemo(
    () => db.vehicles.find((v) => v.id === selectedVehicleId) ?? filteredVehicles[0] ?? null,
    [db.vehicles, selectedVehicleId, filteredVehicles]
  );

  const controlCardVehicle = useMemo(
    () => db.vehicles.find((v) => v.id === controlCardVehicleId) ?? null,
    [db.vehicles, controlCardVehicleId]
  );

  const vehicleLogs = useMemo(() => {
    if (!selectedVehicle) return [];
    return db.fleetLogs
      .filter((l) => l.vehicleId === selectedVehicle.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db.fleetLogs, selectedVehicle]);

  function openLogForVehicle(vehicleId: string) {
    const veh = db.vehicles.find((v) => v.id === vehicleId);
    setFormVehicleId(vehicleId);
    setSelectedVehicleId(vehicleId);
    if (veh) setFormKm(veh.lastOdometerKm);
    setTab('form');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleFormVehicleChange(vehicleId: string) {
    setFormVehicleId(vehicleId);
    const veh = db.vehicles.find((v) => v.id === vehicleId);
    if (veh) setFormKm(veh.lastOdometerKm);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formVehicleId) {
      notify('error', 'Validasi gagal', 'Pilih unit kendaraan terlebih dahulu.');
      return;
    }
    const targetVeh = db.vehicles.find((v) => v.id === formVehicleId);
    if (targetVeh?.availabilityStatus === 'Nonaktif') {
      notify(
        'error',
        'Unit berstatus Nonaktif',
        `${targetVeh.plateNumber} telah diarsipkan dan tidak dapat dipilih untuk inspeksi atau servis baru.`
      );
      return;
    }
    if (!formDate) {
      notify('error', 'Validasi gagal', 'Tanggal pencatatan wajib diisi.');
      return;
    }
    if (formType !== 'Inspeksi Rutin' && !formWorkshop.trim()) {
      notify('error', 'Validasi gagal', 'Isi nama bengkel, Samsat, atau lokasi pengerjaan.');
      return;
    }
    if (formKm < 0) {
      notify('error', 'Validasi gagal', 'Nilai odometer KM tidak boleh negatif.');
      return;
    }

    const incompleteItem = formServiceItems.find((it) => !it.name.trim() && it.unitPrice > 0);
    if (incompleteItem) {
      notify(
        'error',
        'Item belum lengkap',
        'Isi nama sparepart/pekerjaan pada baris item yang sudah memiliki harga.'
      );
      return;
    }

    const cleanItems = formServiceItems.filter((it) => it.name.trim().length > 0);
    const hasItems = cleanItems.length > 0;
    const autoItemsTotal = Math.max(0, sumServiceItems(cleanItems) + formAdditionalCost);
    const effectiveCost =
      hasItems && !formUseManualTotal ? autoItemsTotal : Math.max(0, Number(formCost) || 0);
    const effectiveWorkDesc =
      formWorkDesc.trim() ||
      (hasItems ? buildWorkDescriptionFromItems(cleanItems) : '') ||
      formNotes.trim() ||
      '-';
    const effectiveQty = hasItems
      ? sumServiceItemQty(cleanItems) || cleanItems.length
      : Math.max(1, Number(formQty) || 1);
    const effectiveBrand =
      formPartBrand.trim() || (hasItems ? buildBrandSummaryFromItems(cleanItems) : undefined);

    const ok = addFleetLog({
      vehicleId: formVehicleId,
      unitCode: targetVeh?.unitCode,
      plateNumber: targetVeh?.plateNumber,
      date: formDate,
      recordType: formType,
      workshop: formWorkshop.trim() || 'Internal Pool HRGA',
      odometerKm: formKm,
      workDescription: effectiveWorkDesc,
      qty: effectiveQty,
      partBrandType: effectiveBrand,
      serviceItems: hasItems ? cleanItems : undefined,
      additionalCost: formAdditionalCost !== 0 ? formAdditionalCost : undefined,
      useManualTotal: formUseManualTotal || undefined,
      documentStatus: formDocStatus,
      cost: effectiveCost,
      status: formStatus,
      notes: formNotes.trim() || effectiveWorkDesc,
      photoDataUrl: formPhotoUrl,
      photoName: formPhotoName,
      ...(formType === 'Inspeksi Rutin' ? { checklist } : {}),
    });

    if (ok) {
      setSelectedVehicleId(formVehicleId);
      clearDraft();
      setFormPhotoUrl(undefined);
      setFormPhotoName(undefined);
      setChecklist({
        oli: true,
        rem: true,
        ban: true,
        lampu: true,
        kebersihan: true,
        dokumen: true,
      });
      setTab('units');
    }
  }

  const activeLoansCount = db.vehicleLoans.filter((l) => l.status === 'Aktif').length;
  const allowedStatusOptions: TicketStatus[] =
    isAdminOrDev(role)
      ? ['Baru', 'Proses', 'Menunggu Verifikasi', 'Selesai / Disetujui']
      : ['Baru', 'Proses', 'Menunggu Verifikasi'];

  return (
    <>
      <div className="space-y-5 no-print-on-card">
      {/* Segmented Tab Bar + Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="overflow-x-auto">
          <div className="inline-flex p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setTab('units')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'units'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Master Armada ({db.vehicles.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('placement')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                tab === 'placement'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Penempatan Unit
              {(db.placementMutations ?? []).filter((m) => m.status === 'Menunggu Verifikasi')
                .length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded bg-amber-600 text-white text-[10px] font-bold tabular-nums">
                  {
                    (db.placementMutations ?? []).filter((m) => m.status === 'Menunggu Verifikasi')
                      .length
                  }
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('tax')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'tax'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pajak &amp; Legal ({(db.taxRecords ?? []).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('serviceHistory')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'serviceHistory'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              History Servis &amp; PP ({db.fleetLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('form')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'form'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Servis / PP
            </button>
            <button
              type="button"
              onClick={() => setTab('loans')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'loans'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Peminjaman ({activeLoansCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('fieldAudit')}
              className={`px-3 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'fieldAudit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Audit Lapangan ({(db.fieldAudits ?? []).length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tab === 'units' && (
            <>
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari ID unit, nopol, PT, BPKB..."
                  className="w-full h-10 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <button
                type="button"
                onClick={() => setDueFilter((prev) => (prev === 'all' ? 'due' : 'all'))}
                className={`h-10 px-3 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  dueFilter === 'due'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Jatuh Tempo
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => navigate('sparekeys')}
            className="h-10 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Cek Kunci
          </button>
        </div>
      </div>

      {/* TAB 1: Master Unit & History */}
      {tab === 'units' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Unit List */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Daftar Kendaraan</h2>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {filteredVehicles.length} unit
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Semua (${db.vehicles.length})` },
                    { id: 'active', label: `Aktif (${activeVehicleCount})` },
                    { id: 'inactive', label: `Nonaktif (${inactiveVehicleCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setUnitStatusFilter(item.id)}
                    className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                      unitStatusFilter === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredVehicles.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                Tidak ada kendaraan yang cocok dengan filter pencarian.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredVehicles.map((v) => {
                  const stnkDays = daysUntil(v.stnkDueDate);
                  const isDue = stnkDays <= db.settings.reminderDaysStnk;
                  const isSelected = selectedVehicle?.id === v.id;
                  const isInactive = v.availabilityStatus === 'Nonaktif';
                  const counts = hrgaService.getVehicleHistoryCounts(db, v.id);
                  const hasHistory = counts.totalCount > 0;
                  const historyBreakdown = hrgaService.formatVehicleHistoryBreakdown(counts);
                  const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
                  return (
                    <div
                      key={v.id}
                      onClick={() => setSelectedVehicleId(v.id)}
                      className={`px-4 py-3.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50/60'
                          : isInactive
                            ? 'bg-slate-50/75 hover:bg-slate-100/70'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold">
                              {v.unitCode}
                            </span>
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {v.plateNumber}
                            </span>
                            <span className="text-xs text-slate-500">{v.type}</span>
                          </div>
                          {v.oldPlateNumber && (
                            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                              Nopol Lama: {v.oldPlateNumber}
                            </p>
                          )}
                          <p className="text-sm text-slate-700 truncate mt-0.5">{v.brandModel}</p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            Lokasi: <span className="font-medium text-slate-700">{loanInfo.permanentLocation}</span>
                          </p>
                          {(isPoolOrKaroseriLocation(loanInfo.permanentLocation) || v.plannedLocation) &&
                            (v.plannedLocation || v.placementRemarks) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-medium ${
                                    isPoolOrKaroseriLocation(loanInfo.permanentLocation)
                                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                  }`}
                                  title={
                                    v.placementRemarks
                                      ? `Remarks: ${v.placementRemarks}`
                                      : `Alokasi / Rencana Penempatan: ${v.plannedLocation || '-'}`
                                  }
                                >
                                  {v.plannedLocation
                                    ? `Rencana/Milik: ${v.plannedLocation}`
                                    : 'Cadangan Bebas'}
                                  {v.placementRemarks && (
                                    <Info className="w-3 h-3 shrink-0 opacity-80" />
                                  )}
                                </span>
                              </div>
                            )}
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                          {formatNumberId(v.lastOdometerKm)} km
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <AvailabilityBadge status={v.availabilityStatus} />
                        {loanInfo.isLoaned && (
                          <ActiveLoanBadge
                            label={loanInfo.loanBadgeLabel}
                            dateLabel={loanInfo.loanDateLabel}
                            compact
                          />
                        )}
                        <span
                          className={`text-xs ${
                            stnkDays < 0
                              ? 'text-red-700 font-medium'
                              : isDue
                                ? 'text-amber-800 font-medium'
                                : 'text-slate-500'
                          }`}
                        >
                          STNK: {formatDateId(v.stnkDueDate)}
                          {isDue ? ` (${formatDueLabel(stnkDays)})` : ''}
                        </span>
                        {v.kirRequired && (
                          <span
                            className={`text-xs ${
                              v.kirExpiryDate && daysUntil(v.kirExpiryDate) < 0
                                ? 'text-red-700 font-medium'
                                : v.kirExpiryDate &&
                                    daysUntil(v.kirExpiryDate) <= db.settings.reminderDaysStnk
                                  ? 'text-amber-800 font-medium'
                                  : 'text-slate-500'
                            }`}
                          >
                            KIR: {v.kirExpiryDate ? formatDateId(v.kirExpiryDate) : 'Wajib'}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 truncate">
                          Kunci: <strong className="font-medium text-slate-700">{v.spareKeyState}</strong>
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canEditMaster && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingVehicle(v);
                              }}
                              title={`Edit master unit ${v.unitCode}`}
                              aria-label={`Edit master unit ${v.unitCode}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-amber-50 hover:border-amber-300 text-[11px] font-medium text-slate-800 whitespace-nowrap cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setControlCardVehicleId(v.id);
                              setControlCardMode('general');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            Control Card
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setControlCardVehicleId(v.id);
                              setControlCardMode('service');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-200 bg-blue-50/70 hover:bg-blue-50 text-[11px] font-medium text-blue-800 whitespace-nowrap cursor-pointer"
                          >
                            History Servis
                          </button>
                        </div>
                      </div>

                      {canEditMaster && (
                        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                          {isInactive ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLifecycleModal({ kind: 'reactivate', vehicle: v });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 bg-white hover:bg-emerald-50 text-[11px] font-medium text-emerald-800 whitespace-nowrap cursor-pointer"
                            >
                              <ArchiveRestore className="w-3 h-3 shrink-0" />
                              Aktifkan Kembali
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLifecycleModal({ kind: 'deactivate', vehicle: v });
                              }}
                              disabled={counts.hasActiveLoan}
                              title={
                                counts.hasActiveLoan
                                  ? 'Selesaikan peminjaman aktif terlebih dahulu sebelum menonaktifkan'
                                  : 'Ubah status unit menjadi Nonaktif tanpa menghapus riwayat Control Card'
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 bg-white hover:bg-amber-50 text-[11px] font-medium text-amber-900 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <Archive className="w-3 h-3 shrink-0" />
                              Nonaktifkan / Arsipkan
                            </button>
                          )}
                          {hasHistory ? (
                            <button
                              type="button"
                              disabled
                              onClick={(e) => e.stopPropagation()}
                              title={`Hapus permanen dikunci karena sudah memiliki riwayat (${historyBreakdown}). Gunakan Nonaktifkan / Arsipkan.`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-100 text-[11px] font-medium text-slate-400 whitespace-nowrap cursor-not-allowed"
                            >
                              <Lock className="w-3 h-3 shrink-0" />
                              Hapus Permanen
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLifecycleModal({ kind: 'delete', vehicle: v });
                              }}
                              title="Unit belum memiliki riwayat transaksi — aman dihapus permanen"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-[11px] font-medium text-red-700 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              Hapus Permanen
                            </button>
                          )}
                        </div>
                      )}
                      {isInactive && v.deactivationReason && (
                        <p className="mt-1.5 text-[11px] text-amber-800">
                          Arsip: {v.deactivationReason}
                          {v.deactivatedBy ? ` · Oleh ${v.deactivatedBy}` : ''}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Unit Detail & Logs */}
          <div className="xl:col-span-7 space-y-5">
            {selectedVehicle ? (
              (() => {
                const selectedLoanInfo = getLoanDisplayInfo(selectedVehicle, db.vehicleLoans);
                return (
              <>
                <div className="bg-white border border-slate-200 rounded-md p-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                    <div>
                      <p className="text-xs text-slate-500">
                        {selectedVehicle.type}
                        {selectedVehicle.bodyType ? ` (${selectedVehicle.bodyType})` : ''} · Tahun{' '}
                        {selectedVehicle.year}
                        {selectedVehicle.color ? ` · ${selectedVehicle.color}` : ''} ·{' '}
                        <span className="font-medium text-slate-700">
                          {selectedLoanInfo.permanentLocation}
                        </span>
                      </p>
                      <h3 className="text-lg font-bold text-slate-900 mt-1 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-xs font-semibold">
                          {selectedVehicle.unitCode}
                        </span>
                        <span className="font-mono">{selectedVehicle.plateNumber}</span>
                        <span className="text-slate-600 font-medium text-base">
                          — {selectedVehicle.brandModel}
                        </span>
                      </h3>
                      {selectedVehicle.oldPlateNumber && (
                        <p className="text-xs font-mono text-slate-500 mt-0.5">
                          Nopol Lama: {selectedVehicle.oldPlateNumber}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <AvailabilityBadge status={selectedVehicle.availabilityStatus} />
                        {selectedLoanInfo.isLoaned && (
                          <ActiveLoanBadge
                            label={selectedLoanInfo.loanBadgeLabel}
                            dateLabel={selectedLoanInfo.loanDateLabel}
                          />
                        )}
                        <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                          Kunci Cadangan: <SpareKeyBadge state={selectedVehicle.spareKeyState} />
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canEditMaster && (
                        <button
                          type="button"
                          onClick={() => setEditingVehicle(selectedVehicle)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100/70 text-xs font-medium text-amber-900 whitespace-nowrap cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit Unit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setControlCardVehicleId(selectedVehicle.id);
                          setControlCardMode('general');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Control Card Umum
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setControlCardVehicleId(selectedVehicle.id);
                          setControlCardMode('service');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100/70 text-xs font-medium text-blue-900 whitespace-nowrap cursor-pointer"
                      >
                        History Servis
                      </button>
                      <button
                        type="button"
                        onClick={() => openLogForVehicle(selectedVehicle.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        Catat Servis
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
                    <div className="flex items-start gap-2.5">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs text-slate-500">Pajak / STNK Tahunan</p>
                        <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                          {formatDateId(selectedVehicle.stnkDueDate)}
                        </p>
                        {daysUntil(selectedVehicle.stnkDueDate) <= db.settings.reminderDaysStnk && (
                          <p
                            className={`text-xs font-medium mt-0.5 flex items-center gap-1 ${
                              daysUntil(selectedVehicle.stnkDueDate) < 0
                                ? 'text-red-700'
                                : 'text-amber-800'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {formatDueLabel(daysUntil(selectedVehicle.stnkDueDate))}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs text-slate-500">Ganti Plat 5 Tahunan</p>
                        <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                          {formatDateId(selectedVehicle.plate5YearDueDate)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Gauge className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs text-slate-500">Odometer Terakhir</p>
                        <p className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                          {formatNumberId(selectedVehicle.lastOdometerKm)} km
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <KeyRound className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs text-slate-500">Lokasi Kunci Cadangan</p>
                        <p className="text-sm font-medium text-slate-900">
                          {selectedVehicle.spareKeyLocation}
                        </p>
                      </div>
                    </div>

                    <div className="sm:col-span-2 flex items-start gap-2.5 pt-2 border-t border-slate-100">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-slate-500">Status Uji KIR</p>
                        {selectedVehicle.kirRequired ? (
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                              Wajib KIR
                            </span>
                            {selectedVehicle.kirNumber && (
                              <span className="font-mono text-slate-700">
                                No: {selectedVehicle.kirNumber}
                              </span>
                            )}
                            <span
                              className={`font-mono tabular-nums font-medium ${
                                selectedVehicle.kirExpiryDate &&
                                daysUntil(selectedVehicle.kirExpiryDate) < 0
                                  ? 'text-red-700'
                                  : selectedVehicle.kirExpiryDate &&
                                      daysUntil(selectedVehicle.kirExpiryDate) <=
                                        db.settings.reminderDaysStnk
                                    ? 'text-amber-800'
                                    : 'text-slate-900'
                              }`}
                            >
                              Masa Aktif:{' '}
                              {selectedVehicle.kirExpiryDate
                                ? formatDateId(selectedVehicle.kirExpiryDate)
                                : '-'}
                              {selectedVehicle.kirExpiryDate &&
                                daysUntil(selectedVehicle.kirExpiryDate) <=
                                  db.settings.reminderDaysStnk &&
                                ` (${formatDueLabel(daysUntil(selectedVehicle.kirExpiryDate))})`}
                            </span>
                            {selectedVehicle.kirCost !== undefined && selectedVehicle.kirCost > 0 && (
                              <span className="font-mono tabular-nums text-slate-600">
                                Biaya: {formatRupiah(selectedVehicle.kirCost)}
                              </span>
                            )}
                            {selectedVehicle.kirPhotoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    url: selectedVehicle.kirPhotoDataUrl!,
                                    title:
                                      selectedVehicle.kirPhotoName ??
                                      `Buku KIR ${selectedVehicle.plateNumber}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium cursor-pointer"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                                Lihat Buku KIR
                              </button>
                            )}
                          </div>
                        ) : (
                          <p className="text-sm font-medium text-slate-600 mt-0.5">
                            Tidak Wajib KIR
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Legal & Ownership Metadata Grid */}
                  <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500">Pemilik / PT</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {selectedVehicle.ownerEntity || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Pemegang Asset</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {selectedVehicle.assetHolder || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">No. BPKB / Posisi BPKB</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        <span className="font-mono">{selectedVehicle.bpkbNumber || '-'}</span>
                        {selectedVehicle.bpkbLocation ? ` · ${selectedVehicle.bpkbLocation}` : ''}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">No. Rangka</p>
                      <p className="font-mono text-slate-800 mt-0.5 break-all">
                        {selectedVehicle.chassisNumber || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">No. Mesin</p>
                      <p className="font-mono text-slate-800 mt-0.5 break-all">
                        {selectedVehicle.engineNumber || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Karoseri / Keterangan</p>
                      <p className="text-slate-800 mt-0.5">
                        {selectedVehicle.karoseriNotes || selectedVehicle.notes || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Alokasi / Rencana Penempatan</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {selectedVehicle.plannedLocation || 'Cadangan Bebas (Belum dialokasikan)'}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-slate-500">Remarks / Catatan Penempatan</p>
                      <p className="text-slate-800 mt-0.5">
                        {selectedVehicle.placementRemarks || '-'}
                      </p>
                    </div>
                  </div>

                  {/* Quick availability status switcher */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">Ubah status ketersediaan unit:</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={selectedVehicle.availabilityStatus}
                        onChange={(e) => {
                          const nextStatus = e.target.value as VehicleAvailabilityStatus;
                          if (nextStatus === 'Nonaktif') {
                            if (canEditMaster) {
                              setLifecycleModal({ kind: 'deactivate', vehicle: selectedVehicle });
                            }
                            return;
                          }
                          if (
                            selectedVehicle.availabilityStatus === 'Nonaktif' &&
                            canEditMaster
                          ) {
                            setLifecycleModal({ kind: 'reactivate', vehicle: selectedVehicle });
                            return;
                          }
                          updateVehicleAvailability(selectedVehicle.id, nextStatus);
                        }}
                        className="h-8 px-2.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-800"
                        aria-label="Status ketersediaan unit"
                      >
                        {AVAILABILITY_OPTIONS.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            disabled={opt === 'Nonaktif' && !canEditMaster}
                          >
                            {opt}
                          </option>
                        ))}
                      </select>
                      {canEditMaster && (() => {
                        const selCounts = hrgaService.getVehicleHistoryCounts(
                          db,
                          selectedVehicle.id
                        );
                        const selHasHistory = selCounts.totalCount > 0;
                        const selBreakdown = hrgaService.formatVehicleHistoryBreakdown(selCounts);
                        const selInactive = selectedVehicle.availabilityStatus === 'Nonaktif';
                        return (
                          <>
                            {selInactive ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLifecycleModal({
                                    kind: 'reactivate',
                                    vehicle: selectedVehicle,
                                  })
                                }
                                className="h-8 inline-flex items-center gap-1 px-2.5 rounded border border-emerald-300 bg-white hover:bg-emerald-50 text-xs font-medium text-emerald-800 cursor-pointer"
                              >
                                <ArchiveRestore className="w-3.5 h-3.5" />
                                Aktifkan Kembali
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setLifecycleModal({
                                    kind: 'deactivate',
                                    vehicle: selectedVehicle,
                                  })
                                }
                                disabled={selCounts.hasActiveLoan}
                                title={
                                  selCounts.hasActiveLoan
                                    ? 'Selesaikan peminjaman aktif terlebih dahulu'
                                    : 'Arsipkan unit tanpa menghapus riwayat Control Card'
                                }
                                className="h-8 inline-flex items-center gap-1 px-2.5 rounded border border-amber-300 bg-white hover:bg-amber-50 text-xs font-medium text-amber-900 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Archive className="w-3.5 h-3.5" />
                                Nonaktifkan / Arsipkan
                              </button>
                            )}
                            {selHasHistory ? (
                              <button
                                type="button"
                                disabled
                                title={`Hapus permanen dikunci karena sudah memiliki riwayat (${selBreakdown}). Gunakan Nonaktifkan / Arsipkan.`}
                                className="h-8 inline-flex items-center gap-1 px-2.5 rounded border border-slate-200 bg-slate-100 text-xs font-medium text-slate-400 cursor-not-allowed"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                Hapus Permanen
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setLifecycleModal({
                                    kind: 'delete',
                                    vehicle: selectedVehicle,
                                  })
                                }
                                className="h-8 inline-flex items-center gap-1 px-2.5 rounded border border-red-200 bg-white hover:bg-red-50 text-xs font-medium text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Hapus Permanen
                              </button>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                  {selectedVehicle.availabilityStatus === 'Nonaktif' &&
                    (selectedVehicle.deactivationReason || selectedVehicle.deactivatedBy) && (
                      <div className="mt-3 px-3 py-2 rounded border border-amber-200 bg-amber-50/80 text-xs text-amber-900">
                        <strong>Unit Diarsipkan:</strong>{' '}
                        {selectedVehicle.deactivationReason ?? '-'}
                        {selectedVehicle.deactivatedBy
                          ? ` · Oleh ${selectedVehicle.deactivatedBy}`
                          : ''}
                        {selectedVehicle.deactivatedAt
                          ? ` (${new Date(selectedVehicle.deactivatedAt).toLocaleString('id-ID')})`
                          : ''}
                      </div>
                    )}
                </div>

                {/* Vehicle Logs */}
                <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-900">
                      Riwayat Inspeksi &amp; Servis Unit Ini
                    </h4>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {vehicleLogs.length} catatan
                    </span>
                  </div>

                  {vehicleLogs.length === 0 ? (
                    <div className="px-5 py-8 text-center">
                      <Car className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
                      <p className="text-sm text-slate-600">Belum ada riwayat servis untuk unit ini.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {vehicleLogs.map((log) => {
                        const locked = isRecordLocked(log.status);
                        const isServiceTx = log.recordType !== 'Inspeksi Rutin';
                        const canDelete = isServiceTx
                          ? isDeveloper(role)
                          : !(locked && role === 'field');
                        return (
                          <div key={log.id} className="px-5 py-4 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div>
                                <p className="text-xs text-slate-500">
                                  {formatDateId(log.date)} · {log.recordType} ·{' '}
                                  <span className="font-mono tabular-nums">
                                    {formatNumberId(log.odometerKm)} km
                                  </span>
                                </p>
                                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                                  {log.workDescription || log.workshop}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {log.workshop}
                                  {log.qty ? ` · Qty: ${log.qty}` : ''}
                                  {log.partBrandType ? ` · Merk/Tipe: ${log.partBrandType}` : ''}
                                </p>
                                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                  {log.notes}
                                </p>
                              </div>
                              <div className="text-left sm:text-right shrink-0">
                                <p className="text-sm font-mono tabular-nums font-bold text-slate-900">
                                  {formatRupiah(log.cost)}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">{log.createdBy}</p>
                                {log.approvedBy && (
                                  <p className="text-[11px] text-emerald-800 mt-0.5">
                                    Disetujui: {log.approvedBy}
                                  </p>
                                )}
                              </div>
                            </div>

                            {log.serviceItems && log.serviceItems.length > 0 && (
                              <ServiceItemsBreakdown
                                items={log.serviceItems}
                                additionalCost={log.additionalCost}
                                useManualTotal={log.useManualTotal}
                                totalCost={log.cost}
                              />
                            )}

                            {log.checklist && (
                              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs pt-1">
                                {CHECKLIST_LABELS.map((item) => {
                                  const ok = log.checklist?.[item.key] ?? false;
                                  return (
                                    <span
                                      key={item.key}
                                      className={`inline-flex items-center gap-1 ${
                                        ok ? 'text-emerald-700' : 'text-red-700 font-medium'
                                      }`}
                                    >
                                      {ok ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                                      {item.label}
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <StatusBadge status={log.status} showLockWhenApproved={locked} />
                                {log.documentStatus && (
                                  <span
                                    className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                      log.documentStatus === 'Selesai (PP & History)'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-amber-50 text-amber-900 border-amber-200'
                                    }`}
                                  >
                                    {log.documentStatus}
                                  </span>
                                )}
                                {log.photoDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewPhoto({
                                        url: log.photoDataUrl!,
                                        title: log.photoName ?? `Nota ${selectedVehicle.plateNumber}`,
                                      })
                                    }
                                    className="text-xs font-medium text-blue-800 hover:underline cursor-pointer"
                                  >
                                    Lihat Foto Nota
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                {isAdminOrDev(role) && log.status !== 'Selesai / Disetujui' && (
                                  <button
                                    type="button"
                                    onClick={() => updateFleetLogStatus(log.id, 'Selesai / Disetujui')}
                                    className="px-2.5 py-1 rounded text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                                  >
                                    Setujui
                                  </button>
                                )}
                                {canDelete ? (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteLogId(log.id)}
                                    className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                    title="Hapus catatan"
                                    aria-label="Hapus catatan"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <span
                                    className="inline-flex items-center gap-1 text-xs text-slate-400"
                                    title="Data Selesai / Disetujui dikunci untuk Staf Lapangan"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                    Terkunci
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Compact Audit Log for Admin & Developer */}
                {canEditMaster && db.vehicleAuditLogs && db.vehicleAuditLogs.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-slate-900">
                        Audit Log Perubahan Status Armada ({db.vehicleAuditLogs.length})
                      </h4>
                    </div>
                    <div className="divide-y divide-slate-200 text-xs max-h-64 overflow-y-auto">
                      {db.vehicleAuditLogs.slice(0, 10).map((log) => (
                        <div
                          key={log.id}
                          className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              <span className="font-mono">{log.plateNumber}</span> — {log.brandModel}{' '}
                              <span
                                className={`ml-1 inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none ${
                                  log.action === 'Hapus Permanen'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : log.action === 'Nonaktifkan'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : log.action === 'Edit Data' ||
                                          log.action === 'Edit Pajak / KIR' ||
                                          log.action === 'Edit Bangunan'
                                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                }`}
                              >
                                {log.action}
                              </span>
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              Alasan: {log.reason} · Oleh:{' '}
                              <strong className="font-medium">{log.performedBy}</strong>
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                            {new Date(log.timestamp).toLocaleString('id-ID')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
                );
              })()
            ) : (
              <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">
                Pilih salah satu unit kendaraan untuk melihat detail.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1B: Penempatan Unit & Mutasi */}
      {tab === 'placement' && (
        <PlacementPanel
          onOpenControlCard={(vehId, mode) => {
            setControlCardVehicleId(vehId);
            setControlCardMode(mode);
          }}
          onEditVehicle={canEditMaster ? (veh) => setEditingVehicle(veh) : undefined}
        />
      )}

      {/* TAB 2: Pajak & Legal */}
      {tab === 'tax' && (
        <TaxLegalPanel
          onOpenControlCard={(vehId, mode) => {
            setControlCardVehicleId(vehId);
            setControlCardMode(mode);
          }}
        />
      )}

      {/* TAB 2B: Audit Lapangan */}
      {tab === 'fieldAudit' && (
        <FieldAuditPanel
          onOpenControlCard={(vehId, mode) => {
            setControlCardVehicleId(vehId);
            setControlCardMode(mode);
          }}
        />
      )}

      {/* TAB 3: History Servis & PP */}
      {tab === 'serviceHistory' && (
        <ServiceHistoryPpPanel
          onOpenControlCard={(vehId, mode) => {
            setControlCardVehicleId(vehId);
            setControlCardMode(mode);
          }}
          onOpenAddForm={() => {
            setTab('form');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      )}

      {/* TAB 4: Inspection & Service / PP Entry Form */}
      {tab === 'form' && (
        <form
          onSubmit={handleSubmit}
          className="max-w-5xl bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Form Inspeksi Rutin &amp; Pencatatan Servis
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Odometer unit otomatis diperbarui jika nilai KM baru lebih tinggi dari data terakhir.
              </p>
            </div>
            {hasDraft && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-emerald-700 font-medium">Draf tersimpan</span>
                <button
                  type="button"
                  onClick={() => {
                    clearDraft();
                    notify('info', 'Draf form dibersihkan');
                  }}
                  className="text-slate-500 hover:text-red-700 underline cursor-pointer"
                >
                  Hapus draf
                </button>
              </div>
            )}
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="fleet-vehicle" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Unit Kendaraan *
                </label>
                <SearchableSelect
                  id="fleet-vehicle"
                  options={vehicleOptions}
                  value={formVehicleId}
                  onChange={handleFormVehicleChange}
                  placeholder="Pilih kendaraan..."
                  searchPlaceholder="Ketik plat nomor, merk, atau unit..."
                />
              </div>

              <div>
                <label htmlFor="fleet-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal *
                </label>
                <input
                  id="fleet-date"
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="fleet-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jenis Pencatatan *
                </label>
                <select
                  id="fleet-type"
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as FleetRecordType)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                >
                  {RECORD_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="fleet-workshop" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Bengkel / Lokasi {formType !== 'Inspeksi Rutin' ? '*' : '(Opsional)'}
                </label>
                <input
                  id="fleet-workshop"
                  type="text"
                  value={formWorkshop}
                  onChange={(e) => setFormWorkshop(e.target.value)}
                  placeholder={
                    formType === 'Inspeksi Rutin'
                      ? 'Internal Pool HRGA'
                      : 'Contoh: Auto2000 Sudirman'
                  }
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="fleet-km" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Odometer (KM) *
                </label>
                <input
                  id="fleet-km"
                  type="number"
                  min={0}
                  required
                  value={formKm}
                  onChange={(e) => setFormKm(Number(e.target.value) || 0)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="fleet-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status Catatan
                </label>
                <select
                  id="fleet-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TicketStatus)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                >
                  {allowedStatusOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="fleet-cost" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {formServiceItems.length > 0 && !formUseManualTotal
                    ? 'Nominal Total (Otomatis dari item)'
                    : 'Nominal Biaya (Rupiah)'}
                </label>
                {formServiceItems.length > 0 && !formUseManualTotal ? (
                  <div className="w-full h-11 lg:h-10 px-3 rounded-md border border-blue-200 bg-blue-50/70 flex items-center text-sm font-mono tabular-nums font-bold text-blue-900">
                    {formatRupiah(
                      Math.max(0, sumServiceItems(formServiceItems) + formAdditionalCost)
                    )}
                  </div>
                ) : (
                  <CurrencyInput
                    id="fleet-cost"
                    value={formCost}
                    onChange={setFormCost}
                    placeholder="0"
                  />
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="fleet-work-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Uraian Ringkas Pekerjaan / Sparepart (Opsional bila memakai rincian item)
                </label>
                <input
                  id="fleet-work-desc"
                  type="text"
                  value={formWorkDesc}
                  onChange={(e) => setFormWorkDesc(e.target.value)}
                  placeholder="Contoh: Servis berkala 50.000 km & penggantian rem depan"
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>

              {formServiceItems.length === 0 && (
                <>
                  <div>
                    <label htmlFor="fleet-qty" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Qty
                    </label>
                    <input
                      id="fleet-qty"
                      type="number"
                      min={1}
                      value={formQty}
                      onChange={(e) => setFormQty(Number(e.target.value) || 1)}
                      className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="fleet-part-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Merk / Tipe Sparepart (Opsional)
                    </label>
                    <input
                      id="fleet-part-brand"
                      type="text"
                      value={formPartBrand}
                      onChange={(e) => setFormPartBrand(e.target.value)}
                      placeholder="Contoh: TMO 5W-30 / Akebono"
                      className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                    />
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label htmlFor="fleet-doc-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status Dokumen PP
                </label>
                <select
                  id="fleet-doc-status"
                  value={formDocStatus}
                  disabled={!isAdminOrDev(role)}
                  onChange={(e) => setFormDocStatus(e.target.value as ServiceDocumentStatus)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="PP Rencana">PP Rencana (Pengajuan / Estimasi)</option>
                  {isAdminOrDev(role) && (
                    <option value="Selesai (PP & History)">
                      Selesai (PP &amp; History) — Final / Terverifikasi
                    </option>
                  )}
                </select>
                {!isAdminOrDev(role) && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Staf Lapangan hanya dapat mengajukan sebagai PP Rencana; finalisasi oleh Admin HRGA.
                  </p>
                )}
              </div>
            </div>

            {formType !== 'Inspeksi Rutin' && (
              <ServiceItemsEditor
                items={formServiceItems}
                onChange={setFormServiceItems}
                additionalCost={formAdditionalCost}
                onAdditionalCostChange={setFormAdditionalCost}
                useManualTotal={formUseManualTotal}
                onUseManualTotalChange={setFormUseManualTotal}
                manualTotal={formCost}
                onManualTotalChange={setFormCost}
              />
            )}

            {formType === 'Inspeksi Rutin' && (
              <div className="pt-3 border-t border-slate-200">
                <p className="text-xs font-medium text-slate-700 mb-2.5">
                  Daftar Periksa Inspeksi (Centang bila kondisi baik)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CHECKLIST_LABELS.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checklist[item.key]}
                        onChange={(e) =>
                          setChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="w-4 h-4 accent-blue-800"
                      />
                      <span className="text-sm text-slate-800">{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="fleet-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Pekerjaan / Temuan
              </label>
              <textarea
                id="fleet-notes"
                rows={3}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Tulis rincian suku cadang, pekerjaan, atau temuan inspeksi..."
                className="w-full p-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <ImageUploadField
              label="Foto Bukti / Nota Servis (Opsional)"
              value={formPhotoUrl}
              fileName={formPhotoName}
              onChange={(url, name) => {
                setFormPhotoUrl(url);
                setFormPhotoName(name);
              }}
            />
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setTab('units')}
              className="px-4 py-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white cursor-pointer"
            >
              Simpan Catatan
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Vehicle Loans */}
      {tab === 'loans' && <VehicleLoansPanel />}

      {/* Control Card Modal (rendered outside no-print-on-card inside App portal? Keep sibling!) */}
      <ConfirmDialog
        open={Boolean(deleteLogId)}
        title="Hapus Catatan Armada?"
        description="Tindakan ini akan menghapus catatan servis/inspeksi dari riwayat sandbox."
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteLogId(null)}
        onConfirm={() => {
          if (deleteLogId) deleteFleetLog(deleteLogId);
          setDeleteLogId(null);
        }}
      />

      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">{previewPhoto.title}</p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img src={previewPhoto.url} alt={previewPhoto.title} className="max-h-[75vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Control Card rendered outside .no-print-on-card so print rules isolate it cleanly */}
      {controlCardVehicle && (
        <VehicleControlCardModal
          vehicle={controlCardVehicle}
          mode={controlCardMode}
          onModeChange={(nextMode) => setControlCardMode(nextMode)}
          onClose={() => setControlCardVehicleId(null)}
        />
      )}

      {canEditMaster && (
        <VehicleEditModal
          vehicle={editingVehicle}
          onClose={() => setEditingVehicle(null)}
          onSave={updateVehicle}
        />
      )}

      {canEditMaster && (
        <VehicleLifecycleModal
          target={lifecycleModal}
          historyBreakdown={
            lifecycleModal
              ? hrgaService.formatVehicleHistoryBreakdown(
                  hrgaService.getVehicleHistoryCounts(db, lifecycleModal.vehicle.id)
                )
              : undefined
          }
          onClose={() => setLifecycleModal(null)}
          onConfirm={(kind: VehicleLifecycleAction, vehicleId: string, reason: string) => {
            if (kind === 'deactivate') return deactivateVehicle(vehicleId, reason);
            if (kind === 'reactivate') return reactivateVehicle(vehicleId, reason);
            const ok = deleteVehicle(vehicleId, reason);
            if (ok && selectedVehicleId === vehicleId) {
              const fallback = db.vehicles.find((v) => v.id !== vehicleId);
              setSelectedVehicleId(fallback?.id ?? '');
            }
            return ok;
          }}
        />
      )}
    </>
  );
}
