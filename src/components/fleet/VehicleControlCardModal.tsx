import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Car,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Image as ImageIcon,
  KeyRound,
  Pencil,
  Printer,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type { FleetLog, ServiceDocumentStatus, ServiceLineItem, Vehicle } from '../../types/hrga';
import type { ControlCardMode } from '../../utils/sessionState';
import {
  daysUntil,
  formatDateId,
  formatDateTimeId,
  formatDueLabel,
  formatNumberId,
  formatRupiah,
} from '../../utils/format';
import {
  doesVehicleNeedLocationVerification,
  getVehiclePlacementStatus,
} from '../../utils/placement';
import { AvailabilityBadge, ActiveLoanBadge, SpareKeyBadge } from '../ui/UnitBadges';
import { BrandLogo } from '../ui/BrandLogo';
import { StatusBadge } from '../ui/StatusBadge';
import { resolveAppName, resolveOrgName } from '../../utils/branding';
import { getFieldAuditPhotos } from '../../utils/fieldAuditPhotos';
import { getLoanDisplayInfo } from '../../utils/loanDisplay';
import { isDeveloper } from '../../utils/permissions';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ServiceItemsBreakdown } from './ServiceItemsBreakdown';
import { ServiceLogEditModal } from './ServiceLogEditModal';

type GeneralTimelineFilter = 'all' | 'loan' | 'inspection' | 'fieldAudit' | 'key';
type ServiceDocFilter = 'all' | ServiceDocumentStatus | 'Budget Pajak';
type ServiceCategoryFilter =
  | 'all'
  | 'Servis Berkala'
  | 'Perbaikan'
  | 'Ganti Suku Cadang'
  | 'Pajak / STNK'
  | 'Budget Pajak';

interface TimelineEntry {
  id: string;
  date: string;
  displayDate: string;
  kind: 'loan' | 'inspection' | 'fieldAudit' | 'key' | 'service' | 'taxBudget';
  categoryLabel: string;
  title: string;
  subtitle: string;
  km?: number;
  cost?: number;
  qty?: number;
  partBrandType?: string;
  serviceItems?: ServiceLineItem[];
  additionalCost?: number;
  useManualTotal?: boolean;
  documentStatus?: ServiceDocumentStatus | 'Budget Pajak';
  notes: string;
  actor?: string;
  secondaryActor?: string;
  approvedBy?: string;
  statusLabel?: string;
  photoUrl?: string;
  photoTitle?: string;
  secondaryPhotoUrl?: string;
  secondaryPhotoTitle?: string;
  photos?: Array<{ id: string; url: string; title: string; caption?: string }>;
  rawFleetLog?: FleetLog;
}

interface VehicleControlCardModalProps {
  vehicle: Vehicle | null;
  mode: ControlCardMode;
  onModeChange: (mode: ControlCardMode) => void;
  onClose: () => void;
}

