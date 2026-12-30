import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Check,
  Download,
  FileText,
  Info,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type {
  PlacementGroup,
  PlacementLocation,
  PlacementMutationStatus,
  PlacementStatus,
  Vehicle,
} from '../../types/hrga';
import { hrgaService } from '../../services/hrgaService';
import { formatDateId, formatDateTimeId, getTodayIsoDate } from '../../utils/format';
import { isAdminOrDev } from '../../utils/permissions';
import {
  classifyPlacementGroup,
  doesVehicleNeedLocationVerification,
  getVehiclePlacementStatus,
  getVehicleWheelClass,
  isPoolOrKaroseriLocation,
  MUTATION_REASON_PRESETS,
  normalizeLocationToken,
  PLACEMENT_GROUPS,
  PLACEMENT_STATUS_OPTIONS,
  resolveCanonicalLocation,
  UNASSIGNED_LOCATION_LABEL,
} from '../../utils/placement';
import { loadPersistedUiState, savePersistedUiState } from '../../utils/sessionState';
import { getLoanDisplayInfo } from '../../utils/loanDisplay';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ActiveLoanBadge } from '../ui/UnitBadges';

interface PlacementPanelProps {
  onOpenControlCard: (vehicleId: string, mode: 'general' | 'service') => void;
  onEditVehicle?: (vehicle: Vehicle) => void;
}

const MANAGED_GROUPS: Array<Exclude<PlacementGroup, 'Belum Ditempatkan'>> = [
  'Dapur / Cabang',
  'Pool / Karoseri',
  'Kantor / Cadangan',
];

