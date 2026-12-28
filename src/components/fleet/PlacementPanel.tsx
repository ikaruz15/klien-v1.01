import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Check,
  Download,
  FileText,
  Info,
  MapPin,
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
  VehicleType,
} from '../../types/hrga';
import { hrgaService } from '../../services/hrgaService';
import { formatDateId, formatDateTimeId, getTodayIsoDate } from '../../utils/format';
import { isAdminOrDev } from '../../utils/permissions';
import {
  buildPlannedLocationOptions,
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
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SearchableSelect } from '../ui/SearchableSelect';

interface PlacementPanelProps {
  onOpenControlCard: (vehicleId: string, mode: 'general' | 'service') => void;
  onEditVehicle?: (vehicle: Vehicle) => void;
}

const VEHICLE_TYPES: VehicleType[] = [
  'MPV',
  'SUV',
  'Pickup / Box',
  'Minibus',
  'Sedan',
  'Motor Operasional',
];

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
  const [locationFilter, setLocationFilter] = useState<string>(persisted.placementLocationFilter);
  const [plannedFilter, setPlannedFilter] = useState<string>(persisted.placementPlannedFilter);
  const [categoryFilter, setCategoryFilter] = useState<string>(persisted.placementCategoryFilter);
  const [holderFilter, setHolderFilter] = useState<string>(persisted.placementHolderFilter);
  const [onlyUnverified, setOnlyUnverified] = useState<boolean>(persisted.placementOnlyUnverified);
  const [searchQuery, setSearchQuery] = useState<string>(persisted.placementSearch);
  const [includeInactive, setIncludeInactive] = useState(false);

  // Sync filters across refresh
  useEffect(() => {
    savePersistedUiState({
      placementSubTab: subTab,
      placementGroupFilter: groupFilter,
      placementLocationFilter: locationFilter,
      placementPlannedFilter: plannedFilter,
      placementCategoryFilter: categoryFilter,
      placementHolderFilter: holderFilter,
      placementOnlyUnverified: onlyUnverified,
      placementSearch: searchQuery,
    });
  }, [
    subTab,
    groupFilter,
    locationFilter,
    plannedFilter,
    categoryFilter,
    holderFilter,
    onlyUnverified,
    searchQuery,
  ]);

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
        const group = classifyPlacementGroup(v.assignedUnit, placementLocations);
        const status = getVehiclePlacementStatus(v);
        const needsVerify = doesVehicleNeedLocationVerification(v, placementLocations);
        const wheelClass = getVehicleWheelClass(v.type);
        const displayLoc = v.assignedUnit?.trim() || UNASSIGNED_LOCATION_LABEL;
        return { vehicle: v, group, status, needsVerify, wheelClass, displayLoc };
      }),
    [baseVehicles, placementLocations]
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

  const uniqueAssetHolders = useMemo(() => {
    const set = new Set<string>();
    for (const v of baseVehicles) {
      if (v.assetHolder?.trim()) set.add(v.assetHolder.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [baseVehicles]);

  const plannedFilterOptions = useMemo(() => {
    const names = buildPlannedLocationOptions(activePlacementLocations, db.locations ?? []);
    const seen = new Set(names.map((n) => n.toLowerCase()));
    const extra: string[] = [];
    for (const v of baseVehicles) {
      const val = v.plannedLocation?.trim();
      if (val && !seen.has(val.toLowerCase())) {
        seen.add(val.toLowerCase());
        extra.push(val);
      }
    }
    return [...names, ...extra].sort((a, b) => a.localeCompare(b));
  }, [activePlacementLocations, db.locations, baseVehicles]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const locNorm = locationFilter === 'all' ? '' : normalizeLocationToken(locationFilter);
    const plannedNorm =
      plannedFilter === 'all' || plannedFilter === '__EMPTY__'
        ? ''
        : normalizeLocationToken(plannedFilter);
    return enrichedVehicles
      .filter((item) => {
        if (groupFilter !== 'all' && item.group !== groupFilter) return false;
        if (locNorm && normalizeLocationToken(item.displayLoc) !== locNorm) return false;
        if (plannedFilter === '__EMPTY__') {
          if (item.vehicle.plannedLocation?.trim()) return false;
        } else if (plannedNorm) {
          if (normalizeLocationToken(item.vehicle.plannedLocation ?? '') !== plannedNorm) {
            return false;
          }
        }
        if (categoryFilter === 'R4' && item.wheelClass !== 'R4') return false;
        if (categoryFilter === 'R2' && item.wheelClass !== 'R2') return false;
        if (
          categoryFilter !== 'all' &&
          categoryFilter !== 'R4' &&
          categoryFilter !== 'R2' &&
          item.vehicle.type !== categoryFilter
        ) {
          return false;
        }
        if (
          holderFilter !== 'all' &&
          (item.vehicle.assetHolder?.trim() || '') !== holderFilter
        ) {
          return false;
        }
        if (onlyUnverified && !item.needsVerify) return false;
        if (q) {
          const v = item.vehicle;
          const hay = `${v.unitCode} ${v.plateNumber} ${v.oldPlateNumber ?? ''} ${v.brandModel} ${v.type} ${v.bodyType ?? ''} ${v.assetHolder ?? ''} ${item.displayLoc} ${v.plannedLocation ?? ''} ${v.placementRemarks ?? ''} ${v.rawImportedLocation ?? ''} ${item.status}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.needsVerify !== b.needsVerify) return a.needsVerify ? -1 : 1;
        return a.vehicle.unitCode.localeCompare(b.vehicle.unitCode);
      });
  }, [
    enrichedVehicles,
    groupFilter,
    locationFilter,
    plannedFilter,
    categoryFilter,
    holderFilter,
    onlyUnverified,
    searchQuery,
  ]);

  const hasActiveFilters =
    groupFilter !== 'all' ||
    locationFilter !== 'all' ||
    plannedFilter !== 'all' ||
    categoryFilter !== 'all' ||
    holderFilter !== 'all' ||
    onlyUnverified ||
    Boolean(searchQuery.trim());

  function resetFilters() {
    setGroupFilter('all');
    setLocationFilter('all');
    setPlannedFilter('all');
    setCategoryFilter('all');
    setHolderFilter('all');
    setOnlyUnverified(false);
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
            Filter aktif: Grup={groupFilter === 'all' ? 'Semua' : groupFilter} · Lokasi=
            {locationFilter === 'all' ? 'Semua' : locationFilter} · Alokasi=
            {plannedFilter === 'all'
              ? 'Semua'
              : plannedFilter === '__EMPTY__'
                ? 'Cadangan Bebas'
                : plannedFilter}{' '}
            · Kategori={categoryFilter === 'all' ? 'Semua' : categoryFilter} · Pemegang=
            {holderFilter === 'all' ? 'Semua' : holderFilter}
            {onlyUnverified ? ' · Hanya Perlu Verifikasi' : ''}
          </p>
        )}
      </div>

      {/* Sub-navigation & Main Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print-hidden">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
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
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Riwayat Mutasi ({mutations.length})
            {pendingMutationsCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded bg-amber-600 text-white text-[10px] font-bold tabular-nums">
                {pendingMutationsCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openMutationModal([])}
            className="h-9 px-3 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            {canManage ? 'Mutasi Penempatan' : 'Ajukan Mutasi'}
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openLocationModal()}
                className="h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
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
                className="h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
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
          {/* Clickable Group Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 print-hidden">
            <button
              type="button"
              onClick={() => {
                setGroupFilter('all');
                setLocationFilter('all');
              }}
              className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                groupFilter === 'all' && locationFilter === 'all'
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
              }`}
            >
              <p
                className={`text-[11px] font-medium ${
                  groupFilter === 'all' && locationFilter === 'all'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                Semua Unit
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                {baseVehicles.length}
              </p>
            </button>

            {PLACEMENT_GROUPS.map((grp) => {
              const active = groupFilter === grp;
              const isEmptyGroup = grp === 'Belum Ditempatkan';
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => {
                    setGroupFilter(active ? 'all' : grp);
                    setLocationFilter('all');
                  }}
                  className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                    active
                      ? isEmptyGroup
                        ? 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-blue-800 border-blue-800 text-white'
                      : isEmptyGroup && groupCounts[grp] > 0
                        ? 'bg-amber-50/70 border-amber-300 text-amber-950 hover:bg-amber-50'
                        : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <p
                    className={`text-[11px] font-medium truncate ${
                      active
                        ? 'text-white/85'
                        : isEmptyGroup && groupCounts[grp] > 0
                          ? 'text-amber-800'
                          : 'text-slate-500'
                    }`}
                  >
                    {isEmptyGroup ? 'Belum Ditempatkan / Kosong' : grp}
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {groupCounts[grp]}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Clickable Rekap per Lokasi */}
          <div className="bg-white border border-slate-200 rounded-md p-4 print-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                Rekap Jumlah Unit per Lokasi
              </h3>
              <span className="text-[11px] text-slate-500">
                Klik lokasi untuk memfilter daftar unit
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {locationRecap.map((loc) => {
                const isSelected =
                  locationFilter !== 'all' &&
                  normalizeLocationToken(locationFilter) === normalizeLocationToken(loc.label);
                return (
                  <button
                    key={loc.label}
                    type="button"
                    onClick={() =>
                      setLocationFilter(isSelected ? 'all' : loc.label)
                    }
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-800 border-blue-800 text-white'
                        : loc.needsVerify
                          ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100/70'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-medium truncate max-w-[200px]">{loc.label}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : loc.needsVerify
                            ? 'bg-amber-200/80 text-amber-950'
                            : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {loc.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Filters Bar */}
          <div className="bg-white border border-slate-200 rounded-md p-3.5 print-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
              <div className="relative lg:col-span-3">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari ID, nopol, merk, pemegang..."
                  className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400"
                />
              </div>

              <SearchableSelect
                size="sm"
                className="lg:col-span-2"
                ariaLabel="Filter lokasi"
                value={locationFilter}
                onChange={setLocationFilter}
                placeholder="Semua Lokasi"
                searchPlaceholder="Cari lokasi..."
                clearable
                clearValue="all"
                clearLabel="Reset filter lokasi"
                options={[
                  { value: 'all', label: 'Semua Lokasi' },
                  ...locationRecap.map((loc) => ({
                    value: loc.label,
                    label: loc.label,
                    subtitle: `${loc.count} unit`,
                  })),
                ]}
              />

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter kategori"
                className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 lg:col-span-2"
              >
                <option value="all">Semua Kategori</option>
                <option value="R4">Roda 4 (R4)</option>
                <option value="R2">Roda 2 (R2 / Motor)</option>
                <optgroup label="Jenis Kendaraan">
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </optgroup>
              </select>

              <SearchableSelect
                size="sm"
                className="lg:col-span-2"
                ariaLabel="Filter pemegang asset"
                value={holderFilter}
                onChange={setHolderFilter}
                placeholder="Semua Pemegang Asset"
                searchPlaceholder="Cari nama pemegang..."
                clearable
                clearValue="all"
                clearLabel="Reset filter pemegang asset"
                options={[
                  { value: 'all', label: 'Semua Pemegang Asset' },
                  ...uniqueAssetHolders.map((holder) => ({
                    value: holder,
                    label: holder,
                  })),
                ]}
              />

              <SearchableSelect
                size="sm"
                className="lg:col-span-2"
                ariaLabel="Filter alokasi atau rencana penempatan"
                value={plannedFilter}
                onChange={setPlannedFilter}
                placeholder="Semua Alokasi / Rencana"
                searchPlaceholder="Cari rencana cabang..."
                clearable
                clearValue="all"
                clearLabel="Reset filter alokasi"
                options={[
                  { value: 'all', label: 'Semua Alokasi / Rencana' },
                  { value: '__EMPTY__', label: 'Cadangan Bebas (Tanpa Alokasi)' },
                  ...plannedFilterOptions.map((name) => ({
                    value: name,
                    label: name,
                  })),
                ]}
              />

              <div className="lg:col-span-3 flex flex-wrap items-center gap-2 justify-between sm:justify-end">
                <button
                  type="button"
                  onClick={() => setOnlyUnverified((prev) => !prev)}
                  className={`h-9 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    onlyUnverified
                      ? 'bg-amber-100 border-amber-400 text-amber-950'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  Perlu Verifikasi ({unverifiedCount})
                </button>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="h-9 px-2.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs text-slate-600 inline-flex items-center gap-1 cursor-pointer"
                    title="Reset filter"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Menampilkan <strong className="text-slate-800">{filteredItems.length}</strong> dari{' '}
                {baseVehicles.length} unit
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Sertakan unit Nonaktif / Arsip
              </label>
            </div>
          </div>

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