export function VehicleControlCardModal({
  vehicle,
  mode,
  onModeChange,
  onClose,
}: VehicleControlCardModalProps) {
  const { db, role, deleteFleetLog } = useHrga();
  const isDev = isDeveloper(role);
  const [generalFilter, setGeneralFilter] = useState<GeneralTimelineFilter>('all');
  const [serviceFilter, setServiceFilter] = useState<ServiceCategoryFilter>('all');
  const [docStatusFilter, setDocStatusFilter] = useState<ServiceDocFilter>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [editingServiceLog, setEditingServiceLog] = useState<FleetLog | null>(null);
  const [deleteTargetLog, setDeleteTargetLog] = useState<FleetLog | null>(null);
  const [previewGallery, setPreviewGallery] = useState<{
    items: Array<{ url: string; title: string; caption?: string }>;
    index: number;
  } | null>(null);

  useEffect(() => {
    if (!vehicle) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (deleteTargetLog) setDeleteTargetLog(null);
        else if (editingServiceLog) setEditingServiceLog(null);
        else if (previewGallery) setPreviewGallery(null);
        else onClose();
      } else if (previewGallery && previewGallery.items.length > 1) {
        if (e.key === 'ArrowLeft') {
          setPreviewGallery((prev) =>
            prev
              ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
              : null,
          );
        } else if (e.key === 'ArrowRight') {
          setPreviewGallery((prev) =>
            prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null,
          );
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [vehicle, onClose, previewGallery, editingServiceLog, deleteTargetLog]);

  // Tax records linked to this vehicle
  const linkedTaxRecords = useMemo(() => {
    if (!vehicle) return [];
    return (db.taxRecords ?? [])
      .filter((t) => t.vehicleId === vehicle.id)
      .sort((a, b) => b.annualTaxDueDate.localeCompare(a.annualTaxDueDate));
  }, [vehicle, db.taxRecords]);

  // Placement mutation history linked to this vehicle
  const linkedPlacementMutations = useMemo(() => {
    if (!vehicle) return [];
    return (db.placementMutations ?? [])
      .filter((m) => m.vehicleId === vehicle.id)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  }, [vehicle, db.placementMutations]);

  // Operational records (General Control Card)
  const generalEntries = useMemo<TimelineEntry[]>(() => {
    if (!vehicle) return [];
    const items: TimelineEntry[] = [];

    db.fleetLogs
      .filter((l) => l.vehicleId === vehicle.id && l.recordType === 'Inspeksi Rutin')
      .forEach((l) => {
        items.push({
          id: `insp-${l.id}`,
          date: l.date,
          displayDate: formatDateId(l.date),
          kind: 'inspection',
          categoryLabel: 'Inspeksi Rutin',
          title: l.workDescription || l.workshop,
          subtitle: `${l.id} · ${l.workshop}`,
          km: l.odometerKm,
          notes: l.notes,
          actor: l.createdBy,
          approvedBy: l.approvedBy,
          statusLabel: l.status,
          photoUrl: l.photoDataUrl,
          photoTitle: l.photoName ?? `Foto Inspeksi ${vehicle.plateNumber}`,
        });
      });

    db.vehicleLoans
      .filter((loan) => loan.vehicleId === vehicle.id)
      .forEach((loan) => {
        const distText =
          loan.distanceKm !== undefined
            ? `Jarak tempuh ${formatNumberId(loan.distanceKm)} km`
            : 'Unit masih dipinjam';
        items.push({
          id: `loan-${loan.id}`,
          date: loan.outDateTime.slice(0, 10),
          displayDate: formatDateTimeId(loan.outDateTime),
          kind: 'loan',
          categoryLabel: 'Peminjaman Unit',
          title: `${loan.borrowerName} · ${loan.department}`,
          subtitle: `${loan.loanCode} · ${distText}`,
          km: loan.endKm ?? loan.startKm,
          notes: [
            `Keperluan: ${loan.purpose}`,
            loan.returnDateTime
              ? `Kembali: ${formatDateTimeId(loan.returnDateTime)} (Kondisi: ${loan.returnCondition ?? '-'})`
              : 'Status: Belum dikembalikan',
            loan.returnNotes ? `Catatan kembali: ${loan.returnNotes}` : '',
          ]
            .filter(Boolean)
            .join(' | '),
          actor: loan.createdBy,
          secondaryActor: loan.returnedBy,
          statusLabel: loan.status === 'Aktif' ? 'Sedang Dipinjam' : 'Selesai',
          photoUrl: loan.outPhotoDataUrl,
          photoTitle: loan.outPhotoName ?? `Foto Awal ${loan.loanCode}`,
          secondaryPhotoUrl: loan.returnPhotoDataUrl,
          secondaryPhotoTitle: loan.returnPhotoName ?? `Foto Kembali ${loan.loanCode}`,
        });
      });

    db.spareKeyLogs
      .filter((k) => k.vehicleId === vehicle.id)
      .forEach((k) => {
        items.push({
          id: `key-${k.id}`,
          date: k.date,
          displayDate: formatDateId(k.date),
          kind: 'key',
          categoryLabel: 'Cek Kunci Cadangan',
          title: `Status Kunci: ${k.status}`,
          subtitle: `Lokasi: ${k.storageLocation}`,
          notes: k.notes,
          actor: k.checkedBy,
          statusLabel: k.status,
        });
      });

    (db.fieldAudits ?? [])
      .filter((a) => a.vehicleId === vehicle.id)
      .forEach((a) => {
        const checklistEntries = [
          ['Bodi', a.checklist.body],
          ['Ban', a.checklist.tires],
          ['Rem', a.checklist.brakes],
          ['Lampu', a.checklist.lights],
          ['Interior', a.checklist.interior],
          ['Mesin', a.checklist.engine],
        ]
          .filter(([, status]) => status !== 'Baik')
          .map(([label, status]) => `${label}: ${status}`);
        const checklistSummary =
          checklistEntries.length > 0
            ? `Catatan fisik: ${checklistEntries.join(', ')}`
            : 'Seluruh 6 poin fisik dalam kondisi Baik';
        const auditPhotos = getFieldAuditPhotos(a).map((p, idx) => ({
          id: p.id,
          url: p.url,
          title: p.caption || p.name || `Foto ${idx + 1} · Audit ${a.auditCode}`,
          caption: p.caption || `Foto ${idx + 1}`,
        }));
        items.push({
          id: `faud-${a.id}`,
          date: a.date,
          displayDate: formatDateId(a.date),
          kind: 'fieldAudit',
          categoryLabel: 'Audit Lapangan',
          title: `Audit Fisik: ${a.overallCondition}`,
          subtitle: `${a.auditCode} · Kunci: ${a.spareKeyState} (${a.spareKeyLocation})`,
          km: a.odometerKm,
          notes: [checklistSummary, a.findings ? `Temuan: ${a.findings}` : '']
            .filter(Boolean)
            .join('\n'),
          actor: a.inspectorName,
          statusLabel: a.overallCondition,
          photos: auditPhotos.length > 0 ? auditPhotos : undefined,
          photoUrl: auditPhotos.length === 0 ? a.photoDataUrl : undefined,
          photoTitle: a.photoName ?? `Foto Audit ${a.auditCode}`,
        });
      });

    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [vehicle, db.fleetLogs, db.vehicleLoans, db.spareKeyLogs, db.fieldAudits]);

  // Combined Service / PP + Tax Budget records (Service History Control Card)
  const serviceEntries = useMemo<TimelineEntry[]>(() => {
    if (!vehicle) return [];

    const serviceItems: TimelineEntry[] = db.fleetLogs
      .filter((l) => l.vehicleId === vehicle.id && l.recordType !== 'Inspeksi Rutin')
      .map((l) => {
        const docStatus: ServiceDocumentStatus =
          l.documentStatus ??
          (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana');
        return {
          id: `srv-${l.id}`,
          date: l.date,
          displayDate: formatDateId(l.date),
          kind: 'service' as const,
          categoryLabel: l.recordType,
          title: l.workDescription || l.workshop,
          subtitle: `${l.id} · ${l.workshop}`,
          km: l.odometerKm,
          cost: l.cost,
          qty: l.qty,
          partBrandType: l.partBrandType,
          serviceItems: l.serviceItems,
          additionalCost: l.additionalCost,
          useManualTotal: l.useManualTotal,
          documentStatus: docStatus,
          notes: l.notes,
          actor: l.createdBy,
          approvedBy: l.approvedBy,
          statusLabel: l.status,
          photoUrl: l.photoDataUrl,
          photoTitle: l.photoName ?? `Nota ${vehicle.plateNumber} (${l.date})`,
          rawFleetLog: l,
        };
      });

    const taxItems: TimelineEntry[] = linkedTaxRecords.map((t) => ({
      id: `tax-${t.id}`,
      date: t.annualTaxDueDate,
      displayDate: formatDateId(t.annualTaxDueDate),
      kind: 'taxBudget' as const,
      categoryLabel: 'Budget Pajak',
      title: `Pajak Tahunan ${t.budgetYear} — ${t.kitchenLocation}`,
      subtitle: `Bulan Permintaan Dana: ${t.requestMonth} · STNK 5 Thn: ${formatDateId(t.stnk5YearExpiry)}`,
      cost: t.taxBudgetAmount,
      documentStatus: 'Budget Pajak' as const,
      notes: t.notes || `Jadwal budget pajak & legal untuk unit ${t.unitCode} (${t.plateNumber}).`,
      actor: t.createdBy,
      statusLabel: `Budget ${t.budgetYear}`,
    }));

    return [...serviceItems, ...taxItems].sort((a, b) => b.date.localeCompare(a.date));
  }, [vehicle, db.fleetLogs, linkedTaxRecords]);

  const activeSourceEntries = mode === 'general' ? generalEntries : serviceEntries;

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    activeSourceEntries.forEach((t) => {
      if (t.date.length >= 4) set.add(t.date.slice(0, 4));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeSourceEntries]);

  const filteredEntries = useMemo(() => {
    return activeSourceEntries.filter((entry) => {
      if (yearFilter !== 'all' && !entry.date.startsWith(yearFilter)) return false;
      if (mode === 'general' && generalFilter !== 'all' && entry.kind !== generalFilter) {
        return false;
      }
      if (mode === 'service') {
        if (serviceFilter !== 'all' && entry.categoryLabel !== serviceFilter) return false;
        if (docStatusFilter !== 'all' && entry.documentStatus !== docStatusFilter) return false;
      }
      return true;
    });
  }, [activeSourceEntries, yearFilter, mode, generalFilter, serviceFilter, docStatusFilter]);

  const serviceStats = useMemo(() => {
    if (!vehicle) {
      return {
        completedCost: 0,
        plannedPpCost: 0,
        taxBudgetTotal: 0,
        freq: 0,
        avgCost: 0,
        filteredCost: 0,
      };
    }
    const logs = db.fleetLogs.filter(
      (l) => l.vehicleId === vehicle.id && l.recordType !== 'Inspeksi Rutin'
    );
    const completedLogs = logs.filter(
      (l) =>
        (l.documentStatus ??
          (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana')) ===
        'Selesai (PP & History)'
    );
    const plannedLogs = logs.filter(
      (l) =>
        (l.documentStatus ??
          (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana')) ===
        'PP Rencana'
    );
    const completedCost = completedLogs.reduce((s, l) => s + l.cost, 0);
    const plannedPpCost = plannedLogs.reduce((s, l) => s + l.cost, 0);
    const taxBudgetTotal = linkedTaxRecords.reduce((s, t) => s + t.taxBudgetAmount, 0);
    const nonTaxLogs = completedLogs.filter((l) => l.recordType !== 'Pajak / STNK');
    const freq = nonTaxLogs.length;
    const avgCost = freq > 0 ? Math.round(nonTaxLogs.reduce((s, l) => s + l.cost, 0) / freq) : 0;
    const filteredCost =
      mode === 'service' ? filteredEntries.reduce((s, e) => s + (e.cost ?? 0), 0) : 0;

    return { completedCost, plannedPpCost, taxBudgetTotal, freq, avgCost, filteredCost };
  }, [vehicle, db.fleetLogs, linkedTaxRecords, mode, filteredEntries]);

  const operationalStats = useMemo(() => {
    if (!vehicle) {
      return { totalLoans: 0, activeLoans: 0, inspections: 0, fieldAudits: 0, keyChecks: 0 };
    }
    const loans = db.vehicleLoans.filter((l) => l.vehicleId === vehicle.id);
    return {
      totalLoans: loans.length,
      activeLoans: loans.filter((l) => l.status === 'Aktif').length,
      inspections: db.fleetLogs.filter(
        (l) => l.vehicleId === vehicle.id && l.recordType === 'Inspeksi Rutin'
      ).length,
      fieldAudits: (db.fieldAudits ?? []).filter((a) => a.vehicleId === vehicle.id).length,
      keyChecks: db.spareKeyLogs.filter((k) => k.vehicleId === vehicle.id).length,
    };
  }, [vehicle, db.vehicleLoans, db.fleetLogs, db.spareKeyLogs, db.fieldAudits]);

  if (!vehicle) return null;

  const stnkDays = daysUntil(vehicle.stnkDueDate);
  const kirDays = vehicle.kirRequired && vehicle.kirExpiryDate ? daysUntil(vehicle.kirExpiryDate) : null;
  const loanInfo = getLoanDisplayInfo(vehicle, db.vehicleLoans);

  function handlePrint() {
    document.body.classList.add('printing-control-card');
    const cleanup = () => {
      document.body.classList.remove('printing-control-card');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 control-card-print-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Control Card ${vehicle.unitCode} ${vehicle.plateNumber}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[94vh] bg-white border border-slate-200 rounded-md flex flex-col overflow-hidden control-card-print-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col gap-3 bg-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <BrandLogo
                settings={db.settings}
                alt={`Logo ${resolveAppName(db.settings)}`}
                className="h-9 w-9 sm:h-10 sm:w-10 object-contain rounded shrink-0 mt-0.5"
              />
              <div className="min-w-0">
                <p className="text-xs text-slate-500">
                  {mode === 'general'
                    ? 'Control Card Umum · Identitas Legal & Operasional'
                    : 'Control Card History Servis & PP · Biaya, Perawatan & Budget Pajak'}{' '}
                  — {resolveAppName(db.settings)} · {resolveOrgName(db.settings)}
                </p>
                <h2 className="text-lg font-bold text-slate-900 flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-xs font-semibold">
                    {vehicle.unitCode}
                  </span>
                  <span className="font-mono">{vehicle.plateNumber}</span>
                  <span className="font-medium text-slate-600 text-base">— {vehicle.brandModel}</span>
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 print-hidden">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {mode === 'general' ? 'Cetak / PDF Umum' : 'Cetak / PDF Servis'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                aria-label="Tutup Control Card"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="inline-flex p-1 bg-slate-200/70 rounded-md self-start print-hidden">
            <button
              type="button"
              onClick={() => {
                onModeChange('general');
                setYearFilter('all');
                setDocStatusFilter('all');
              }}
              className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                mode === 'general'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Control Card Umum
            </button>
            <button
              type="button"
              onClick={() => {
                onModeChange('service');
                setYearFilter('all');
              }}
              className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                mode === 'service'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              History Servis, PP &amp; Pajak
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 control-card-print-body">
          {/* Identity Section */}
          <section className="border border-slate-200 rounded-md p-4 sm:p-5 print-break-inside-avoid">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                {mode === 'general'
                  ? 'Identitas Legal, Kepemilikan & Status Operasional'
                  : 'Identitas Relasi Unit'}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <AvailabilityBadge status={vehicle.availabilityStatus} />
                {mode === 'general' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    Kunci: <SpareKeyBadge state={vehicle.spareKeyState} />
                  </span>
                )}
              </div>
            </div>

            {vehicle.availabilityStatus === 'Nonaktif' && (
              <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <p className="font-semibold">Unit Nonaktif / Diarsipkan</p>
                <p className="mt-0.5">
                  {vehicle.deactivationReason
                    ? `Alasan: ${vehicle.deactivationReason}`
                    : 'Unit disembunyikan dari form peminjaman/inspeksi baru; seluruh riwayat tetap tersimpan.'}
                  {vehicle.deactivatedBy ? ` · Oleh: ${vehicle.deactivatedBy}` : ''}
                  {vehicle.deactivatedAt
                    ? ` (${new Date(vehicle.deactivatedAt).toLocaleString('id-ID')})`
                    : ''}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">ID Unit &amp; Nopol Aktif</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">
                  {vehicle.unitCode} · {vehicle.plateNumber}
                </p>
                {vehicle.oldPlateNumber && (
                  <p className="text-[11px] font-mono text-slate-500">
                    Nopol Lama: {vehicle.oldPlateNumber}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-slate-500">Kategori / Merk / Tipe Bodi</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {vehicle.type} · {vehicle.brandModel}
                </p>
                <p className="text-[11px] text-slate-500">
                  {vehicle.bodyType || '-'} · {vehicle.year}
                  {vehicle.color ? ` · ${vehicle.color}` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Lokasi / Penempatan Saat Ini</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {loanInfo.permanentLocation}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                    {getVehiclePlacementStatus(vehicle)}
                  </span>
                  {vehicle.placementStartDate && (
                    <span className="font-mono tabular-nums text-slate-500">
                      Sejak {formatDateId(vehicle.placementStartDate)}
                    </span>
                  )}
                </div>
                {loanInfo.isLoaned && (
                  <div className="mt-1.5">
                    <ActiveLoanBadge
                      label={loanInfo.loanBadgeLabel}
                      dateLabel={loanInfo.loanDateLabel}
                    />
                  </div>
                )}
                {doesVehicleNeedLocationVerification(vehicle, db.placementLocations ?? []) && (
                  <p className="text-[11px] font-medium text-amber-800 mt-1 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    Perlu verifikasi lokasi
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-slate-500">Odometer Terakhir</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatNumberId(vehicle.lastOdometerKm)} km
                </p>
              </div>

              {mode === 'general' && (
                <>
                  <div>
                    <p className="text-xs text-slate-500">Pemilik / PT</p>
                    <p className="font-medium text-slate-900 mt-0.5">{vehicle.ownerEntity || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Pemegang Asset</p>
                    <p className="font-medium text-slate-900 mt-0.5">{vehicle.assetHolder || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">No. BPKB</p>
                    <p className="font-mono text-xs font-medium text-slate-900 mt-0.5">
                      {vehicle.bpkbNumber || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Posisi BPKB</p>
                    <p className="font-medium text-slate-900 mt-0.5">{vehicle.bpkbLocation || '-'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">No. Rangka</p>
                    <p className="font-mono text-xs text-slate-900 mt-0.5 break-all">
                      {vehicle.chassisNumber || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">No. Mesin</p>
                    <p className="font-mono text-xs text-slate-900 mt-0.5 break-all">
                      {vehicle.engineNumber || '-'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Karoseri / Keterangan Spesifikasi</p>
                    <p className="text-xs text-slate-800 mt-0.5 leading-relaxed">
                      {vehicle.karoseriNotes || vehicle.notes || '-'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Alokasi / Rencana Penempatan (Home Branch)</p>
                    <p className="text-xs font-semibold text-slate-900 mt-0.5">
                      {vehicle.plannedLocation || 'Cadangan Bebas (Belum dialokasikan)'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Remarks / Catatan Penempatan</p>
                    <p className="text-xs text-slate-800 mt-0.5 leading-relaxed">
                      {vehicle.placementRemarks || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Jatuh Tempo Pajak Thn</p>
                    <p
                      className={`font-mono tabular-nums font-medium mt-0.5 ${
                        stnkDays < 0
                          ? 'text-red-700'
                          : stnkDays <= db.settings.reminderDaysStnk
                            ? 'text-amber-800'
                            : 'text-slate-900'
                      }`}
                    >
                      {formatDateId(vehicle.stnkDueDate)}
                    </p>
                    {stnkDays <= db.settings.reminderDaysStnk && (
                      <p className="text-[11px] text-slate-500">{formatDueLabel(stnkDays)}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Berlaku STNK 5 Thn</p>
                    <p className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                      {formatDateId(vehicle.plate5YearDueDate)}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Status &amp; Masa Aktif Uji KIR</p>
                    {vehicle.kirRequired ? (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span className="inline-flex px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                          Wajib KIR
                        </span>
                        {vehicle.kirNumber && (
                          <span className="font-mono text-slate-700">No: {vehicle.kirNumber}</span>
                        )}
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            kirDays !== null && kirDays < 0
                              ? 'text-red-700'
                              : kirDays !== null && kirDays <= db.settings.reminderDaysStnk
                                ? 'text-amber-800'
                                : 'text-slate-900'
                          }`}
                        >
                          {vehicle.kirExpiryDate
                            ? `s/d ${formatDateId(vehicle.kirExpiryDate)}`
                            : 'Belum diatur'}
                          {kirDays !== null && kirDays <= db.settings.reminderDaysStnk
                            ? ` (${formatDueLabel(kirDays)})`
                            : ''}
                        </span>
                        {vehicle.kirLastTestDate && (
                          <span className="text-slate-500">
                            Uji terakhir: {formatDateId(vehicle.kirLastTestDate)}
                          </span>
                        )}
                        {vehicle.kirCost !== undefined && vehicle.kirCost > 0 && (
                          <span className="font-mono tabular-nums text-slate-600">
                            {formatRupiah(vehicle.kirCost)}
                          </span>
                        )}
                        {vehicle.kirPhotoDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewGallery({
                                items: [
                                  {
                                    url: vehicle.kirPhotoDataUrl!,
                                    title: vehicle.kirPhotoName ?? `Buku KIR ${vehicle.plateNumber}`,
                                  },
                                ],
                                index: 0,
                              })
                            }
                            className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium cursor-pointer print-hidden"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            Lihat Buku KIR
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm font-medium text-slate-600 mt-0.5">Tidak Wajib KIR</p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Lokasi Kunci Cadangan &amp; Cek Terakhir</p>
                    <p className="font-medium text-slate-900 mt-0.5">
                      {vehicle.spareKeyLocation}
                      {vehicle.spareKeyLastChecked && (
                        <span className="text-xs font-normal text-slate-500">
                          {' '}
                          · Dicek {formatDateId(vehicle.spareKeyLastChecked)}
                          {vehicle.spareKeyCheckedBy ? ` oleh ${vehicle.spareKeyCheckedBy}` : ''}
                        </span>
                      )}
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Ringkasan Jadwal Pajak & Budget (General Mode) */}
            {mode === 'general' && linkedTaxRecords.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-700 mb-2.5">
                  Ringkasan Jadwal STNK / Pajak &amp; Budget ({linkedTaxRecords.length})
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Tahun Budget</th>
                        <th className="py-2 px-3">Bulan Permintaan Dana</th>
                        <th className="py-2 px-3">Jatuh Tempo Pajak</th>
                        <th className="py-2 px-3">STNK 5 Thn</th>
                        <th className="py-2 px-3">Lokasi Dapur</th>
                        <th className="py-2 px-3 text-right">Nominal Budget</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {linkedTaxRecords.map((tax) => (
                        <tr key={tax.id}>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                            {tax.budgetYear}
                          </td>
                          <td className="py-2 px-3 text-slate-700">{tax.requestMonth}</td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                            {formatDateId(tax.annualTaxDueDate)}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                            {formatDateId(tax.stnk5YearExpiry)}
                          </td>
                          <td className="py-2 px-3 text-slate-700">{tax.kitchenLocation}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatRupiah(tax.taxBudgetAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Riwayat Mutasi Penempatan (General Mode) */}
            {mode === 'general' && (
              <div className="mt-5 pt-4 border-t border-slate-200 print-break-inside-avoid">
                <h4 className="text-xs font-semibold text-slate-700 mb-2.5">
                  Riwayat Mutasi Penempatan ({linkedPlacementMutations.length})
                </h4>
                {linkedPlacementMutations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada riwayat perpindahan penempatan tercatat untuk unit ini.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3 whitespace-nowrap">Tgl Efektif</th>
                          <th className="py-2 px-3">Dari → Ke Lokasi</th>
                          <th className="py-2 px-3">Alasan &amp; Catatan</th>
                          <th className="py-2 px-3 whitespace-nowrap">PIC</th>
                          <th className="py-2 px-3 whitespace-nowrap">Status</th>
                          <th className="py-2 px-3 whitespace-nowrap">Petugas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {linkedPlacementMutations.map((mut) => (
                          <tr key={mut.id}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                              {formatDateId(mut.effectiveDate)}
                            </td>
                            <td className="py-2 px-3">
                              <span className="inline-flex flex-wrap items-center gap-1 font-medium text-slate-900">
                                <span>{mut.fromLocation}</span>
                                <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="text-blue-900">{mut.toLocation}</span>
                              </span>
                              <p className="text-[10px] text-slate-500">
                                {mut.mutationCode} · Status unit: {mut.targetStatus}
                              </p>
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {mut.reason}
                              {mut.notes ? (
                                <span className="block text-[10px] text-slate-500">
                                  {mut.notes}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                              {mut.picName}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                  mut.status === 'Disetujui'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : mut.status === 'Ditolak'
                                      ? 'bg-red-50 text-red-800 border-red-200'
                                      : 'bg-amber-50 text-amber-900 border-amber-200'
                                }`}
                              >
                                {mut.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-600">
                              {mut.requestedBy}
                              {mut.approvedBy && mut.approvedBy !== mut.requestedBy
                                ? ` · App: ${mut.approvedBy}`
                                : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Summary KPIs tailored per Mode */}
          {mode === 'general' ? (
            <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 print-break-inside-avoid">
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70">
                <p className="text-xs text-slate-500">Total Peminjaman</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {operationalStats.totalLoans}
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70">
                <p className="text-xs text-slate-500">Peminjaman Aktif</p>
                <p className="text-xl font-bold font-mono tabular-nums text-blue-800 mt-1">
                  {operationalStats.activeLoans}
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70">
                <p className="text-xs text-slate-500">Audit Lapangan</p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
                  {operationalStats.fieldAudits}
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70">
                <p className="text-xs text-slate-500">Inspeksi Rutin</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {operationalStats.inspections}
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70">
                <p className="text-xs text-slate-500">Audit Kunci Cadangan</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {operationalStats.keyChecks}
                </p>
              </div>
            </section>
          ) : (
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 print-break-inside-avoid">
              <div className="border border-emerald-200 rounded-md p-4 bg-emerald-50/50">
                <p className="text-xs text-emerald-900">Biaya Selesai (PP &amp; History)</p>
                <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-950 mt-1">
                  {formatRupiah(serviceStats.completedCost)}
                </p>
              </div>
              <div className="border border-amber-200 rounded-md p-4 bg-amber-50/50">
                <p className="text-xs text-amber-900">Estimasi PP Rencana</p>
                <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-amber-950 mt-1">
                  {formatRupiah(serviceStats.plannedPpCost)}
                </p>
              </div>
              <div className="border border-blue-200 rounded-md p-4 bg-blue-50/50">
                <p className="text-xs text-blue-900">Budget Pajak &amp; Legal</p>
                <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-blue-950 mt-1">
                  {formatRupiah(serviceStats.taxBudgetTotal)}
                </p>
              </div>
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70">
                <p className="text-xs text-slate-500">Frekuensi Servis / Rata-rata</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {serviceStats.freq}x · {formatRupiah(serviceStats.avgCost)}
                </p>
              </div>
            </section>
          )}

          {/* Filter & Records */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {mode === 'general'
                    ? `Ringkasan Log Operasional (${filteredEntries.length} aktivitas)`
                    : `Riwayat Servis, PP & Jadwal Pajak (${filteredEntries.length} item)`}
                </h3>
                {mode === 'service' && (
                  <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                    Total nominal sesuai filter aktif: <strong>{formatRupiah(serviceStats.filteredCost)}</strong>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 print-hidden">
                {mode === 'service' && (
                  <select
                    value={docStatusFilter}
                    onChange={(e) => setDocStatusFilter(e.target.value as ServiceDocFilter)}
                    className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
                    aria-label="Filter status dokumen"
                  >
                    <option value="all">Semua Status Dokumen</option>
                    <option value="PP Rencana">PP Rencana</option>
                    <option value="Selesai (PP & History)">Selesai (PP &amp; History)</option>
                    <option value="Budget Pajak">Budget Pajak</option>
                  </select>
                )}
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
                  aria-label="Filter tahun"
                >
                  <option value="all">Semua Tahun</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      Tahun {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Category filter buttons */}
            <div className="flex flex-wrap items-center gap-1.5 print-hidden">
              {mode === 'general'
                ? (
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'fieldAudit', label: 'Audit Lapangan' },
                      { id: 'loan', label: 'Peminjaman' },
                      { id: 'inspection', label: 'Inspeksi Rutin' },
                      { id: 'key', label: 'Cek Kunci' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setGeneralFilter(f.id)}
                      className={`px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                        generalFilter === f.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))
                : (
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'Servis Berkala', label: 'Servis Berkala' },
                      { id: 'Ganti Suku Cadang', label: 'Ganti Suku Cadang' },
                      { id: 'Perbaikan', label: 'Perbaikan' },
                      { id: 'Pajak / STNK', label: 'Pajak / STNK' },
                      { id: 'Budget Pajak', label: 'Budget Pajak' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setServiceFilter(f.id)}
                      className={`px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                        serviceFilter === f.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
            </div>

            {filteredEntries.length === 0 ? (
              <div className="border border-slate-200 rounded-md p-8 text-center text-sm text-slate-500">
                Belum ada catatan untuk filter yang dipilih.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEntries.map((entry) => {
                  const Icon =
                    entry.categoryLabel === 'Pajak / STNK' || entry.kind === 'taxBudget'
                      ? Calendar
                      : entry.kind === 'loan'
                        ? Car
                        : entry.kind === 'key'
                          ? KeyRound
                          : entry.kind === 'inspection' || entry.kind === 'fieldAudit'
                            ? ClipboardCheck
                            : Wrench;

                  return (
                    <article
                      key={entry.id}
                      className={`border rounded-md p-4 bg-white print-break-inside-avoid ${
                        entry.kind === 'taxBudget'
                          ? 'border-blue-200 bg-blue-50/20'
                          : entry.documentStatus === 'PP Rencana'
                            ? 'border-amber-200'
                            : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-8 h-8 rounded border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 mt-0.5">
                            <Icon className="w-4 h-4 text-slate-600" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                              <span className="font-mono tabular-nums font-medium text-slate-700">
                                {entry.displayDate}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-slate-700">
                                {entry.categoryLabel}
                              </span>
                              {entry.km !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {formatNumberId(entry.km)} km
                                  </span>
                                </>
                              )}
                              {entry.qty !== undefined && entry.qty > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">Qty: {entry.qty}</span>
                                </>
                              )}
                            </div>
                            <h4 className="text-sm font-semibold text-slate-900 mt-0.5">
                              {entry.title}
                            </h4>
                            <p className="text-xs text-slate-500">
                              {entry.subtitle}
                              {entry.partBrandType ? ` · Merk/Tipe: ${entry.partBrandType}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 pl-11 sm:pl-0">
                          {entry.cost !== undefined && (
                            <p className="text-sm font-mono tabular-nums font-bold text-slate-900">
                              {formatRupiah(entry.cost)}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {entry.documentStatus && (
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${
                                  entry.documentStatus === 'Selesai (PP & History)'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : entry.documentStatus === 'PP Rencana'
                                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                                      : 'bg-blue-50 text-blue-800 border-blue-200'
                                }`}
                              >
                                {entry.documentStatus}
                              </span>
                            )}
                            {!entry.documentStatus &&
                              entry.statusLabel &&
                              (entry.statusLabel === 'Baru' ||
                              entry.statusLabel === 'Proses' ||
                              entry.statusLabel === 'Menunggu Verifikasi' ||
                              entry.statusLabel === 'Selesai / Disetujui' ? (
                                <StatusBadge status={entry.statusLabel} />
                              ) : (
                                <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                                  {entry.statusLabel}
                                </span>
                              ))}
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 pl-11 space-y-2">
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                          {entry.notes}
                        </p>
                        {entry.serviceItems && entry.serviceItems.length > 0 && (
                          <ServiceItemsBreakdown
                            items={entry.serviceItems}
                            additionalCost={entry.additionalCost}
                            useManualTotal={entry.useManualTotal}
                            totalCost={entry.cost}
                            printAlwaysVisible
                          />
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {entry.actor && (
                            <span className="text-slate-500">
                              {entry.kind === 'loan'
                                ? 'Diserahkan:'
                                : entry.kind === 'key' || entry.kind === 'fieldAudit'
                                  ? 'Diperiksa:'
                                  : 'Petugas:'}{' '}
                              {entry.actor}
                            </span>
                          )}
                          {entry.secondaryActor && (
                            <span className="text-slate-500">
                              Diterima kembali: {entry.secondaryActor}
                            </span>
                          )}
                          {entry.approvedBy && (
                            <span className="text-emerald-800 font-medium">
                              Disetujui: {entry.approvedBy}
                            </span>
                          )}
                          {entry.photoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewGallery({
                                  items: [
                                    {
                                      url: entry.photoUrl!,
                                      title: entry.photoTitle ?? 'Foto Lampiran',
                                    },
                                  ],
                                  index: 0,
                                })
                              }
                              className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium cursor-pointer print-hidden"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              {mode === 'service' ? 'Lihat Foto Nota' : 'Lihat Foto'}
                            </button>
                          )}
                          {entry.secondaryPhotoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewGallery({
                                  items: [
                                    {
                                      url: entry.secondaryPhotoUrl!,
                                      title: entry.secondaryPhotoTitle ?? 'Foto Kembali',
                                    },
                                  ],
                                  index: 0,
                                })
                              }
                              className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium cursor-pointer print-hidden"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              Foto Pengembalian
                            </button>
                          )}
                          {isDev && mode === 'service' && entry.kind === 'service' && entry.rawFleetLog && (
                            <div className="inline-flex items-center gap-1.5 ml-auto print-hidden">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isDeveloper(role)) return;
                                  setEditingServiceLog(entry.rawFleetLog!);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-[11px] font-medium cursor-pointer"
                                title={`Edit transaksi servis ${entry.rawFleetLog.id}`}
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isDeveloper(role)) return;
                                  setDeleteTargetLog(entry.rawFleetLog!);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-medium cursor-pointer"
                                title={`Hapus transaksi servis ${entry.rawFleetLog.id}`}
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {entry.photos && entry.photos.length > 0 && (
                        <div className="mt-3 pl-0 sm:pl-11">
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-w-lg">
                            {entry.photos.map((p, idx) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  setPreviewGallery({
                                    items: entry.photos!.map((ph) => ({
                                      url: ph.url,
                                      title: ph.title,
                                      caption: ph.caption,
                                    })),
                                    index: idx,
                                  })
                                }
                                className="group border border-slate-200 rounded overflow-hidden bg-slate-50 text-left cursor-pointer hover:border-blue-600 transition-colors"
                              >
                                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                                  <img
                                    src={p.url}
                                    alt={p.caption || p.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <p className="px-1.5 py-1 text-[10px] font-medium text-slate-700 truncate">
                                  {p.caption || `Foto ${idx + 1}`}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <div className="hidden print:block pt-6 mt-6 border-t border-slate-300 text-xs text-slate-500">
            Dokumen:{' '}
            {mode === 'general'
              ? 'Control Card Umum'
              : 'Control Card History Servis, PP & Pajak'}{' '}
            — {vehicle.unitCode} / {vehicle.plateNumber} · Dicetak dari{' '}
            {resolveAppName(db.settings)} ({resolveOrgName(db.settings)}) pada{' '}
            {new Date().toLocaleString('id-ID')}.
          </div>
        </div>
      </div>

      {previewGallery && previewGallery.items[previewGallery.index] && (() => {
        const activePhoto = previewGallery.items[previewGallery.index];
        const total = previewGallery.items.length;
        const canNavigate = total > 1;
        return (
          <div
            className="fixed inset-0 z-[60] bg-slate-900/80 flex items-center justify-center p-4 print-hidden"
            onClick={() => setPreviewGallery(null)}
          >
            <div
              className="max-w-3xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {activePhoto.title}
                  </p>
                  {(activePhoto.caption || canNavigate) && (
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {canNavigate ? `Foto ${previewGallery.index + 1} dari ${total}` : ''}
                      {canNavigate && activePhoto.caption ? ' · ' : ''}
                      {activePhoto.caption || ''}
                    </p>
                  )}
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
              <div className="relative bg-slate-100 flex items-center justify-center max-h-[75vh] min-h-[220px] overflow-auto">
                {canNavigate && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
                          : null,
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm cursor-pointer"
                    aria-label="Foto sebelumnya"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                <img
                  src={activePhoto.url}
                  alt={activePhoto.caption || activePhoto.title}
                  className="max-h-[75vh] w-auto object-contain"
                />
                {canNavigate && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? { ...prev, index: (prev.index + 1) % prev.items.length }
                          : null,
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm cursor-pointer"
                    aria-label="Foto berikutnya"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {isDev && (
        <ServiceLogEditModal
          log={editingServiceLog}
          onClose={() => setEditingServiceLog(null)}
        />
      )}

      {isDev && (
        <ConfirmDialog
          open={Boolean(deleteTargetLog)}
          title="Hapus Transaksi Servis?"
          description="Transaksi ini akan dihapus permanen dari riwayat servis, cache lokal, dan database public.fleet_logs. Rekap biaya Control Card unit akan langsung diperbarui."
          confirmLabel="Ya, Hapus Permanen"
          cancelLabel="Batal"
          tone="danger"
          zIndexClass="z-[60]"
          onCancel={() => setDeleteTargetLog(null)}
          onConfirm={() => {
            if (deleteTargetLog && isDeveloper(role)) {
              deleteFleetLog(deleteTargetLog.id);
            }
            setDeleteTargetLog(null);
          }}
        >
          {deleteTargetLog && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Tanggal</span>
                <span className="font-mono font-medium text-slate-900">
                  {formatDateId(deleteTargetLog.date)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Unit</span>
                <span className="font-mono font-semibold text-slate-900 text-right">
                  {vehicle.unitCode} · {vehicle.plateNumber}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Uraian</span>
                <span className="text-slate-800 text-right truncate max-w-[220px]">
                  {deleteTargetLog.workDescription || deleteTargetLog.workshop}
                </span>
              </div>
              <div className="flex justify-between gap-3 pt-1.5 border-t border-slate-200">
                <span className="font-medium text-slate-700">Total Biaya</span>
                <span className="font-mono tabular-nums font-bold text-red-700">
                  {formatRupiah(deleteTargetLog.cost)}
                </span>
              </div>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