function PlacementStatusBadge({ status }: { status: PlacementStatus }) {
  const styles: Record<PlacementStatus, string> = {
    Aktif: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Mutasi: 'bg-blue-50 text-blue-800 border-blue-200',
    Cadangan: 'bg-slate-100 text-slate-700 border-slate-200',
    Karoseri: 'bg-amber-50 text-amber-900 border-amber-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
}

function MutationStatusBadge({ status }: { status: PlacementMutationStatus }) {
  const styles: Record<PlacementMutationStatus, string> = {
    'Menunggu Verifikasi': 'bg-amber-50 text-amber-900 border-amber-200',
    Disetujui: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Ditolak: 'bg-red-50 text-red-800 border-red-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function PlacementPanel({ onOpenControlCard, onEditVehicle }: PlacementPanelProps) {
  const {
    db,
    role,
    currentUser,
    addPlacementLocation,
    updatePlacementLocation,
    deletePlacementLocation,
    submitPlacementMutation,
    approvePlacementMutation,
    rejectPlacementMutation,
    verifyVehicleLocation,
  } = useHrga();
  const canManage = isAdminOrDev(role);

  const persisted = useMemo(() => loadPersistedUiState(), []);
  const [subTab, setSubTab] = useState<'list' | 'history'>(persisted.placementSubTab);
  const [groupFilter, setGroupFilter] = useState<string>(persisted.placementGroupFilter);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [hideZeroLocations, setHideZeroLocations] = useState<boolean>(true);
  const [onlyUnverified, setOnlyUnverified] = useState<boolean>(persisted.placementOnlyUnverified);
  const [searchQuery, setSearchQuery] = useState<string>(persisted.placementSearch);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  // Sync filters across refresh
  useEffect(() => {
    savePersistedUiState({
      placementSubTab: subTab,
      placementGroupFilter: groupFilter,
      placementOnlyUnverified: onlyUnverified,
      placementSearch: searchQuery,
    });
  }, [subTab, groupFilter, onlyUnverified, searchQuery]);

  // Close mobile overflow action menu on outside click or Escape
  useEffect(() => {
    if (!actionsMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [actionsMenuOpen]);

  // Modal states
  const [mutationModalOpen, setMutationModalOpen] = useState(false);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [unitSearch, setUnitSearch] = useState('');
  const [toLocationMode, setToLocationMode] = useState<'existing' | 'new'>('existing');
  const [toLocation, setToLocation] = useState('');
  const [newLocGroup, setNewLocGroup] =
    useState<Exclude<PlacementGroup, 'Belum Ditempatkan'>>('Dapur / Cabang');
  const [effectiveDate, setEffectiveDate] = useState(getTodayIsoDate());
  const [targetStatus, setTargetStatus] = useState<PlacementStatus>('Aktif');
  const [reason, setReason] = useState('');
  const [picName, setPicName] = useState(currentUser?.fullName ?? '');
  const [notes, setNotes] = useState('');

  // Quick Verify Location Modal
  const [verifyTarget, setVerifyTarget] = useState<Vehicle | null>(null);
  const [verifyLocation, setVerifyLocation] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<PlacementStatus>('Aktif');

  // Rejection Modal
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Manage Master Locations Modal
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<PlacementLocation | null>(null);
  const [locName, setLocName] = useState('');
  const [locGroup, setLocGroup] =
    useState<Exclude<PlacementGroup, 'Belum Ditempatkan'>>('Dapur / Cabang');
  const [locAliases, setLocAliases] = useState('');
  const [locAddress, setLocAddress] = useState('');
  const [deleteLocId, setDeleteLocId] = useState<string | null>(null);

  // History filter
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<
    'Semua' | PlacementMutationStatus
  >('Semua');

  const placementLocations = useMemo(
    () => db.placementLocations ?? [],
    [db.placementLocations]
  );
  const activePlacementLocations = useMemo(
    () => placementLocations.filter((l) => l.isActive),
    [placementLocations]
  );
  const mutations = useMemo(() => db.placementMutations ?? [], [db.placementMutations]);
  const pendingMutationsCount = useMemo(
    () => mutations.filter((m) => m.status === 'Menunggu Verifikasi').length,
    [mutations]
  );

  const baseVehicles = useMemo(
    () =>
      db.vehicles.filter((v) =>
        includeInactive ? true : v.availabilityStatus !== 'Nonaktif'
      ),
    [db.vehicles, includeInactive]
  );

  // Precompute metadata per vehicle
  const enrichedVehicles = useMemo(
    () =>
      baseVehicles.map((v) => {
        const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
        const displayLoc = loanInfo.permanentLocation;
        const group = classifyPlacementGroup(displayLoc, placementLocations);
        const status = getVehiclePlacementStatus(v);
        const needsVerify = doesVehicleNeedLocationVerification(
          { ...v, assignedUnit: displayLoc },
          placementLocations
        );
        const wheelClass = getVehicleWheelClass(v.type);
        return { vehicle: v, group, status, needsVerify, wheelClass, displayLoc, loanInfo };
      }),
    [baseVehicles, placementLocations, db.vehicleLoans]
  );

  // Group summary counts
  const groupCounts = useMemo(() => {
    const counts: Record<PlacementGroup, number> = {
      'Dapur / Cabang': 0,
      'Pool / Karoseri': 0,
      'Kantor / Cadangan': 0,
      'Belum Ditempatkan': 0,
    };
    for (const item of enrichedVehicles) {
      counts[item.group] = (counts[item.group] ?? 0) + 1;
    }
    return counts;
  }, [enrichedVehicles]);

  const unverifiedCount = useMemo(
    () => enrichedVehicles.filter((i) => i.needsVerify).length,
    [enrichedVehicles]
  );

  // Per-location counts
  const locationRecap = useMemo(() => {
    const map = new Map<
      string,
      { label: string; group: PlacementGroup; count: number; needsVerify: boolean }
    >();
    // Seed with active master locations so 0-unit locations remain visible if desired
    for (const loc of activePlacementLocations) {
      const key = normalizeLocationToken(loc.name);
      map.set(key, { label: loc.name, group: loc.group, count: 0, needsVerify: false });
    }
    for (const item of enrichedVehicles) {
      const key =
        item.group === 'Belum Ditempatkan' && !item.vehicle.assignedUnit?.trim()
          ? normalizeLocationToken(UNASSIGNED_LOCATION_LABEL)
          : normalizeLocationToken(item.displayLoc);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (item.needsVerify) existing.needsVerify = true;
      } else {
        map.set(key, {
          label: item.displayLoc,
          group: item.group,
          count: 1,
          needsVerify: item.needsVerify,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  }, [activePlacementLocations, enrichedVehicles]);

  const zeroUnitLocationCount = useMemo(
    () => locationRecap.filter((loc) => loc.count === 0).length,
    [locationRecap]
  );

  const visibleLocationRecap = useMemo(() => {
    const selectedNorm = selectedLocation ? normalizeLocationToken(selectedLocation) : '';
    return locationRecap.filter((loc) => {
      if (!hideZeroLocations) return true;
      if (loc.count > 0) return true;
      return Boolean(selectedNorm && normalizeLocationToken(loc.label) === selectedNorm);
    });
  }, [locationRecap, hideZeroLocations, selectedLocation]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const selectedNorm = selectedLocation ? normalizeLocationToken(selectedLocation) : '';
    return enrichedVehicles
      .filter((item) => {
        if (groupFilter !== 'all' && item.group !== groupFilter) return false;
        if (selectedNorm && normalizeLocationToken(item.displayLoc) !== selectedNorm) return false;
        if (onlyUnverified && !item.needsVerify) return false;
        if (q) {
          const v = item.vehicle;
          const hay = `${v.unitCode} ${v.plateNumber} ${v.oldPlateNumber ?? ''} ${v.brandModel} ${v.type} ${v.bodyType ?? ''} ${v.assetHolder ?? ''} ${item.displayLoc} ${item.loanInfo.isLoaned ? item.loanInfo.loanBadgeLabel : ''} ${v.plannedLocation ?? ''} ${v.placementRemarks ?? ''} ${v.rawImportedLocation ?? ''} ${item.status}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.needsVerify !== b.needsVerify) return a.needsVerify ? -1 : 1;
        return a.vehicle.unitCode.localeCompare(b.vehicle.unitCode);
      });
  }, [enrichedVehicles, groupFilter, selectedLocation, onlyUnverified, searchQuery]);

  const hasActiveFilters =
    groupFilter !== 'all' ||
    selectedLocation !== null ||
    onlyUnverified ||
    includeInactive ||
    Boolean(searchQuery.trim());

  function resetFilters() {
    setGroupFilter('all');
    setSelectedLocation(null);
    setOnlyUnverified(false);
    setIncludeInactive(false);
    setSearchQuery('');
  }

  // Unit search results inside Mutation Modal
  const candidateUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return db.vehicles
      .filter((v) => v.availabilityStatus !== 'Nonaktif')
      .filter((v) => {
        if (!q) return true;
        return `${v.unitCode} ${v.plateNumber} ${v.brandModel} ${v.assignedUnit} ${v.assetHolder ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 20);
  }, [db.vehicles, unitSearch]);

  function openMutationModal(preselectIds: string[] = []) {
    setSelectedUnitIds(preselectIds);
    setUnitSearch('');
    setToLocationMode('existing');
    setToLocation(activePlacementLocations[0]?.name ?? '');
    setNewLocGroup('Dapur / Cabang');
    setEffectiveDate(getTodayIsoDate());
    setTargetStatus('Aktif');
    setReason('');
    setPicName(currentUser?.fullName ?? '');
    setNotes('');
    setMutationModalOpen(true);
  }

  function toggleUnitSelection(id: string) {
    setSelectedUnitIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleSubmitMutation(e: React.FormEvent) {
    e.preventDefault();
    const ok = submitPlacementMutation({
      vehicleIds: selectedUnitIds,
      toLocation,
      createLocationGroup: toLocationMode === 'new' && canManage ? newLocGroup : undefined,
      effectiveDate,
      reason,
      targetStatus,
      picName,
      notes,
    });
    if (ok) {
      setMutationModalOpen(false);
      if (!canManage) {
        setSubTab('history');
      }
    }
  }

  function openVerifyModal(v: Vehicle) {
    const suggested =
      resolveCanonicalLocation(v.rawImportedLocation || v.assignedUnit, placementLocations)
        .canonical ||
      activePlacementLocations[0]?.name ||
      '';
    setVerifyTarget(v);
    setVerifyLocation(suggested);
    setVerifyStatus(getVehiclePlacementStatus(v));
  }

  function handleConfirmVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!verifyTarget) return;
    const ok = verifyVehicleLocation(verifyTarget.id, verifyLocation, verifyStatus);
    if (ok) setVerifyTarget(null);
  }

  function openLocationModal(loc?: PlacementLocation) {
    if (loc) {
      setEditingLoc(loc);
      setLocName(loc.name);
      setLocGroup(loc.group);
      setLocAliases(loc.aliases.join(', '));
      setLocAddress(loc.address ?? '');
    } else {
      setEditingLoc(null);
      setLocName('');
      setLocGroup('Dapur / Cabang');
      setLocAliases('');
      setLocAddress('');
    }
    setLocModalOpen(true);
  }

  function handleSaveLocation(e: React.FormEvent) {
    e.preventDefault();
    const parsedAliases = locAliases
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    if (editingLoc) {
      const ok = updatePlacementLocation({
        ...editingLoc,
        name: locName,
        group: locGroup,
        aliases: parsedAliases,
        address: locAddress,
      });
      if (ok) {
        setEditingLoc(null);
        setLocName('');
        setLocAliases('');
        setLocAddress('');
      }
    } else {
      const created = addPlacementLocation({
        name: locName,
        group: locGroup,
        aliases: parsedAliases,
        address: locAddress,
        isActive: true,
      });
      if (created) {
        setLocName('');
        setLocAliases('');
        setLocAddress('');
      }
    }
  }

  function handleExportPdf() {
    document.body.classList.add('printing-placement-report');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-placement-report');
      }, 300);
    }, 60);
  }

  const filteredMutations = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return mutations
      .filter((m) => {
        if (historyStatusFilter !== 'Semua' && m.status !== historyStatusFilter) return false;
        if (q) {
          const hay = `${m.mutationCode} ${m.unitCode} ${m.plateNumber} ${m.fromLocation} ${m.toLocation} ${m.reason} ${m.picName} ${m.requestedBy} ${m.approvedBy ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'Menunggu Verifikasi' && b.status !== 'Menunggu Verifikasi') return -1;
        if (b.status === 'Menunggu Verifikasi' && a.status !== 'Menunggu Verifikasi') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [mutations, historySearch, historyStatusFilter]);

  return (
    <div className="space-y-5">
      {/* Print-only Header */}
      <div className="placement-print-only hidden border-b-2 border-slate-900 pb-3 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {db.settings.organizationName}
            </p>
            <h1 className="text-lg font-bold text-slate-900 mt-0.5">
              Laporan Rekap Penempatan Unit Armada
            </h1>
          </div>
          <div className="text-right text-xs text-slate-600">
            <p>Tanggal Cetak: {formatDateId(getTodayIsoDate())}</p>
            <p>Total Ditampilkan: {filteredItems.length} unit</p>
          </div>
        </div>
        {hasActiveFilters && (
          <p className="text-[11px] text-slate-600 mt-1">
            Filter aktif: Grup={groupFilter === 'all' ? 'Semua' : groupFilter}
            {selectedLocation ? ` · Lokasi=${selectedLocation}` : ''}
            {searchQuery.trim() ? ` · Pencarian="${searchQuery.trim()}"` : ''}
            {onlyUnverified ? ' · Hanya Perlu Verifikasi' : ''}
            {includeInactive ? ' · Termasuk Nonaktif/Arsip' : ''}
          </p>
        )}
      </div>

      {/* Sub-navigation & Main Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-3 print-hidden">
        {/* Sub-tabs: single-line compact strip on mobile (< md), original inline control on md+ */}
        <div className="flex w-full overflow-x-auto p-1 bg-slate-200/70 rounded-md md:inline-flex md:w-fit md:overflow-visible">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`flex-1 min-w-fit justify-center px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap inline-flex items-center md:flex-none md:px-3 ${
              subTab === 'list'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Penempatan ({baseVehicles.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`flex-1 min-w-fit justify-center px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap inline-flex items-center gap-1.5 md:flex-none md:px-3 ${
              subTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Riwayat Mutasi ({mutations.length})
            {pendingMutationsCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded bg-amber-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                {pendingMutationsCount}
              </span>
            )}
          </button>
        </div>

        {/* Actions: 1 compact row + overflow menu on mobile (< md), unchanged inline buttons on md+ */}
        <div className="flex items-center gap-2 md:flex-wrap">
          <button
            type="button"
            onClick={() => openMutationModal([])}
            className="h-9 px-3 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap flex-1 md:flex-none"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
            {canManage ? 'Mutasi Penempatan' : 'Ajukan Mutasi'}
          </button>

          {canManage && (
            <>
              {/* Mobile-only overflow dropdown */}
              <div ref={actionsMenuRef} className="relative md:hidden shrink-0">
                <button
                  type="button"
                  onClick={() => setActionsMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={actionsMenuOpen}
                  className="h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <MoreHorizontal className="w-4 h-4 shrink-0" />
                  Lainnya
                </button>

                {actionsMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-44 rounded-md border border-slate-200 bg-white shadow-lg py-1 z-30"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        openLocationModal();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Settings2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      Kelola Lokasi
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        hrgaService.exportPlacementCsv(
                          db,
                          filteredItems.map((i) => i.vehicle)
                        );
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        handleExportPdf();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      Cetak / PDF
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop buttons (unchanged on md+) */}
              <button
                type="button"
                onClick={() => openLocationModal()}
                className="hidden md:inline-flex h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 items-center gap-1.5 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Kelola Lokasi
              </button>
              <button
                type="button"
                onClick={() =>
                  hrgaService.exportPlacementCsv(
                    db,
                    filteredItems.map((i) => i.vehicle)
                  )
                }
                className="hidden md:inline-flex h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="hidden md:inline-flex h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak / PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role notice for Field Staff */}
      {!canManage && (
        <div className="px-4 py-2.5 rounded-md border border-blue-200 bg-blue-50/70 text-xs text-blue-900 print-hidden">
          Mode Staf Lapangan: Anda dapat melihat penempatan unit dan mengajukan permintaan mutasi/koreksi lokasi. Setiap pengajuan akan masuk antrean <strong>Menunggu Verifikasi</strong> Admin HRGA.
        </div>
      )}

      {subTab === 'list' && (
        <>
          {/* Clickable Group Summary Cards (compact horizontal strip on mobile, unchanged 5-col grid on md+) */}
          <div className="flex overflow-x-auto gap-1.5 pb-1 snap-x snap-mandatory scroll-px-1 md:grid md:grid-cols-5 md:gap-3 md:pb-0 md:overflow-visible print-hidden">
            <button
              type="button"
              onClick={() => {
                setGroupFilter('all');
                setSelectedLocation(null);
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer whitespace-nowrap snap-start md:block md:shrink md:text-left md:p-3.5 md:whitespace-normal ${
                groupFilter === 'all' && !selectedLocation
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
              }`}
            >
              <p
                className={`text-[11px] font-medium ${
                  groupFilter === 'all' && !selectedLocation ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Semua Unit
              </p>
              <p className="text-xs font-bold font-mono tabular-nums md:text-2xl md:mt-1">
                {baseVehicles.length}
              </p>
            </button>

            {PLACEMENT_GROUPS.map((grp) => {
              const active = groupFilter === grp;
              const isEmptyGroup = grp === 'Belum Ditempatkan';
              const count = groupCounts[grp];
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setGroupFilter(active ? 'all' : grp)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer whitespace-nowrap snap-start md:block md:shrink md:text-left md:p-3.5 md:whitespace-normal ${
                    active
                      ? isEmptyGroup
                        ? 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-blue-800 border-blue-800 text-white'
                      : isEmptyGroup && count > 0
                        ? 'bg-amber-50/70 border-amber-300 text-amber-950 hover:bg-amber-50'
                        : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <p
                    className={`text-[11px] font-medium md:truncate ${
                      active
                        ? 'text-white/85'
                        : isEmptyGroup && count > 0
                          ? 'text-amber-800'
                          : count === 0
                            ? 'text-slate-400 md:text-slate-500'
                            : 'text-slate-500'
                    }`}
                  >
                    {isEmptyGroup ? 'Belum Ditempatkan / Kosong' : grp}
                  </p>
                  <p
                    className={`text-xs font-bold font-mono tabular-nums md:text-2xl md:mt-1 ${
                      !active && count === 0 ? 'text-slate-400 md:text-slate-900' : ''
                    }`}
                  >
                    {count}
                  </p>
                </button>
              );
            })}
            <div className="shrink-0 w-1 md:hidden" aria-hidden="true" />
          </div>

          {/* Rekap per Lokasi — Compact Flat Grid */}
          <div className="bg-white border border-slate-200 rounded-md overflow-hidden print-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700 inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  Rekap Jumlah Unit per Lokasi
                </h3>
                <span className="text-[11px] text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] text-slate-500">
                  {locationRecap.length} lokasi aktif
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {selectedLocation && (
                  <button
                    type="button"
                    onClick={() => setSelectedLocation(null)}
                    className="text-[11px] font-medium text-blue-800 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset filter lokasi
                  </button>
                )}
                {zeroUnitLocationCount > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hideZeroLocations}
                      onChange={(e) => setHideZeroLocations(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 accent-slate-800"
                    />
                    <span>Sembunyikan lokasi 0 unit</span>
                  </label>
                )}
              </div>
            </div>

            {visibleLocationRecap.length === 0 ? (
              <div className="px-3.5 py-4 text-xs text-slate-500">
                Belum ada lokasi yang berisi unit.
              </div>
            ) : (
              <div className="p-2.5 max-h-56 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1.5">
                  {visibleLocationRecap.map((loc) => {
                    const isSelected = Boolean(
                      selectedLocation &&
                        normalizeLocationToken(selectedLocation) ===
                          normalizeLocationToken(loc.label)
                    );
                    const isZero = loc.count === 0;
                    return (
                      <button
                        key={loc.label}
                        type="button"
                        onClick={() => setSelectedLocation(isSelected ? null : loc.label)}
                        aria-pressed={isSelected}
                        title={
                          loc.needsVerify
                            ? `${loc.label} — ${loc.count} unit (ada unit perlu verifikasi)`
                            : `${loc.label} — ${loc.count} unit`
                        }
                        className={`w-full px-2.5 py-1.5 rounded border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-slate-900 bg-slate-900/[0.04] text-slate-900 ring-1 ring-inset ring-slate-900'
                            : isZero
                              ? 'border-slate-200/80 bg-slate-50/50 text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {loc.needsVerify && !isZero && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                              aria-label="Ada unit perlu verifikasi"
                            />
                          )}
                          <span
                            className={`text-xs truncate ${
                              isSelected
                                ? 'font-semibold text-slate-900'
                                : isZero
                                  ? 'font-normal'
                                  : 'font-medium'
                            }`}
                          >
                            {loc.label}
                          </span>
                        </span>
                        <span
                          className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded shrink-0 ${
                            isSelected
                              ? 'bg-slate-900 text-white font-semibold'
                              : isZero
                                ? 'bg-slate-100 text-slate-400 font-normal'
                                : 'bg-slate-100 text-slate-700 font-semibold'
                          }`}
                        >
                          {loc.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="pb-40 sm:pb-32 lg:pb-0 space-y-3">
            {selectedLocation && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-700 print-hidden">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">
                    Filter lokasi aktif:{' '}
                    <strong className="text-slate-900">{selectedLocation}</strong>
                    <span className="text-slate-500"> ({filteredItems.length} unit)</span>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedLocation(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Reset filter lokasi
                </button>
              </div>
            )}

          {/* Desktop Table */}
          <div className="hidden md:block placement-print-table bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 whitespace-nowrap">ID Unit</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Nopol Aktif</th>
                    <th className="py-2.5 px-3">Jenis / Merk</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Tipe Bodi</th>
                    <th className="py-2.5 px-3">Pemegang Asset</th>
                    <th className="py-2.5 px-3">Lokasi Penempatan Saat Ini</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Tgl Mulai</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap print-hidden">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-500">
                        Tidak ada unit yang sesuai dengan filter penempatan saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const v = item.vehicle;
                      return (
                        <tr
                          key={v.id}
                          className={`${
                            item.needsVerify ? 'bg-amber-50/35' : 'hover:bg-slate-50'
                          } ${v.availabilityStatus === 'Nonaktif' ? 'opacity-65' : ''}`}
                        >
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenControlCard(v.id, 'general')}
                              className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 hover:bg-blue-800 text-white font-mono text-[10px] font-semibold cursor-pointer"
                              title="Buka Control Card Umum"
                            >
                              {v.unitCode}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-mono font-semibold text-slate-900">
                            {v.plateNumber}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-medium text-slate-900">{v.brandModel}</p>
                            <p className="text-[11px] text-slate-500">
                              {v.type} · {item.wheelClass}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                            {v.bodyType || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {v.assetHolder || '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-col gap-0.5">
                              <span
                                className={`font-medium ${
                                  item.needsVerify ? 'text-amber-950' : 'text-slate-900'
                                }`}
                              >
                                {item.displayLoc}
                              </span>
                              <span className="text-[10px] text-slate-500">{item.group}</span>
                              {item.loanInfo.isLoaned && (
                                <div className="mt-0.5">
                                  <ActiveLoanBadge
                                    label={item.loanInfo.loanBadgeLabel}
                                    dateLabel={item.loanInfo.loanDateLabel}
                                    compact
                                  />
                                </div>
                              )}
                              {(v.plannedLocation || v.placementRemarks) && (
                                <span
                                  className={`mt-0.5 inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                                    isPoolOrKaroseriLocation(item.displayLoc)
                                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                                      : 'bg-slate-50 text-slate-700 border-slate-200'
                                  }`}
                                  title={
                                    v.placementRemarks
                                      ? `Remarks: ${v.placementRemarks}`
                                      : `Alokasi / Rencana: ${v.plannedLocation || '-'}`
                                  }
                                >
                                  {v.plannedLocation
                                    ? `Rencana/Milik: ${v.plannedLocation}`
                                    : 'Cadangan Bebas'}
                                  {v.placementRemarks && <Info className="w-3 h-3 shrink-0" />}
                                </span>
                              )}
                              {item.needsVerify && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  Perlu Verifikasi
                                  {v.rawImportedLocation
                                    ? ` (Excel: "${v.rawImportedLocation}")`
                                    : ''}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-700">
                            {v.placementStartDate ? formatDateId(v.placementStartDate) : '-'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <PlacementStatusBadge status={item.status} />
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap print-hidden">
                            <div className="inline-flex items-center gap-1.5">
                              {canManage && onEditVehicle && (
                                <button
                                  type="button"
                                  onClick={() => onEditVehicle(v)}
                                  title="Edit Alokasi / Data Unit"
                                  aria-label={`Edit ${v.unitCode}`}
                                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                              )}
                              {canManage && item.needsVerify && (
                                <button
                                  type="button"
                                  onClick={() => openVerifyModal(v)}
                                  className="px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[11px] font-medium text-amber-900 cursor-pointer"
                                >
                                  Verifikasi
                                </button>
                              )}
                              {v.availabilityStatus !== 'Nonaktif' && (
                                <button
                                  type="button"
                                  onClick={() => openMutationModal([v.id])}
                                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer"
                                >
                                  Mutasi
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5 print-hidden">
            {filteredItems.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-500">
                Tidak ada unit yang sesuai dengan filter penempatan saat ini.
              </div>
            ) : (
              filteredItems.map((item) => {
                const v = item.vehicle;
                return (
                  <div
                    key={v.id}
                    className={`bg-white border rounded-md p-3.5 space-y-2.5 ${
                      item.needsVerify ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold">
                            {v.unitCode}
                          </span>
                          <span className="font-mono text-sm font-bold text-slate-900">
                            {v.plateNumber}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 mt-0.5">
                          {v.brandModel}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {v.type} ({item.wheelClass})
                          {v.bodyType ? ` · ${v.bodyType}` : ''}
                        </p>
                      </div>
                      <PlacementStatusBadge status={item.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-100">
                      <div>
                        <p className="text-slate-500">Lokasi Saat Ini</p>
                        <p className="font-medium text-slate-900">{item.displayLoc}</p>
                        <p className="text-[10px] text-slate-500">{item.group}</p>
                        {item.loanInfo.isLoaned && (
                          <div className="mt-1">
                            <ActiveLoanBadge
                              label={item.loanInfo.loanBadgeLabel}
                              dateLabel={item.loanInfo.loanDateLabel}
                              compact
                            />
                          </div>
                        )}
                        {(v.plannedLocation || v.placementRemarks) && (
                          <div className="mt-1 space-y-0.5">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                                isPoolOrKaroseriLocation(item.displayLoc)
                                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {v.plannedLocation
                                ? `Rencana/Milik: ${v.plannedLocation}`
                                : 'Cadangan Bebas'}
                            </span>
                            {v.placementRemarks && (
                              <p className="text-[10px] text-slate-600 flex items-start gap-1">
                                <Info className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                                <span>{v.placementRemarks}</span>
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                      <div>
                        <p className="text-slate-500">Pemegang Asset</p>
                        <p className="font-medium text-slate-900">{v.assetHolder || '-'}</p>
                        <p className="text-[10px] font-mono tabular-nums text-slate-500">
                          Mulai: {v.placementStartDate ? formatDateId(v.placementStartDate) : '-'}
                        </p>
                      </div>
                    </div>

                    {item.needsVerify && (
                      <div className="text-[11px] text-amber-900 bg-amber-100/70 border border-amber-200 rounded px-2 py-1 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Perlu Verifikasi Lokasi
                          {v.rawImportedLocation ? ` (Excel: "${v.rawImportedLocation}")` : ''}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenControlCard(v.id, 'general')}
                        className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Control Card
                      </button>
                      {canManage && onEditVehicle && (
                        <button
                          type="button"
                          onClick={() => onEditVehicle(v)}
                          className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                      {canManage && item.needsVerify && (
                        <button
                          type="button"
                          onClick={() => openVerifyModal(v)}
                          className="px-2.5 py-1.5 rounded border border-amber-300 bg-amber-50 text-[11px] font-medium text-amber-900 cursor-pointer"
                        >
                          Verifikasi
                        </button>
                      )}
                      {v.availabilityStatus !== 'Nonaktif' && (
                        <button
                          type="button"
                          onClick={() => openMutationModal([v.id])}
                          className="px-2.5 py-1.5 rounded bg-blue-800 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Mutasi
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Mobile-friendly Bottom Search & Control Toolbar */}
          <div className="fixed bottom-14 left-0 right-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-6px_18px_rgba(15,23,42,0.08)] px-3 pt-2 pb-2.5 lg:static lg:bg-white lg:backdrop-blur-none lg:border lg:rounded-md lg:shadow-none lg:p-3.5 print-hidden">
            <div className="max-w-7xl mx-auto flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span>
                  Menampilkan <strong className="text-slate-900">{filteredItems.length}</strong> dari{' '}
                  {baseVehicles.length} unit
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeInactive}
                    onChange={(e) => setIncludeInactive(e.target.checked)}
                    className="rounded border-slate-300 accent-blue-800"
                  />
                  <span>Sertakan unit Nonaktif / Arsip</span>
                </label>
              </div>

              <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari ID, nopol, merk, pemegang..."
                    className="w-full h-10 lg:h-9 pl-9 pr-8 rounded-md border border-slate-300 bg-white text-sm lg:text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Hapus teks pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOnlyUnverified((prev) => !prev)}
                    className={`h-10 lg:h-9 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      onlyUnverified
                        ? 'bg-amber-100 border-amber-400 text-amber-950'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Perlu Verifikasi ({unverifiedCount})
                  </button>

                  <button
                    type="button"
                    onClick={resetFilters}
                    disabled={!hasActiveFilters}
                    className="h-10 lg:h-9 px-2.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
                    title="Reset pencarian, Perlu Verifikasi, dan Arsip"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    Reset
                  </button>
                </div>
              </div>
            </div>
          </div>
          </div>
        </>
      )}

      {/* SUB-TAB: RIWAYAT MUTASI PENEMPATAN */}
      {subTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari kode mutasi, ID unit, lokasi, PIC..."
                className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={historyStatusFilter}
                onChange={(e) =>
                  setHistoryStatusFilter(e.target.value as 'Semua' | PlacementMutationStatus)
                }
                className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
              >
                <option value="Semua">Semua Status</option>
                <option value="Menunggu Verifikasi">
                  Menunggu Verifikasi ({pendingMutationsCount})
                </option>
                <option value="Disetujui">Disetujui</option>
                <option value="Ditolak">Ditolak</option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
            {filteredMutations.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                Belum ada riwayat mutasi penempatan yang sesuai filter.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredMutations.map((m) => (
                  <div
                    key={m.id}
                    className={`p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-3 ${
                      m.status === 'Menunggu Verifikasi' ? 'bg-amber-50/40' : ''
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-500">
                          {m.mutationCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenControlCard(m.vehicleId, 'general')}
                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 hover:bg-blue-800 text-white font-mono text-[10px] font-semibold cursor-pointer"
                        >
                          {m.unitCode}
                        </button>
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {m.plateNumber}
                        </span>
                        <MutationStatusBadge status={m.status} />
                        <PlacementStatusBadge status={m.targetStatus} />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-900">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {m.fromLocation}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200">
                          {m.toLocation}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700">
                        <strong className="font-medium">Alasan:</strong> {m.reason} ·{' '}
                        <strong className="font-medium">PIC:</strong> {m.picName} ·{' '}
                        <strong className="font-medium">Tgl Efektif:</strong>{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateId(m.effectiveDate)}
                        </span>
                      </p>
                      {m.notes && (
                        <p className="text-[11px] text-slate-600">Catatan: {m.notes}</p>
                      )}
                      {m.rejectionReason && (
                        <p className="text-[11px] text-red-700 font-medium">
                          Alasan ditolak: {m.rejectionReason}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Diajukan oleh {m.requestedBy} ({formatDateTimeId(m.createdAt)})
                        {m.approvedBy
                          ? ` · ${m.status === 'Ditolak' ? 'Ditolak' : 'Disetujui'} oleh ${m.approvedBy}`
                          : ''}
                      </p>
                    </div>

                    {canManage && m.status === 'Menunggu Verifikasi' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => approvePlacementMutation(m.id)}
                          className="h-8 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Setujui
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTargetId(m.id);
                            setRejectReason('');
                          }}
                          className="h-8 px-3 rounded-md border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: MUTASI PENEMPATAN */}
      {mutationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitMutation}
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden my-auto"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {canManage ? 'Form Mutasi Penempatan Unit' : 'Form Pengajuan Mutasi Penempatan'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {canManage
                    ? 'Lokasi terkini di Master Armada & Pajak akan otomatis diperbarui setelah disimpan.'
                    : 'Pengajuan Anda akan menunggu verifikasi Admin HRGA sebelum lokasi unit diperbarui.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMutationModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Tutup modal mutasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Unit Multi-Picker */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pilih Unit Armada ({selectedUnitIds.length} dipilih) *
                </label>

                {selectedUnitIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {selectedUnitIds.map((id) => {
                      const v = db.vehicles.find((item) => item.id === id);
                      if (!v) return null;
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-blue-50 border border-blue-200 text-xs text-blue-900"
                        >
                          <span className="font-mono font-bold">{v.unitCode}</span>
                          <span>{v.plateNumber}</span>
                          <button
                            type="button"
                            onClick={() => toggleUnitSelection(id)}
                            className="text-blue-700 hover:text-red-700 cursor-pointer"
                            aria-label={`Hapus ${v.unitCode}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={unitSearch}
                    onChange={(e) => setUnitSearch(e.target.value)}
                    placeholder="Cari cepat ID Unit, nopol, merk, atau lokasi asal..."
                    className="w-full h-9 pl-8 pr-3 rounded-md border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
                  {candidateUnits.map((v) => {
                    const checked = selectedUnitIds.includes(v.id);
                    return (
                      <label
                        key={v.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer ${
                          checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleUnitSelection(v.id)}
                            className="rounded border-slate-300"
                          />
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            {v.unitCode}
                          </span>
                          <span className="font-mono text-slate-700 shrink-0">{v.plateNumber}</span>
                          <span className="text-slate-600 truncate">{v.brandModel}</span>
                        </div>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {v.assignedUnit || UNASSIGNED_LOCATION_LABEL}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Destination Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Lokasi Tujuan *
                    </label>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextMode = toLocationMode === 'existing' ? 'new' : 'existing';
                          setToLocationMode(nextMode);
                          setToLocation(
                            nextMode === 'existing' ? (activePlacementLocations[0]?.name ?? '') : ''
                          );
                        }}
                        className="text-[11px] font-medium text-blue-800 hover:underline cursor-pointer"
                      >
                        {toLocationMode === 'existing'
                          ? '+ Tambah Lokasi Baru'
                          : 'Pilih dari Master Lokasi'}
                      </button>
                    )}
                  </div>

                  {toLocationMode === 'existing' ? (
                    <SearchableSelect
                      size="sm"
                      value={toLocation}
                      onChange={setToLocation}
                      placeholder="-- Pilih Lokasi Tujuan --"
                      searchPlaceholder="Cari nama dapur / lokasi..."
                      clearable
                      clearLabel="Hapus lokasi tujuan"
                      options={activePlacementLocations.map((loc) => ({
                        value: loc.name,
                        label: loc.name,
                        subtitle: loc.group,
                        keywords: loc.aliases.join(' '),
                      }))}
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={toLocation}
                        onChange={(e) => setToLocation(e.target.value)}
                        placeholder="Nama lokasi baru (mis. Dapur Depok)"
                        className="sm:col-span-2 h-9 px-3 rounded-md border border-slate-300 text-xs text-slate-900"
                      />
                      <select
                        value={newLocGroup}
                        onChange={(e) =>
                          setNewLocGroup(
                            e.target.value as Exclude<PlacementGroup, 'Belum Ditempatkan'>
                          )
                        }
                        className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                      >
                        {MANAGED_GROUPS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tanggal Efektif *
                  </label>
                  <input
                    type="date"
                    required
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Status Penempatan Tujuan *
                  </label>
                  <select
                    value={targetStatus}
                    onChange={(e) => setTargetStatus(e.target.value as PlacementStatus)}
                    className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                  >
                    {PLACEMENT_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Alasan Mutasi *
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {MUTATION_REASON_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setReason(preset)}
                        className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                          reason === preset
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Contoh: Relokasi dapur cabang baru"
                    className="w-full h-9 px-3 rounded-md border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Penanggung Jawab / PIC *
                  </label>
                  <input
                    type="text"
                    required
                    value={picName}
                    onChange={(e) => setPicName(e.target.value)}
                    placeholder="Nama PIC serah terima"
                    className="w-full h-9 px-3 rounded-md border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Berita acara / keterangan tambahan"
                    className="w-full h-9 px-3 rounded-md border border-slate-300 text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMutationModalOpen(false)}
                className="h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium cursor-pointer"
              >
                {canManage ? 'Simpan Mutasi' : 'Kirim Pengajuan Mutasi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: QUICK VERIFY LOCATION (ADMIN) */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleConfirmVerify}
            className="w-full max-w-md bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Verifikasi Lokasi Penempatan</h3>
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded bg-slate-50 border border-slate-200">
                <p className="font-mono font-bold text-slate-900">
                  {verifyTarget.unitCode} · {verifyTarget.plateNumber}
                </p>
                <p className="text-slate-600">{verifyTarget.brandModel}</p>
                {verifyTarget.rawImportedLocation && (
                  <p className="text-amber-800 mt-1">
                    Teks mentah import: <strong>"{verifyTarget.rawImportedLocation}"</strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lokasi Kanonikal *
                </label>
                <SearchableSelect
                  size="sm"
                  value={verifyLocation}
                  onChange={setVerifyLocation}
                  placeholder="-- Pilih Lokasi Master --"
                  searchPlaceholder="Cari lokasi master / alias..."
                  clearable
                  clearLabel="Hapus lokasi kanonikal"
                  options={activePlacementLocations.map((loc) => ({
                    value: loc.name,
                    label: loc.name,
                    subtitle: loc.group,
                    keywords: loc.aliases.join(' '),
                  }))}
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Status Penempatan
                </label>
                <select
                  value={verifyStatus}
                  onChange={(e) => setVerifyStatus(e.target.value as PlacementStatus)}
                  className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-slate-900"
                >
                  {PLACEMENT_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="h-9 px-3 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer"
              >
                Simpan &amp; Verifikasi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: REJECT MUTATION */}
      {rejectTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rejectPlacementMutation(rejectTargetId, rejectReason);
              setRejectTargetId(null);
            }}
            className="w-full max-w-md bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Tolak Pengajuan Mutasi</h3>
              <button
                type="button"
                onClick={() => setRejectTargetId(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Alasan Penolakan *
              </label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Unit masih dibutuhkan di lokasi saat ini hingga akhir bulan."
                className="w-full px-3 py-2 rounded-md border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTargetId(null)}
                className="h-9 px-3 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium cursor-pointer"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: MANAGE MASTER PLACEMENT LOCATIONS & ALIASES */}
      {locModalOpen && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Master Lokasi Penempatan &amp; Alias Normalisasi Excel
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tambahkan alias (dipisah koma) agar variasi nama saat import Excel otomatis terpetakan ke lokasi resmi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLocModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              <form
                onSubmit={handleSaveLocation}
                className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-800">
                    {editingLoc ? `Edit Lokasi: ${editingLoc.name}` : 'Tambah Lokasi Baru'}
                  </p>
                  {editingLoc && (
                    <button
                      type="button"
                      onClick={() => openLocationModal()}
                      className="text-[11px] text-slate-600 hover:underline cursor-pointer"
                    >
                      Batal edit
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Nama Lokasi Resmi *
                    </label>
                    <input
                      type="text"
                      required
                      value={locName}
                      onChange={(e) => setLocName(e.target.value)}
                      placeholder="Contoh: Dapur Bekasi"
                      className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Grup Lokasi *</label>
                    <select
                      value={locGroup}
                      onChange={(e) =>
                        setLocGroup(
                          e.target.value as Exclude<PlacementGroup, 'Belum Ditempatkan'>
                        )
                      }
                      className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-slate-900"
                    >
                      {MANAGED_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Alias Excel (pisah koma)
                    </label>
                    <input
                      type="text"
                      value={locAliases}
                      onChange={(e) => setLocAliases(e.target.value)}
                      placeholder="Contoh: Bekasi, BKS, Cabang Bekasi"
                      className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Alamat Singkat (opsional)
                    </label>
                    <input
                      type="text"
                      value={locAddress}
                      onChange={(e) => setLocAddress(e.target.value)}
                      placeholder="Kawasan / jalan"
                      className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="h-8 px-3 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {editingLoc ? 'Simpan Perubahan' : 'Tambah Lokasi'}
                  </button>
                </div>
              </form>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {placementLocations.map((loc) => {
                  const unitCount = db.vehicles.filter(
                    (v) =>
                      normalizeLocationToken(v.assignedUnit) ===
                      normalizeLocationToken(loc.name)
                  ).length;
                  return (
                    <div
                      key={loc.id}
                      className="px-4 py-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900">{loc.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                            {loc.group}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            {unitCount} unit
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Alias Excel:{' '}
                          {loc.aliases.length > 0 ? loc.aliases.join(', ') : '(belum ada alias)'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openLocationModal(loc)}
                          className="p-1.5 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                          title="Edit lokasi"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteLocId(loc.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          title="Hapus lokasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setLocModalOpen(false)}
                className="h-9 px-4 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteLocId)}
        title="Hapus Lokasi Penempatan?"
        description="Lokasi hanya dapat dihapus jika tidak ada unit yang masih ditempatkan di sana."
        confirmLabel="Hapus Lokasi"
        tone="danger"
        onCancel={() => setDeleteLocId(null)}
        onConfirm={() => {
          if (deleteLocId) deletePlacementLocation(deleteLocId);
          setDeleteLocId(null);
        }}
      />
    </div>
  );
}
