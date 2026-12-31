import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createEmptyDatabase } from '../data/seedData';
import type {
  AppSettings,
  AssetCategory,
  AuthSession,
  AuthUser,
  BuildingLocation,
  BuildingTicket,
  DueAlertItem,
  FieldAuditRecord,
  FleetLog,
  HrgaDatabase,
  ImportAuditLog,
  NavPage,
  PlacementGroup,
  PlacementLocation,
  PlacementStatus,
  ServiceDocumentStatus,
  SpareKeyAlertItem,
  SpareKeyAuditLog,
  SpareKeyState,
  SystemAuditLog,
  TicketStatus,
  ToastMessage,
  UserRole,
  Vehicle,
  VehicleAuditLog,
  VehicleAvailabilityStatus,
  VehicleLoan,
  VehiclePlacementMutation,
  VehicleTaxRecord,
} from '../types/hrga';
import { hrgaService } from '../services/hrgaService';
import { authService, formatActorIdentity } from '../services/authService';
import { apiService, type ApiActionResult, type ApiActionType } from '../services/apiService';
import {
  applyImportRows,
  type DuplicatePolicy,
  type ImportApplySummary,
  type ImportCommitResult,
  type ImportDatasetType,
  type ImportExceptionRow,
  type ParsedImportRow,
} from '../services/importExportService';
import { generateId, getTodayIsoDate } from '../utils/format';
import { getRoleLabel, isAdminOrDev, isDeveloper } from '../utils/permissions';
import { deleteFleetLogItemsEntry, saveFleetLogItemsEntry } from '../utils/fleetExtrasCache';
import { normalizeLocationToken } from '../utils/placement';
import { isDemoMode } from '../utils/appConfig';
import {
  DEFAULT_APP_NAME,
  DEFAULT_APP_TAGLINE,
  DEFAULT_ORG_NAME,
  getSafeLogoSrc,
  loadCachedBranding,
  resolveAppName,
  resolveLogoUrl,
  resolveOrgName,
  saveCachedBranding,
  updateFavicon,
} from '../utils/branding';
import {
  loadPersistedUiState,
  savePersistedUiState,
  type ControlCardMode,
} from '../utils/sessionState';

interface FleetNavigationTarget {
  vehicleId?: string;
  openLogForm?: boolean;
  openLoansTab?: boolean;
  openControlCard?: boolean;
  controlCardMode?: ControlCardMode;
}

interface BuildingNavigationTarget {
  ticketId?: string;
  openReportForm?: boolean;
}

export interface SpareKeyBatchItem {
  vehicleId: string;
  status: SpareKeyState;
  storageLocation: string;
  notes: string;
}

interface HrgaContextValue {
  db: HrgaDatabase;
  // Auth
  session: AuthSession | null;
  devSession: AuthSession | null;
  currentUser: AuthUser | null;
  authReady: boolean;
  isCloudMode: boolean;
  cloudLoading: boolean;
  cloudError: string | null;
  isSyncing: boolean;
  isOnline: boolean;
  refreshFromCloud: (forceRefreshMedia?: boolean) => Promise<void>;
  devConsoleOpen: boolean;
  openDevConsole: () => void;
  closeDevConsole: () => void;
  login: (username: string, password: string, requireDeveloper?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  loginDeveloperMaintenance: (username: string, password: string) => Promise<void>;
  logoutDeveloperMaintenance: () => Promise<void>;
  refreshSessionUser: (user: AuthUser) => void;
  role: UserRole;
  activePage: NavPage;
  navigate: (page: NavPage) => void;
  fleetNavTarget: FleetNavigationTarget | null;
  clearFleetNavTarget: () => void;
  goToVehicle: (
    vehicleId: string,
    openLogForm?: boolean,
    openControlCard?: boolean,
    controlCardMode?: ControlCardMode
  ) => void;
  goToFleetLoans: () => void;
  buildingNavTarget: BuildingNavigationTarget | null;
  clearBuildingNavTarget: () => void;
  goToBuildingReport: (openReportForm?: boolean, ticketId?: string) => void;
  dueAlerts: DueAlertItem[];
  spareKeyAlerts: SpareKeyAlertItem[];
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
  // Fleet mutations
  addVehicle: (vehicle: Omit<Vehicle, 'id' | 'unitCode'> & { unitCode?: string }) => void;
  updateVehicle: (vehicle: Vehicle) => boolean;
  updateVehicleAvailability: (vehicleId: string, status: VehicleAvailabilityStatus) => void;
  deactivateVehicle: (id: string, reason: string) => boolean;
  reactivateVehicle: (id: string, reason: string) => boolean;
  deleteVehicle: (id: string, reason?: string) => boolean;
  // Tax & Legal mutations
  addTaxRecord: (record: Omit<VehicleTaxRecord, 'id' | 'createdBy' | 'updatedAt'>) => boolean;
  updateTaxRecord: (record: VehicleTaxRecord) => boolean;
  deleteTaxRecord: (id: string) => boolean;
  // Placement & Mutation CRUD
  addPlacementLocation: (loc: Omit<PlacementLocation, 'id'>) => PlacementLocation | null;
  updatePlacementLocation: (loc: PlacementLocation) => boolean;
  deletePlacementLocation: (id: string) => boolean;
  submitPlacementMutation: (payload: {
    vehicleIds: string[];
    toLocation: string;
    createLocationGroup?: Exclude<PlacementGroup, 'Belum Ditempatkan'>;
    effectiveDate: string;
    reason: string;
    targetStatus: PlacementStatus;
    picName: string;
    notes?: string;
  }) => boolean;
  approvePlacementMutation: (id: string) => boolean;
  rejectPlacementMutation: (id: string, reason: string) => boolean;
  verifyVehicleLocation: (
    vehicleId: string,
    canonicalLocation: string,
    status?: PlacementStatus
  ) => boolean;
  addFleetLog: (log: Omit<FleetLog, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>) => boolean;
  updateFleetLog: (log: FleetLog) => boolean;
  updateFleetLogStatus: (id: string, status: TicketStatus) => boolean;
  updateFleetLogDocumentStatus: (id: string, documentStatus: ServiceDocumentStatus) => boolean;
  deleteFleetLog: (id: string) => boolean;
  // Loan mutations
  addVehicleLoan: (
    loan: Omit<VehicleLoan, 'id' | 'loanCode' | 'status' | 'createdBy' | 'createdAt' | 'updatedAt'>
  ) => boolean;
  completeVehicleLoan: (
    loanId: string,
    payload: {
      returnDateTime: string;
      endKm: number;
      returnCondition: 'Baik' | 'Ada Kendala Ringan' | 'Rusak / Perlu Servis';
      returnNotes?: string;
      returnPhotoDataUrl?: string;
      returnPhotoName?: string;
      nextVehicleStatus: VehicleAvailabilityStatus;
    }
  ) => boolean;
  deleteVehicleLoan: (loanId: string) => boolean;
  // Spare key audit mutations
  recordSpareKeyAudit: (items: SpareKeyBatchItem[], date?: string) => boolean;
  // Field audit mutations
  addFieldAudit: (
    audit: Omit<FieldAuditRecord, 'id' | 'auditCode' | 'createdBy' | 'createdAt'>
  ) => boolean;
  deleteFieldAudit: (id: string) => boolean;
  // Building mutations
  addLocation: (loc: Omit<BuildingLocation, 'id'>) => void;
  updateLocation: (loc: BuildingLocation) => boolean;
  deleteLocation: (id: string) => void;
  addCategory: (cat: Omit<AssetCategory, 'id'>) => void;
  updateCategory: (cat: AssetCategory) => boolean;
  deleteCategory: (id: string) => void;
  addBuildingTicket: (
    ticket: Omit<BuildingTicket, 'id' | 'ticketCode' | 'createdAt' | 'updatedAt' | 'reportedBy'>
  ) => boolean;
  updateBuildingTicket: (ticket: BuildingTicket) => boolean;
  updateBuildingTicketStatus: (id: string, status: TicketStatus, resolutionNotes?: string) => boolean;
  deleteBuildingTicket: (id: string) => boolean;
  // Import Excel/CSV
  commitImport: (
    datasetType: ImportDatasetType,
    rows: ParsedImportRow[],
    duplicatePolicy: DuplicatePolicy,
    meta?: { fileName: string; datasetLabel: string; unmappedColumns: string[] }
  ) => Promise<ImportCommitResult | null>;
  // Settings & Developer Console
  updateSettings: (settings: AppSettings) => void;
  updateDeveloperConnectionSettings: (patch: {
    activeAdapter: 'local' | 'rest';
    apiEndpointUrl: string;
    apiAuthToken: string;
  }) => boolean;
  runDeveloperApiAction: (
    action: ApiActionType,
    endpointUrl: string,
    apiKey: string
  ) => Promise<ApiActionResult>;
  appendSystemAuditLog: (
    action: SystemAuditLog['action'],
    summary: string,
    actorOverride?: AuthSession | null
  ) => void;
  resetSandboxData: () => void;
}

const HrgaContext = createContext<HrgaContextValue | null>(null);

function stateToLegacySpareKeyStatus(state: SpareKeyState) {
  if (state === 'Ada') return 'Tersedia di Lemari HRGA' as const;
  if (state === 'Tidak Ada') return 'Dipinjam' as const;
  return 'Tidak Ada' as const;
}

function generateNextUnitCode(vehicles: Vehicle[]): string {
  let maxNum = 0;
  for (const v of vehicles) {
    const m = v.unitCode?.match(/^GA-(\d+)$/i);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `GA-${String(maxNum + 1).padStart(3, '0')}`;
}

function applyCachedBranding(base: HrgaDatabase): HrgaDatabase {
  const cached = loadCachedBranding();
  return {
    ...base,
    settings: {
      ...base.settings,
      appName: cached.appName || base.settings.appName || DEFAULT_APP_NAME,
      organizationName: cached.organizationName || base.settings.organizationName,
      logoUrl: cached.logoUrl ?? base.settings.logoUrl,
      logoPath: cached.logoPath ?? base.settings.logoPath,
    },
  };
}

export function HrgaProvider({ children }: { children: ReactNode }) {
  const isCloudMode = hrgaService.isCloudEnabled;
  const [db, setDb] = useState<HrgaDatabase>(() =>
    applyCachedBranding(isCloudMode ? createEmptyDatabase() : hrgaService.loadDatabase())
  );
  const dbRef = useRef<HrgaDatabase>(db);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [devSession, setDevSession] = useState<AuthSession | null>(null);
  const [devConsoleOpen, setDevConsoleOpen] = useState<boolean>(
    () => loadPersistedUiState().devConsoleOpen
  );
  const [authReady, setAuthReady] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightSyncCountRef = useRef(0);

  const [activePage, setActivePage] = useState<NavPage>(() => loadPersistedUiState().activePage);
  const [fleetNavTarget, setFleetNavTarget] = useState<FleetNavigationTarget | null>(null);
  const [buildingNavTarget, setBuildingNavTarget] = useState<BuildingNavigationTarget | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void authService.init(db.settings).then(({ session: restored, devSession: restoredDev }) => {
      if (cancelled) return;
      setSession(restored);
      setDevSession(restoredDev);
      if (restored) {
        savePersistedUiState({ role: restored.user.role });
      }
      setAuthReady(true);
    });
    return () => {
      cancelled = true;
    };
    // Run only once on app boot to restore persisted session without resetting page/filters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentUser = session?.user ?? null;
  const role: UserRole = currentUser?.role ?? 'field';
  const actorName = currentUser ? formatActorIdentity(currentUser) : 'Sistem';
  const actorNameRef = useRef(actorName);
  useEffect(() => {
    actorNameRef.current = actorName;
  }, [actorName]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = generateId('TST');
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshFromCloud = useCallback(
    async (forceRefreshMedia = false) => {
      if (!isCloudMode || !session?.user) return;
      setCloudLoading(true);
      setCloudError(null);
      try {
        const remoteDb = await hrgaService.loadCloudDatabase(forceRefreshMedia);
        dbRef.current = remoteDb;
        setDb(remoteDb);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal memuat data dari server cloud. Periksa koneksi internet Anda.';
        setCloudError(message);
        notify('error', 'Sinkronisasi Cloud Gagal', message);
      } finally {
        setCloudLoading(false);
      }
    },
    [isCloudMode, notify, session?.user]
  );

  // Keep browser tab title and favicon synced with dynamic branding (including pre-login)
  useEffect(() => {
    const appName = resolveAppName(db.settings);
    const orgName = resolveOrgName(db.settings);
    const logoUrl = resolveLogoUrl(db.settings);
    const isDefaultOrg = orgName === DEFAULT_ORG_NAME;
    document.title = isDefaultOrg ? `${appName} — ${DEFAULT_APP_TAGLINE}` : `${appName} — ${orgName}`;
    updateFavicon(logoUrl, appName);
  }, [db.settings.appName, db.settings.organizationName, db.settings.logoUrl]);

  // Initial cloud fetch + Realtime live sync across HP & laptop
  useEffect(() => {
    if (!isCloudMode) return;
    if (!session?.user) {
      const empty = applyCachedBranding(createEmptyDatabase());
      dbRef.current = empty;
      setDb(empty);
      setCloudError(null);
      setCloudLoading(false);

      // Try loading public client branding before login (when anon SELECT policy is enabled)
      let preLoginCancelled = false;
      void hrgaService.loadPublicBranding().then((branding) => {
        if (preLoginCancelled || !branding) return;
        setDb((prev) => {
          const next = {
            ...prev,
            settings: {
              ...prev.settings,
              appName: branding.appName ?? prev.settings.appName,
              organizationName: branding.organizationName ?? prev.settings.organizationName,
              logoUrl: branding.logoUrl ?? prev.settings.logoUrl,
              logoPath: branding.logoPath ?? prev.settings.logoPath,
            },
          };
          dbRef.current = next;
          return next;
        });
      });
      return () => {
        preLoginCancelled = true;
      };
    }

    let cancelled = false;
    setCloudLoading(true);
    setCloudError(null);

    void hrgaService
      .loadCloudDatabase(false)
      .then((remoteDb) => {
        if (cancelled) return;
        dbRef.current = remoteDb;
        setDb(remoteDb);
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal memuat data dari server cloud. Periksa koneksi internet Anda.';
        setCloudError(message);
        notify('error', 'Sinkronisasi Cloud Gagal', message);
      })
      .finally(() => {
        if (!cancelled) setCloudLoading(false);
      });

    const unsubscribe = hrgaService.subscribeRealtime(() => {
      if (cancelled || inFlightSyncCountRef.current > 0) return;
      void hrgaService
        .loadCloudDatabase(false)
        .then((remoteDb) => {
          if (cancelled || inFlightSyncCountRef.current > 0) return;
          dbRef.current = remoteDb;
          setDb(remoteDb);
          setCloudError(null);
        })
        .catch(() => {
          // silent on background realtime refresh
        });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isCloudMode, notify, session?.user?.id]);

  const persist = useCallback(
    (updater: (prev: HrgaDatabase) => HrgaDatabase): boolean => {
      const prev = dbRef.current;
      const next = updater(prev);

      if (!isCloudMode) {
        try {
          hrgaService.saveDatabase(next);
          dbRef.current = next;
          setDb(next);
          return true;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Gagal menyimpan data.';
          notify('error', 'Penyimpanan Gagal', message);
          return false;
        }
      }

      if (!session?.user) {
        notify('error', 'Belum login', 'Silakan masuk terlebih dahulu sebelum menyimpan data.');
        return false;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        notify(
          'error',
          'Tidak Ada Koneksi Internet',
          'Perubahan dibatalkan agar data lokal tidak berbeda dengan database cloud.'
        );
        return false;
      }

      // Optimistic UI update + sequential cloud sync with rollback on RLS/network failure
      dbRef.current = next;
      setDb(next);
      inFlightSyncCountRef.current += 1;
      setIsSyncing(true);

      syncQueueRef.current = syncQueueRef.current
        .then(async () => {
          try {
            await hrgaService.syncCloudDiff(prev, next, actorNameRef.current);
            setCloudError(null);
          } catch (err) {
            // Rollback ke snapshot sebelum perubahan (atau sinkron ulang dari server)
            dbRef.current = prev;
            setDb(prev);
            const message =
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan ke database cloud. Perubahan dibatalkan.';
            setCloudError(message);
            notify('error', 'Perubahan Dibatalkan (Rollback)', message);
            void hrgaService
              .loadCloudDatabase(false)
              .then((fresh) => {
                dbRef.current = fresh;
                setDb(fresh);
              })
              .catch(() => {
                // keep prev snapshot on offline failure
              });
          } finally {
            inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
            if (inFlightSyncCountRef.current === 0) {
              setIsSyncing(false);
            }
          }
        });

      return true;
    },
    [isCloudMode, notify, session?.user]
  );

  const activeDevSession =
    session?.user.role === 'developer'
      ? session
      : devSession?.user.role === 'developer'
        ? devSession
        : null;

  const openDevConsole = useCallback(() => {
    if (!activeDevSession) {
      notify(
        'error',
        'Akses ditolak',
        'Konsol Developer hanya dapat diakses oleh akun ber-role DEVELOPER.'
      );
      return;
    }
    setDevConsoleOpen(true);
    savePersistedUiState({ devConsoleOpen: true });
  }, [activeDevSession, notify]);

  const closeDevConsole = useCallback(() => {
    setDevConsoleOpen(false);
    savePersistedUiState({ devConsoleOpen: false });
  }, []);

  const login = useCallback(
    async (username: string, password: string, requireDeveloper = false) => {
      const nextSession = await authService.login(
        username,
        password,
        db.settings,
        requireDeveloper
      );
      setSession(nextSession);
      savePersistedUiState({
        role: nextSession.user.role,
        loginMode: 'client',
      });
      notify(
        'success',
        `Selamat datang, ${nextSession.user.fullName}`,
        `Login sebagai ${getRoleLabel(nextSession.user.role)}.`
      );
    },
    [db.settings, notify]
  );

  const logout = useCallback(async () => {
    await authService.logout(session, db.settings);
    setSession(null);
    notify('info', 'Anda telah keluar', 'Sesi login berhasil diakhiri.');
  }, [db.settings, notify, session]);

  const loginDeveloperMaintenance = useCallback(
    async (username: string, password: string) => {
      const nextDev = await authService.loginDeveloperMaintenance(username, password, db.settings);
      setDevSession(nextDev);
      setDevConsoleOpen(true);
      savePersistedUiState({ devConsoleOpen: true });
      notify(
        'success',
        'Akses Maintenance Developer Aktif',
        `Masuk sebagai ${nextDev.user.fullName} tanpa mengganggu sesi klien.`
      );
    },
    [db.settings, notify]
  );

  const logoutDeveloperMaintenance = useCallback(async () => {
    await authService.logoutDeveloperMaintenance(devSession, db.settings);
    setDevSession(null);
    setDevConsoleOpen(false);
    savePersistedUiState({ devConsoleOpen: false });
    notify('info', 'Sesi Maintenance diakhiri', 'Kembali ke sesi klien.');
  }, [db.settings, devSession, notify]);

  const refreshSessionUser = useCallback((user: AuthUser) => {
    setSession((prev) => (prev ? { ...prev, user } : prev));
  }, []);

  const navigate = useCallback((page: NavPage) => {
    setActivePage(page);
    savePersistedUiState({ activePage: page });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const goToVehicle = useCallback(
    (
      vehicleId: string,
      openLogForm = false,
      openControlCard = false,
      controlCardMode: ControlCardMode = 'general'
    ) => {
      setFleetNavTarget({ vehicleId, openLogForm, openControlCard, controlCardMode });
      setActivePage('fleet');
      savePersistedUiState({
        activePage: 'fleet',
        selectedVehicleId: vehicleId,
        fleetTab: openLogForm ? 'form' : 'units',
        controlCardVehicleId: openControlCard ? vehicleId : null,
        controlCardMode,
      });
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    []
  );

  const goToFleetLoans = useCallback(() => {
    setFleetNavTarget({ openLoansTab: true });
    setActivePage('fleet');
    savePersistedUiState({ activePage: 'fleet', fleetTab: 'loans' });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const clearFleetNavTarget = useCallback(() => setFleetNavTarget(null), []);

  const goToBuildingReport = useCallback((openReportForm = false, ticketId?: string) => {
    setBuildingNavTarget({ openReportForm, ticketId });
    setActivePage('building');
    savePersistedUiState({
      activePage: 'building',
      buildingTab: openReportForm ? 'form' : 'tickets',
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const clearBuildingNavTarget = useCallback(() => setBuildingNavTarget(null), []);

  const dueAlerts = useMemo(() => hrgaService.computeDueAlerts(db), [db]);
  const spareKeyAlerts = useMemo(() => hrgaService.computeSpareKeyAlerts(db), [db]);

  // Fleet master CRUD
  const addVehicle = useCallback(
    (vehicle: Omit<Vehicle, 'id' | 'unitCode'> & { unitCode?: string }) => {
      let createdCode = '';
      const ok = persist((prev) => {
        const unitCode = (vehicle.unitCode?.trim() || generateNextUnitCode(prev.vehicles)).toUpperCase();
        createdCode = unitCode;
        const next: Vehicle = {
          ...vehicle,
          id: generateId('VEH'),
          unitCode,
          plateNumber: vehicle.plateNumber.trim().toUpperCase(),
          oldPlateNumber: vehicle.oldPlateNumber?.trim().toUpperCase() || undefined,
        };
        return { ...prev, vehicles: [next, ...prev.vehicles] };
      });
      if (ok) {
        notify(
          'success',
          'Unit kendaraan ditambahkan',
          `${createdCode} · ${vehicle.plateNumber.trim().toUpperCase()} · ${vehicle.brandModel}`
        );
      }
    },
    [notify, persist]
  );

  const updateVehicle = useCallback(
    (vehicle: Vehicle): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA atau Developer yang dapat mengubah master armada.');
        return false;
      }
      const prevVehicle = db.vehicles.find((v) => v.id === vehicle.id);
      if (!prevVehicle) {
        notify('error', 'Unit tidak ditemukan', 'Data kendaraan yang akan diubah tidak tersedia.');
        return false;
      }
      const normalizedPlate = vehicle.plateNumber.trim().toUpperCase();
      if (!normalizedPlate) {
        notify('warning', 'Validasi gagal', 'Nopol aktif wajib diisi.');
        return false;
      }
      // ID Unit dikunci (read-only) agar seluruh relasi Control Card, servis, audit, dan pajak tetap aman
      const lockedCode = prevVehicle.unitCode;
      const normalizedOldPlate = vehicle.oldPlateNumber?.trim().toUpperCase() || undefined;
      const normalizedPlanned = vehicle.plannedLocation?.trim() || undefined;
      const normalizedRemarks = vehicle.placementRemarks?.trim() || undefined;
      const now = new Date().toISOString();
      const updatedVeh: Vehicle = {
        ...vehicle,
        id: prevVehicle.id,
        unitCode: lockedCode,
        plateNumber: normalizedPlate,
        oldPlateNumber: normalizedOldPlate,
        plannedLocation: normalizedPlanned,
        placementRemarks: normalizedRemarks,
        updatedBy: actorName,
        updatedAt: now,
      };

      const changedFields: string[] = [];
      if (prevVehicle.plateNumber !== updatedVeh.plateNumber) changedFields.push(`Nopol: ${prevVehicle.plateNumber} -> ${updatedVeh.plateNumber}`);
      if (prevVehicle.brandModel !== updatedVeh.brandModel) changedFields.push(`Merk/Jenis: ${updatedVeh.brandModel}`);
      if (prevVehicle.type !== updatedVeh.type) changedFields.push(`Kategori: ${updatedVeh.type}`);
      if (prevVehicle.assignedUnit !== updatedVeh.assignedUnit) changedFields.push(`Lokasi: ${updatedVeh.assignedUnit}`);
      if ((prevVehicle.plannedLocation ?? '') !== (updatedVeh.plannedLocation ?? '')) {
        changedFields.push(`Rencana/Alokasi: ${updatedVeh.plannedLocation || 'Kosong (Cadangan bebas)'}`);
      }
      if ((prevVehicle.placementRemarks ?? '') !== (updatedVeh.placementRemarks ?? '')) {
        changedFields.push(`Remarks: ${updatedVeh.placementRemarks || '-'}`);
      }
      if (prevVehicle.availabilityStatus !== updatedVeh.availabilityStatus) changedFields.push(`Status: ${updatedVeh.availabilityStatus}`);
      if (prevVehicle.stnkDueDate !== updatedVeh.stnkDueDate) changedFields.push(`STNK Thn: ${updatedVeh.stnkDueDate}`);
      if (prevVehicle.plate5YearDueDate !== updatedVeh.plate5YearDueDate) changedFields.push(`STNK 5 Thn: ${updatedVeh.plate5YearDueDate}`);
      if (prevVehicle.spareKeyState !== updatedVeh.spareKeyState || prevVehicle.spareKeyLocation !== updatedVeh.spareKeyLocation) {
        changedFields.push(`Kunci: ${updatedVeh.spareKeyState} (${updatedVeh.spareKeyLocation})`);
      }
      if (prevVehicle.kirRequired !== updatedVeh.kirRequired || prevVehicle.kirExpiryDate !== updatedVeh.kirExpiryDate || prevVehicle.kirNumber !== updatedVeh.kirNumber) {
        changedFields.push(
          updatedVeh.kirRequired
            ? `KIR: Aktif s.d. ${updatedVeh.kirExpiryDate || '-'}`
            : 'KIR: Tidak wajib'
        );
      }
      const summary = changedFields.length > 0 ? changedFields.slice(0, 4).join('; ') : 'Pembaruan detail master unit';
      const auditEntry: VehicleAuditLog = {
        id: generateId('VAUD'),
        vehicleId: updatedVeh.id,
        plateNumber: updatedVeh.plateNumber,
        brandModel: updatedVeh.brandModel,
        action: 'Edit Data',
        reason: summary,
        performedBy: actorName,
        timestamp: now,
      };

      const ok = persist((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) => (v.id === updatedVeh.id ? updatedVeh : v)),
        taxRecords: (prev.taxRecords ?? []).map((t) =>
          t.vehicleId === updatedVeh.id
            ? {
                ...t,
                unitCode: lockedCode,
                plateNumber: normalizedPlate,
                oldPlateNumber: normalizedOldPlate ?? t.oldPlateNumber,
                kitchenLocation: updatedVeh.assignedUnit || t.kitchenLocation,
              }
            : t
        ),
        fleetLogs: prev.fleetLogs.map((l) =>
          l.vehicleId === updatedVeh.id
            ? {
                ...l,
                unitCode: lockedCode,
                plateNumber: normalizedPlate,
              }
            : l
        ),
        placementMutations: (prev.placementMutations ?? []).map((m) =>
          m.vehicleId === updatedVeh.id
            ? {
                ...m,
                unitCode: lockedCode,
                plateNumber: normalizedPlate,
              }
            : m
        ),
        fieldAudits: (prev.fieldAudits ?? []).map((a) =>
          a.vehicleId === updatedVeh.id
            ? {
                ...a,
                unitCode: lockedCode,
                plateNumber: normalizedPlate,
              }
            : a
        ),
        vehicleAuditLogs: [auditEntry, ...(prev.vehicleAuditLogs ?? [])],
      }));
      if (ok) {
        notify('success', 'Data kendaraan diperbarui', `${lockedCode} · ${normalizedPlate}`);
      }
      return ok;
    },
    [actorName, db.vehicles, notify, persist, role]
  );

  const updateVehicleAvailability = useCallback(
    (vehicleId: string, status: VehicleAvailabilityStatus) => {
      if (status === 'Nonaktif' && !isAdminOrDev(role)) {
        notify(
          'warning',
          'Akses terbatas',
          'Hanya Admin HRGA atau Developer yang dapat menonaktifkan unit armada.'
        );
        return;
      }
      const veh = db.vehicles.find((v) => v.id === vehicleId);
      if (
        persist((prev) => ({
          ...prev,
          vehicles: prev.vehicles.map((v) =>
            v.id === vehicleId ? { ...v, availabilityStatus: status } : v
          ),
        }))
      ) {
        notify(
          'success',
          'Status unit diperbarui',
          `${veh?.plateNumber ?? ''} -> ${status}`
        );
      }
    },
    [db.vehicles, notify, persist, role]
  );

  const deactivateVehicle = useCallback(
    (id: string, reason: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menonaktifkan unit armada.');
        return false;
      }
      const target = db.vehicles.find((v) => v.id === id);
      if (!target) return false;
      const counts = hrgaService.getVehicleHistoryCounts(db, id);
      if (counts.hasActiveLoan) {
        notify(
          'warning',
          'Unit sedang dipinjam',
          `Selesaikan pengembalian unit ${target.plateNumber} terlebih dahulu sebelum menonaktifkan.`
        );
        return false;
      }
      const trimmedReason = reason.trim();
      if (!trimmedReason) {
        notify('error', 'Alasan wajib diisi', 'Cantumkan alasan penonaktifan / pengarsipan unit.');
        return false;
      }
      const now = new Date().toISOString();
      const auditEntry: VehicleAuditLog = {
        id: generateId('VAUD'),
        vehicleId: target.id,
        plateNumber: target.plateNumber,
        brandModel: target.brandModel,
        action: 'Nonaktifkan',
        reason: trimmedReason,
        performedBy: actorName,
        timestamp: now,
      };
      const ok = persist((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === id
            ? {
                ...v,
                availabilityStatus: 'Nonaktif',
                deactivatedAt: now,
                deactivatedBy: actorName,
                deactivationReason: trimmedReason,
              }
            : v
        ),
        vehicleAuditLogs: [auditEntry, ...(prev.vehicleAuditLogs ?? [])].slice(0, 200),
      }));
      if (ok) {
        notify(
          'success',
          'Unit dinonaktifkan',
          `${target.plateNumber} diarsipkan. Riwayat di Control Card tetap tersimpan utuh.`
        );
      }
      return ok;
    },
    [actorName, db, notify, persist, role]
  );

  const reactivateVehicle = useCallback(
    (id: string, reason: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat mengaktifkan kembali unit.');
        return false;
      }
      const target = db.vehicles.find((v) => v.id === id);
      if (!target) return false;
      const trimmedReason = reason.trim() || 'Unit diaktifkan kembali untuk operasional.';
      const now = new Date().toISOString();
      const auditEntry: VehicleAuditLog = {
        id: generateId('VAUD'),
        vehicleId: target.id,
        plateNumber: target.plateNumber,
        brandModel: target.brandModel,
        action: 'Aktifkan Kembali',
        reason: trimmedReason,
        performedBy: actorName,
        timestamp: now,
      };
      const ok = persist((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === id
            ? {
                ...v,
                availabilityStatus: 'Tersedia di Garasi',
                deactivatedAt: undefined,
                deactivatedBy: undefined,
                deactivationReason: undefined,
              }
            : v
        ),
        vehicleAuditLogs: [auditEntry, ...(prev.vehicleAuditLogs ?? [])].slice(0, 200),
      }));
      if (ok) {
        notify(
          'success',
          'Unit diaktifkan kembali',
          `${target.plateNumber} kini berstatus Tersedia di Garasi.`
        );
      }
      return ok;
    },
    [actorName, db.vehicles, notify, persist, role]
  );

  const deleteVehicle = useCallback(
    (id: string, reason = 'Hapus permanen unit tanpa riwayat.'): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menghapus master kendaraan.');
        return false;
      }
      const target = db.vehicles.find((v) => v.id === id);
      if (!target) return false;
      const counts = hrgaService.getVehicleHistoryCounts(db, id);
      if (counts.totalCount > 0) {
        notify(
          'error',
          'Hapus permanen dikunci',
          `${target.plateNumber} sudah memiliki ${counts.totalCount} riwayat. Gunakan tombol "Nonaktifkan / Arsipkan" agar data Control Card tetap utuh.`
        );
        return false;
      }
      const trimmedReason = reason.trim() || 'Hapus permanen (tanpa riwayat).';
      const now = new Date().toISOString();
      const auditEntry: VehicleAuditLog = {
        id: generateId('VAUD'),
        vehicleId: target.id,
        plateNumber: target.plateNumber,
        brandModel: target.brandModel,
        action: 'Hapus Permanen',
        reason: trimmedReason,
        performedBy: actorName,
        timestamp: now,
      };
      const ok = persist((prev) => ({
        ...prev,
        vehicles: prev.vehicles.filter((v) => v.id !== id),
        vehicleAuditLogs: [auditEntry, ...(prev.vehicleAuditLogs ?? [])].slice(0, 200),
      }));
      if (ok) {
        notify('success', 'Unit kendaraan dihapus permanen', `${target.plateNumber}`);
      }
      return ok;
    },
    [actorName, db, notify, persist, role]
  );

  // Tax & Legal CRUD
  const addTaxRecord = useCallback(
    (record: Omit<VehicleTaxRecord, 'id' | 'createdBy' | 'updatedAt'>): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menambahkan jadwal pajak & legal.');
        return false;
      }
      const veh = db.vehicles.find((v) => v.id === record.vehicleId);
      const now = new Date().toISOString();
      const newRecord: VehicleTaxRecord = {
        ...record,
        id: generateId('TAX'),
        unitCode: (record.unitCode || veh?.unitCode || '-').toUpperCase(),
        plateNumber: (record.plateNumber || veh?.plateNumber || '-').toUpperCase(),
        oldPlateNumber: record.oldPlateNumber?.trim().toUpperCase() || veh?.oldPlateNumber,
        kitchenLocation: record.kitchenLocation.trim() || veh?.assignedUnit || 'Operasional Umum',
        createdBy: actorName,
        updatedAt: now,
      };
      const ok = persist((prev) => ({
        ...prev,
        taxRecords: [newRecord, ...(prev.taxRecords ?? [])],
          vehicles: prev.vehicles.map((v) => {
            if (v.id !== newRecord.vehicleId) return v;
            const hasKirUpdate = newRecord.kirRequired !== undefined;
            return {
              ...v,
              stnkDueDate:
                newRecord.annualTaxDueDate && newRecord.annualTaxDueDate > v.stnkDueDate
                  ? newRecord.annualTaxDueDate
                  : v.stnkDueDate,
              plate5YearDueDate:
                newRecord.stnk5YearExpiry && newRecord.stnk5YearExpiry > v.plate5YearDueDate
                  ? newRecord.stnk5YearExpiry
                  : v.plate5YearDueDate,
              ...(hasKirUpdate
                ? {
                    kirRequired: newRecord.kirRequired,
                    kirNumber: newRecord.kirRequired ? newRecord.kirNumber : undefined,
                    kirLastTestDate: newRecord.kirRequired ? newRecord.kirLastTestDate : undefined,
                    kirExpiryDate: newRecord.kirRequired ? newRecord.kirExpiryDate : undefined,
                    kirCost: newRecord.kirRequired ? newRecord.kirCost : undefined,
                    kirPhotoDataUrl: newRecord.kirRequired
                      ? newRecord.kirPhotoDataUrl ?? v.kirPhotoDataUrl
                      : undefined,
                    kirPhotoName: newRecord.kirRequired
                      ? newRecord.kirPhotoName ?? v.kirPhotoName
                      : undefined,
                  }
                : {}),
            };
          }),
        }));
      if (ok) {
        notify(
          'success',
          'Jadwal pajak & legal ditambahkan',
          `${newRecord.unitCode} · ${newRecord.plateNumber} (Budget ${newRecord.budgetYear})`
        );
      }
      return ok;
    },
    [actorName, db.vehicles, notify, persist, role]
  );

  const updateTaxRecord = useCallback(
    (record: VehicleTaxRecord): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA atau Developer yang dapat mengubah jadwal pajak & legal.');
        return false;
      }
      const prevTax = (db.taxRecords ?? []).find((t) => t.id === record.id);
      const veh = db.vehicles.find((v) => v.id === record.vehicleId);
      const now = new Date().toISOString();
      const updated: VehicleTaxRecord = {
        ...record,
        unitCode: (veh?.unitCode || record.unitCode).trim().toUpperCase(),
        plateNumber: record.plateNumber.trim().toUpperCase(),
        oldPlateNumber: record.oldPlateNumber?.trim().toUpperCase() || undefined,
        updatedBy: actorName,
        updatedAt: now,
      };
      const changes: string[] = [];
      if (prevTax?.annualTaxDueDate !== updated.annualTaxDueDate) changes.push(`Pajak Thn: ${updated.annualTaxDueDate}`);
      if (prevTax?.stnk5YearExpiry !== updated.stnk5YearExpiry) changes.push(`STNK 5 Thn: ${updated.stnk5YearExpiry}`);
      if (prevTax?.taxBudgetAmount !== updated.taxBudgetAmount) changes.push(`Budget: Rp ${updated.taxBudgetAmount.toLocaleString('id-ID')}`);
      if (
        prevTax?.kirRequired !== updated.kirRequired ||
        prevTax?.kirExpiryDate !== updated.kirExpiryDate ||
        prevTax?.kirNumber !== updated.kirNumber
      ) {
        changes.push(updated.kirRequired ? `KIR s.d. ${updated.kirExpiryDate || '-'}` : 'KIR: Tidak wajib');
      }
      const auditEntry: VehicleAuditLog = {
        id: generateId('VAUD'),
        vehicleId: updated.vehicleId,
        plateNumber: updated.plateNumber,
        brandModel: veh?.brandModel ?? updated.unitCode,
        action: 'Edit Pajak / KIR',
        reason: changes.length > 0 ? changes.join('; ') : `Perubahan jadwal pajak/KIR (${updated.budgetYear})`,
        performedBy: actorName,
        timestamp: now,
      };

      const ok = persist((prev) => {
        const nextTax = (prev.taxRecords ?? []).map((t) => (t.id === updated.id ? updated : t));
        const unitTaxes = nextTax
          .filter((t) => t.vehicleId === updated.vehicleId)
          .sort((a, b) => b.annualTaxDueDate.localeCompare(a.annualTaxDueDate));
        const latestTax = unitTaxes[0];
        const hasKirUpdate = updated.kirRequired !== undefined;
        return {
          ...prev,
          taxRecords: nextTax,
          vehicles: prev.vehicles.map((v) =>
            v.id === updated.vehicleId
              ? {
                  ...v,
                  stnkDueDate: latestTax?.annualTaxDueDate || v.stnkDueDate,
                  plate5YearDueDate: latestTax?.stnk5YearExpiry || v.plate5YearDueDate,
                  ...(hasKirUpdate
                    ? {
                        kirRequired: updated.kirRequired,
                        kirNumber: updated.kirRequired ? updated.kirNumber : undefined,
                        kirLastTestDate: updated.kirRequired ? updated.kirLastTestDate : undefined,
                        kirExpiryDate: updated.kirRequired ? updated.kirExpiryDate : undefined,
                        kirCost: updated.kirRequired ? updated.kirCost : undefined,
                        kirPhotoDataUrl: updated.kirRequired ? updated.kirPhotoDataUrl : undefined,
                        kirPhotoName: updated.kirRequired ? updated.kirPhotoName : undefined,
                        updatedBy: actorName,
                        updatedAt: now,
                      }
                    : {}),
                }
              : v
          ),
          vehicleAuditLogs: [auditEntry, ...(prev.vehicleAuditLogs ?? [])],
        };
      });
      if (ok) {
        notify('success', 'Jadwal pajak & Uji KIR diperbarui', `${updated.unitCode} · ${updated.plateNumber}`);
      }
      return ok;
    },
    [actorName, db.taxRecords, db.vehicles, notify, persist, role]
  );

  const deleteTaxRecord = useCallback(
    (id: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menghapus jadwal pajak & legal.');
        return false;
      }
      const ok = persist((prev) => ({
        ...prev,
        taxRecords: (prev.taxRecords ?? []).filter((t) => t.id !== id),
      }));
      if (ok) notify('success', 'Jadwal pajak & legal dihapus');
      return ok;
    },
    [notify, persist, role]
  );

  // Field Audit CRUD (accessible by field staff, admin, developer)
  const addFieldAudit = useCallback(
    (
      audit: Omit<FieldAuditRecord, 'id' | 'auditCode' | 'createdBy' | 'createdAt'>
    ): boolean => {
      const veh = db.vehicles.find((v) => v.id === audit.vehicleId);
      if (!veh) {
        notify('error', 'Unit tidak ditemukan', 'Pilih kendaraan terlebih dahulu.');
        return false;
      }
      const now = new Date().toISOString();
      let createdCode = '';
      const ok = persist((prev) => {
        const existing = prev.fieldAudits ?? [];
        const maxNum = existing.reduce((max, item) => {
          const match = /AUD-(\d+)/i.exec(item.auditCode);
          return match ? Math.max(max, Number(match[1])) : max;
        }, 0);
        createdCode = `AUD-${String(maxNum + 1).padStart(3, '0')}`;
        const sanitizedPhotos = (audit.photos ?? []).slice(0, 3);
        const newAudit: FieldAuditRecord = {
          ...audit,
          id: generateId('AUD'),
          auditCode: createdCode,
          unitCode: veh.unitCode,
          plateNumber: veh.plateNumber,
          inspectorName: audit.inspectorName.trim() || actorName,
          spareKeyLocation: audit.spareKeyLocation.trim() || 'Brankas HRGA',
          findings: audit.findings.trim(),
          photos: sanitizedPhotos.length > 0 ? sanitizedPhotos : undefined,
          photoDataUrl: sanitizedPhotos[0]?.url ?? audit.photoDataUrl,
          photoName: sanitizedPhotos[0]?.name ?? audit.photoName,
          createdBy: actorName,
          createdAt: now,
        };
        const legacyKeyStatus =
          newAudit.spareKeyState === 'Ada'
            ? 'Tersedia di Lemari HRGA'
            : newAudit.spareKeyState === 'Tidak Ada'
              ? 'Dipinjam'
              : 'Tidak Ada';
        const nextKeyLog: SpareKeyAuditLog = {
          id: generateId('KEY'),
          date: newAudit.date,
          vehicleId: veh.id,
          status: newAudit.spareKeyState,
          storageLocation: newAudit.spareKeyLocation,
          checkedBy: newAudit.inspectorName,
          notes: `[Audit Lapangan ${createdCode}] ${newAudit.findings || `Kondisi fisik: ${newAudit.overallCondition}`}`,
          createdAt: now,
        };
        return {
          ...prev,
          fieldAudits: [newAudit, ...existing],
          spareKeyLogs: [nextKeyLog, ...prev.spareKeyLogs],
          vehicles: prev.vehicles.map((v) =>
            v.id === veh.id
              ? {
                  ...v,
                  lastOdometerKm:
                    newAudit.odometerKm > v.lastOdometerKm ? newAudit.odometerKm : v.lastOdometerKm,
                  spareKeyState: newAudit.spareKeyState,
                  spareKeyStatus: legacyKeyStatus,
                  spareKeyLocation: newAudit.spareKeyLocation,
                  spareKeyLastChecked: newAudit.date,
                  spareKeyCheckedBy: newAudit.inspectorName,
                }
              : v
          ),
        };
      });
      if (ok) {
        notify(
          'success',
          'Audit lapangan tersimpan',
          `${createdCode} · ${veh.unitCode} ${veh.plateNumber} — terhubung ke Control Card Umum.`
        );
      }
      return ok;
    },
    [actorName, db.vehicles, notify, persist]
  );

  const deleteFieldAudit = useCallback(
    (id: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menghapus riwayat audit lapangan.');
        return false;
      }
      const ok = persist((prev) => ({
        ...prev,
        fieldAudits: (prev.fieldAudits ?? []).filter((a) => a.id !== id),
      }));
      if (ok) notify('success', 'Riwayat audit lapangan dihapus');
      return ok;
    },
    [notify, persist, role]
  );

  // Placement locations & mutations CRUD
  const addPlacementLocation = useCallback(
    (loc: Omit<PlacementLocation, 'id'>): PlacementLocation | null => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menambah master lokasi penempatan.');
        return null;
      }
      const cleanName = loc.name.trim();
      if (!cleanName) {
        notify('error', 'Nama lokasi wajib diisi');
        return null;
      }
      const norm = normalizeLocationToken(cleanName);
      const duplicate = (db.placementLocations ?? []).some(
        (existing) => normalizeLocationToken(existing.name) === norm
      );
      if (duplicate) {
        notify('warning', 'Lokasi sudah ada', `"${cleanName}" sudah terdaftar di Master Lokasi Penempatan.`);
        return null;
      }
      const created: PlacementLocation = {
        ...loc,
        id: generateId('PLOC'),
        name: cleanName,
        aliases: Array.from(
          new Set(
            (loc.aliases ?? [])
              .map((a) => a.trim())
              .filter((a) => a.length > 0 && normalizeLocationToken(a) !== norm)
          )
        ),
        address: loc.address?.trim() || undefined,
        isActive: loc.isActive ?? true,
      };
      const ok = persist((prev) => ({
        ...prev,
        placementLocations: [...(prev.placementLocations ?? []), created],
      }));
      if (ok) {
        notify('success', 'Lokasi penempatan ditambahkan', `${created.name} (${created.group})`);
        return created;
      }
      return null;
    },
    [db.placementLocations, notify, persist, role]
  );

  const updatePlacementLocation = useCallback(
    (loc: PlacementLocation): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat mengubah lokasi penempatan.');
        return false;
      }
      const cleanName = loc.name.trim();
      if (!cleanName) {
        notify('error', 'Nama lokasi wajib diisi');
        return false;
      }
      const existing = (db.placementLocations ?? []).find((l) => l.id === loc.id);
      if (!existing) return false;
      const oldNorm = normalizeLocationToken(existing.name);
      const newNorm = normalizeLocationToken(cleanName);
      const updated: PlacementLocation = {
        ...loc,
        name: cleanName,
        aliases: Array.from(
          new Set(
            (loc.aliases ?? [])
              .map((a) => a.trim())
              .filter((a) => a.length > 0 && normalizeLocationToken(a) !== newNorm)
          )
        ),
        address: loc.address?.trim() || undefined,
      };
      const ok = persist((prev) => ({
        ...prev,
        placementLocations: (prev.placementLocations ?? []).map((l) =>
          l.id === updated.id ? updated : l
        ),
        vehicles:
          oldNorm !== newNorm
            ? prev.vehicles.map((v) =>
                normalizeLocationToken(v.assignedUnit) === oldNorm
                  ? { ...v, assignedUnit: cleanName }
                  : v
              )
            : prev.vehicles,
        taxRecords:
          oldNorm !== newNorm
            ? (prev.taxRecords ?? []).map((t) =>
                normalizeLocationToken(t.kitchenLocation) === oldNorm
                  ? { ...t, kitchenLocation: cleanName }
                  : t
              )
            : prev.taxRecords,
      }));
      if (ok) {
        notify('success', 'Lokasi penempatan diperbarui', updated.name);
      }
      return ok;
    },
    [db.placementLocations, notify, persist, role]
  );

  const deletePlacementLocation = useCallback(
    (id: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menghapus lokasi penempatan.');
        return false;
      }
      const target = (db.placementLocations ?? []).find((l) => l.id === id);
      if (!target) return false;
      const targetNorm = normalizeLocationToken(target.name);
      const usedCount = db.vehicles.filter(
        (v) => normalizeLocationToken(v.assignedUnit) === targetNorm
      ).length;
      if (usedCount > 0) {
        notify(
          'warning',
          'Lokasi masih digunakan',
          `${usedCount} unit masih ditempatkan di "${target.name}". Mutasikan unit terlebih dahulu.`
        );
        return false;
      }
      const ok = persist((prev) => ({
        ...prev,
        placementLocations: (prev.placementLocations ?? []).filter((l) => l.id !== id),
      }));
      if (ok) {
        notify('success', 'Lokasi penempatan dihapus', target.name);
      }
      return ok;
    },
    [db.placementLocations, db.vehicles, notify, persist, role]
  );

  const submitPlacementMutation = useCallback(
    (payload: {
      vehicleIds: string[];
      toLocation: string;
      createLocationGroup?: Exclude<PlacementGroup, 'Belum Ditempatkan'>;
      effectiveDate: string;
      reason: string;
      targetStatus: PlacementStatus;
      picName: string;
      notes?: string;
    }): boolean => {
      const uniqueIds = Array.from(new Set(payload.vehicleIds.filter(Boolean)));
      const cleanTo = payload.toLocation.trim();
      const cleanReason = payload.reason.trim();
      const cleanPic = payload.picName.trim();
      if (uniqueIds.length === 0) {
        notify('error', 'Pilih minimal 1 unit', 'Tambahkan kendaraan yang akan dimutasi.');
        return false;
      }
      if (!cleanTo) {
        notify('error', 'Lokasi tujuan wajib diisi');
        return false;
      }
      if (!cleanReason) {
        notify('error', 'Alasan mutasi wajib diisi');
        return false;
      }
      if (!cleanPic) {
        notify('error', 'PIC / Penanggung jawab wajib diisi');
        return false;
      }

      const canAutoApprove = isAdminOrDev(role);
      const now = new Date().toISOString();
      const year = new Date().getFullYear();

      const ok = persist((prev) => {
        const existingLocations = prev.placementLocations ?? [];
        const destNorm = normalizeLocationToken(cleanTo);
        let nextLocations = existingLocations;
        let resolvedToLocation = cleanTo;

        const matchedLoc = existingLocations.find(
          (l) =>
            normalizeLocationToken(l.name) === destNorm ||
            (l.aliases ?? []).some((a) => normalizeLocationToken(a) === destNorm)
        );
        if (matchedLoc) {
          resolvedToLocation = matchedLoc.name;
        } else if (payload.createLocationGroup && canAutoApprove) {
          const newLoc: PlacementLocation = {
            id: generateId('PLOC'),
            name: cleanTo,
            group: payload.createLocationGroup,
            aliases: [],
            isActive: true,
          };
          nextLocations = [...existingLocations, newLoc];
          resolvedToLocation = newLoc.name;
        }

        const existingMutations = prev.placementMutations ?? [];
        const seqBase = existingMutations.length;
        const vehMap = new Map(prev.vehicles.map((v) => [v.id, v]));
        const newMutations: VehiclePlacementMutation[] = [];

        uniqueIds.forEach((vehId, idx) => {
          const veh = vehMap.get(vehId);
          if (!veh) return;
          const seq = String(seqBase + idx + 1).padStart(3, '0');
          newMutations.push({
            id: generateId('PMUT'),
            mutationCode: `MUT-${year}-${seq}`,
            vehicleId: veh.id,
            unitCode: veh.unitCode,
            plateNumber: veh.plateNumber,
            fromLocation: veh.assignedUnit || 'Belum Ditempatkan',
            toLocation: resolvedToLocation,
            effectiveDate: payload.effectiveDate || getTodayIsoDate(),
            reason: cleanReason,
            targetStatus: payload.targetStatus,
            picName: cleanPic,
            notes: payload.notes?.trim() || undefined,
            status: canAutoApprove ? 'Disetujui' : 'Menunggu Verifikasi',
            requestedBy: actorName,
            createdAt: now,
            ...(canAutoApprove ? { approvedBy: actorName, approvedAt: now } : {}),
          });
        });

        const updatedVehicles = canAutoApprove
          ? prev.vehicles.map((v) =>
              uniqueIds.includes(v.id)
                ? {
                    ...v,
                    assignedUnit: resolvedToLocation,
                    placementStartDate: payload.effectiveDate || getTodayIsoDate(),
                    placementStatus: payload.targetStatus,
                    locationNeedsVerification: false,
                    rawImportedLocation: undefined,
                  }
                : v
            )
          : prev.vehicles;

        const updatedTaxRecords = canAutoApprove
          ? (prev.taxRecords ?? []).map((t) =>
              uniqueIds.includes(t.vehicleId)
                ? { ...t, kitchenLocation: resolvedToLocation, updatedAt: now }
                : t
            )
          : prev.taxRecords;

        return {
          ...prev,
          placementLocations: nextLocations,
          placementMutations: [...newMutations, ...existingMutations],
          vehicles: updatedVehicles,
          taxRecords: updatedTaxRecords,
        };
      });

      if (ok) {
        notify(
          canAutoApprove ? 'success' : 'info',
          canAutoApprove ? 'Mutasi penempatan berhasil' : 'Pengajuan mutasi terkirim',
          canAutoApprove
            ? `${uniqueIds.length} unit dipindahkan ke ${cleanTo} (${payload.targetStatus}).`
            : `${uniqueIds.length} unit menunggu verifikasi Admin HRGA untuk pindah ke ${cleanTo}.`
        );
      }
      return ok;
    },
    [actorName, notify, persist, role]
  );

  const approvePlacementMutation = useCallback(
    (id: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menyetujui mutasi penempatan.');
        return false;
      }
      const target = (db.placementMutations ?? []).find((m) => m.id === id);
      if (!target) return false;
      if (target.status !== 'Menunggu Verifikasi') {
        notify('info', 'Status sudah diproses', `Mutasi ${target.mutationCode} sudah berstatus ${target.status}.`);
        return false;
      }
      const now = new Date().toISOString();
      const ok = persist((prev) => ({
        ...prev,
        placementMutations: (prev.placementMutations ?? []).map((m) =>
          m.id === id
            ? {
                ...m,
                status: 'Disetujui',
                approvedBy: actorName,
                approvedAt: now,
                rejectionReason: undefined,
              }
            : m
        ),
        vehicles: prev.vehicles.map((v) =>
          v.id === target.vehicleId
            ? {
                ...v,
                assignedUnit: target.toLocation,
                placementStartDate: target.effectiveDate,
                placementStatus: target.targetStatus,
                locationNeedsVerification: false,
                rawImportedLocation: undefined,
              }
            : v
        ),
        taxRecords: (prev.taxRecords ?? []).map((t) =>
          t.vehicleId === target.vehicleId
            ? { ...t, kitchenLocation: target.toLocation, updatedAt: now }
            : t
        ),
      }));
      if (ok) {
        notify(
          'success',
          'Mutasi disetujui',
          `${target.unitCode} (${target.plateNumber}) dipindahkan ke ${target.toLocation}.`
        );
      }
      return ok;
    },
    [actorName, db.placementMutations, notify, persist, role]
  );

  const rejectPlacementMutation = useCallback(
    (id: string, reason: string): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menolak mutasi penempatan.');
        return false;
      }
      const target = (db.placementMutations ?? []).find((m) => m.id === id);
      if (!target) return false;
      if (target.status !== 'Menunggu Verifikasi') return false;
      const now = new Date().toISOString();
      const cleanReason = reason.trim() || 'Ditolak oleh Admin HRGA.';
      const ok = persist((prev) => ({
        ...prev,
        placementMutations: (prev.placementMutations ?? []).map((m) =>
          m.id === id
            ? {
                ...m,
                status: 'Ditolak',
                approvedBy: actorName,
                approvedAt: now,
                rejectionReason: cleanReason,
              }
            : m
        ),
      }));
      if (ok) {
        notify('info', 'Mutasi ditolak', `${target.mutationCode} · ${cleanReason}`);
      }
      return ok;
    },
    [actorName, db.placementMutations, notify, persist, role]
  );

  const verifyVehicleLocation = useCallback(
    (vehicleId: string, canonicalLocation: string, status?: PlacementStatus): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat memverifikasi lokasi unit.');
        return false;
      }
      const target = db.vehicles.find((v) => v.id === vehicleId);
      if (!target) return false;
      const cleanLoc = canonicalLocation.trim();
      if (!cleanLoc) {
        notify('error', 'Lokasi penempatan wajib dipilih');
        return false;
      }
      const now = new Date().toISOString();
      const today = getTodayIsoDate();
      const nextStatus: PlacementStatus = status ?? target.placementStatus ?? 'Aktif';
      const oldLoc = target.assignedUnit || target.rawImportedLocation || 'Belum Ditempatkan';
      const changedLocation = normalizeLocationToken(oldLoc) !== normalizeLocationToken(cleanLoc);

      const ok = persist((prev) => {
        const existingMutations = prev.placementMutations ?? [];
        const newMutations = changedLocation
          ? [
              {
                id: generateId('PMUT'),
                mutationCode: `MUT-${new Date().getFullYear()}-${String(existingMutations.length + 1).padStart(3, '0')}`,
                vehicleId: target.id,
                unitCode: target.unitCode,
                plateNumber: target.plateNumber,
                fromLocation: oldLoc,
                toLocation: cleanLoc,
                effectiveDate: today,
                reason: 'Verifikasi / Harmonisasi Lokasi',
                targetStatus: nextStatus,
                picName: actorName,
                notes: target.rawImportedLocation
                  ? `Teks mentah import: "${target.rawImportedLocation}"`
                  : undefined,
                status: 'Disetujui' as const,
                requestedBy: actorName,
                createdAt: now,
                approvedBy: actorName,
                approvedAt: now,
              },
              ...existingMutations,
            ]
          : existingMutations;

        return {
          ...prev,
          vehicles: prev.vehicles.map((v) =>
            v.id === vehicleId
              ? {
                  ...v,
                  assignedUnit: cleanLoc,
                  placementStartDate: changedLocation ? today : (v.placementStartDate || today),
                  placementStatus: nextStatus,
                  locationNeedsVerification: false,
                  rawImportedLocation: undefined,
                }
              : v
          ),
          taxRecords: (prev.taxRecords ?? []).map((t) =>
            t.vehicleId === vehicleId
              ? { ...t, kitchenLocation: cleanLoc, updatedAt: now }
              : t
          ),
          placementMutations: newMutations,
        };
      });

      if (ok) {
        notify(
          'success',
          'Lokasi unit diverifikasi',
          `${target.unitCode} (${target.plateNumber}) → ${cleanLoc}`
        );
      }
      return ok;
    },
    [actorName, db.vehicles, notify, persist, role]
  );

  // Fleet log CRUD
  const addFleetLog = useCallback(
    (log: Omit<FleetLog, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>): boolean => {
      const now = new Date().toISOString();
      const veh = db.vehicles.find((v) => v.id === log.vehicleId);
      const requestedDocStatus: ServiceDocumentStatus =
        log.documentStatus ??
        (log.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana');
      const documentStatus: ServiceDocumentStatus =
        role === 'field' ? 'PP Rencana' : requestedDocStatus;
      let status: TicketStatus =
        role === 'field' && log.status === 'Selesai / Disetujui'
          ? 'Menunggu Verifikasi'
          : log.status;
      if (documentStatus === 'Selesai (PP & History)' && isAdminOrDev(role)) {
        status = 'Selesai / Disetujui';
      }
      const cleanItems = (log.serviceItems ?? []).filter((it) => it.name.trim().length > 0);
      const hasItems = cleanItems.length > 0;
      const derivedWorkDesc = hasItems
        ? cleanItems.map((i) => `${i.name.trim()} (${i.qty} ${i.unit})`).join(', ')
        : undefined;
      const derivedBrands = hasItems
        ? Array.from(
            new Set(cleanItems.map((i) => i.brandType?.trim()).filter((b): b is string => Boolean(b)))
          ).join(', ')
        : undefined;
      const derivedQty = hasItems
        ? cleanItems.reduce((sum, i) => sum + (Number.isFinite(i.qty) && i.qty > 0 ? i.qty : 0), 0)
        : undefined;

      const newLog: FleetLog = {
        ...log,
        unitCode: log.unitCode || veh?.unitCode,
        plateNumber: log.plateNumber || veh?.plateNumber,
        workDescription: log.workDescription?.trim() || derivedWorkDesc || log.notes,
        qty: hasItems ? derivedQty || cleanItems.length : log.qty,
        partBrandType: log.partBrandType?.trim() || derivedBrands || undefined,
        serviceItems: hasItems ? cleanItems : undefined,
        additionalCost: log.additionalCost ? Math.round(log.additionalCost) : undefined,
        useManualTotal: log.useManualTotal || undefined,
        documentStatus,
        status,
        id: generateId('FLG'),
        createdBy: actorName,
        createdAt: now,
        updatedAt: now,
        ...(status === 'Selesai / Disetujui' ? { approvedBy: actorName, approvedAt: now } : {}),
      };
      const ok = persist((prev) => ({
        ...prev,
        fleetLogs: [newLog, ...prev.fleetLogs],
        vehicles: prev.vehicles.map((v) =>
          v.id === newLog.vehicleId && newLog.odometerKm > v.lastOdometerKm
            ? { ...v, lastOdometerKm: newLog.odometerKm }
            : v
        ),
      }));
      if (ok) {
        notify(
          'success',
          'Catatan armada tersimpan',
          `${newLog.recordType} · ${newLog.documentStatus ?? newLog.status}`
        );
      }
      return ok;
    },
    [actorName, db.vehicles, notify, persist, role]
  );

  const updateFleetLog = useCallback(
    (log: FleetLog): boolean => {
      const existing = db.fleetLogs.find((item) => item.id === log.id);
      const isServiceTx =
        (existing ? existing.recordType : log.recordType) !== 'Inspeksi Rutin';
      if (isServiceTx && !isDeveloper(role)) {
        notify(
          'error',
          'Akses ditolak',
          'Hanya role Developer yang diizinkan mengedit transaksi servis.'
        );
        return false;
      }
      if (existing) {
        const perm = hrgaService.canEditRecord(existing.status, role);
        if (!perm.allowed) {
          notify('warning', 'Data terkunci', perm.reason);
          return false;
        }
      }
      const now = new Date().toISOString();
      const documentStatus: ServiceDocumentStatus =
        log.documentStatus ??
        (log.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana');
      const cleanItems = (log.serviceItems ?? []).filter((it) => it.name.trim().length > 0);
      const hasItems = cleanItems.length > 0;
      const updated: FleetLog = {
        ...log,
        serviceItems: hasItems ? cleanItems : undefined,
        additionalCost: log.additionalCost ? Math.round(log.additionalCost) : undefined,
        useManualTotal: log.useManualTotal || undefined,
        documentStatus,
        updatedAt: now,
        updatedBy: actorName,
        ...(documentStatus === 'Selesai (PP & History)' && !log.approvedBy
          ? { approvedBy: actorName, approvedAt: now }
          : {}),
      };
      const ok = persist((prev) => ({
        ...prev,
        fleetLogs: prev.fleetLogs.map((l) => (l.id === updated.id ? updated : l)),
      }));
      if (ok) {
        saveFleetLogItemsEntry(updated.id, {
          serviceItems: updated.serviceItems,
          additionalCost: updated.additionalCost,
          useManualTotal: updated.useManualTotal,
        });
        notify('success', 'Transaksi servis diperbarui', 'Data dan rekap biaya unit telah diperbarui.');
      }
      return ok;
    },
    [actorName, db.fleetLogs, notify, persist, role]
  );

  const updateFleetLogStatus = useCallback(
    (id: string, status: TicketStatus): boolean => {
      const target = db.fleetLogs.find((l) => l.id === id);
      if (!target) return false;
      const perm = hrgaService.canEditRecord(target.status, role);
      if (!perm.allowed) {
        notify('warning', 'Perubahan ditolak', perm.reason);
        return false;
      }
      if (status === 'Selesai / Disetujui' && !isAdminOrDev(role)) {
        notify(
          'warning',
          'Perlu persetujuan Admin',
          'Hanya Admin / Manajer HRGA yang dapat menyetujui status Selesai / Disetujui.'
        );
        return false;
      }
      const now = new Date().toISOString();
      const documentStatus: ServiceDocumentStatus =
        status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana';
      const ok = persist((prev) => ({
        ...prev,
        fleetLogs: prev.fleetLogs.map((l) =>
          l.id === id
            ? {
                ...l,
                status,
                documentStatus,
                updatedAt: now,
                updatedBy: actorName,
                ...(status === 'Selesai / Disetujui'
                  ? { approvedBy: actorName, approvedAt: now }
                  : { approvedBy: undefined, approvedAt: undefined }),
              }
            : l
        ),
      }));
      if (ok) notify('success', 'Status diperbarui', `Menjadi "${status}" (${documentStatus})`);
      return ok;
    },
    [actorName, db.fleetLogs, notify, persist, role]
  );

  const updateFleetLogDocumentStatus = useCallback(
    (id: string, documentStatus: ServiceDocumentStatus): boolean => {
      if (!isAdminOrDev(role)) {
        notify(
          'warning',
          'Akses terbatas',
          'Hanya Admin / Manajer HRGA yang dapat mengubah status dokumen PP.'
        );
        return false;
      }
      const target = db.fleetLogs.find((l) => l.id === id);
      if (!target) return false;
      const now = new Date().toISOString();
      const nextStatus: TicketStatus =
        documentStatus === 'Selesai (PP & History)' ? 'Selesai / Disetujui' : 'Menunggu Verifikasi';
      const ok = persist((prev) => ({
        ...prev,
        fleetLogs: prev.fleetLogs.map((l) =>
          l.id === id
            ? {
                ...l,
                documentStatus,
                status: nextStatus,
                updatedAt: now,
                updatedBy: actorName,
                ...(documentStatus === 'Selesai (PP & History)'
                  ? { approvedBy: actorName, approvedAt: now }
                  : { approvedBy: undefined, approvedAt: undefined }),
              }
            : l
        ),
      }));
      if (ok) notify('success', 'Status dokumen diperbarui', `Menjadi "${documentStatus}"`);
      return ok;
    },
    [actorName, db.fleetLogs, notify, persist, role]
  );

  const deleteFleetLog = useCallback(
    (id: string): boolean => {
      const target = db.fleetLogs.find((l) => l.id === id);
      if (!target) return false;
      if (target.recordType !== 'Inspeksi Rutin' && !isDeveloper(role)) {
        notify(
          'error',
          'Akses ditolak',
          'Hanya role Developer yang diizinkan menghapus transaksi servis.'
        );
        return false;
      }
      const perm = hrgaService.canDeleteRecord(target.status, role);
      if (!perm.allowed) {
        notify('error', 'Penghapusan dikunci', perm.reason);
        return false;
      }
      const ok = persist((prev) => ({
        ...prev,
        fleetLogs: prev.fleetLogs.filter((l) => l.id !== id),
      }));
      if (ok) {
        deleteFleetLogItemsEntry(id);
        notify('success', 'Catatan armada dihapus', 'Cache lokal dan rekap biaya unit telah diperbarui.');
      }
      return ok;
    },
    [db.fleetLogs, notify, persist, role]
  );

  // Vehicle Loans CRUD
  const addVehicleLoan = useCallback(
    (
      loan: Omit<VehicleLoan, 'id' | 'loanCode' | 'status' | 'createdBy' | 'createdAt' | 'updatedAt'>
    ): boolean => {
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const seq = String(db.vehicleLoans.length + 1).padStart(3, '0');
      const newLoan: VehicleLoan = {
        ...loan,
        id: generateId('LON'),
        loanCode: `PMJ-${year}-${seq}`,
        status: 'Aktif',
        createdBy: actorName,
        createdAt: now,
        updatedAt: now,
      };
      const veh = db.vehicles.find((v) => v.id === loan.vehicleId);
      const ok = persist((prev) => ({
        ...prev,
        vehicleLoans: [newLoan, ...prev.vehicleLoans],
        vehicles: prev.vehicles.map((v) =>
          v.id === loan.vehicleId
            ? {
                ...v,
                availabilityStatus: 'Sedang Dipinjam',
                lastOdometerKm: Math.max(v.lastOdometerKm, loan.startKm),
              }
            : v
        ),
      }));
      if (ok) {
        notify(
          'success',
          'Peminjaman unit dicatat',
          `${newLoan.loanCode} · ${veh?.plateNumber ?? ''} kini berstatus Sedang Dipinjam.`
        );
      }
      return ok;
    },
    [actorName, db.vehicleLoans.length, db.vehicles, notify, persist]
  );

  const completeVehicleLoan = useCallback(
    (
      loanId: string,
      payload: {
        returnDateTime: string;
        endKm: number;
        returnCondition: 'Baik' | 'Ada Kendala Ringan' | 'Rusak / Perlu Servis';
        returnNotes?: string;
        returnPhotoDataUrl?: string;
        returnPhotoName?: string;
        nextVehicleStatus: VehicleAvailabilityStatus;
      }
    ): boolean => {
      const target = db.vehicleLoans.find((l) => l.id === loanId);
      if (!target) return false;
      if (payload.endKm < target.startKm) {
        notify('error', 'Validasi KM gagal', 'KM akhir tidak boleh lebih kecil dari KM awal.');
        return false;
      }
      const distanceKm = payload.endKm - target.startKm;
      const now = new Date().toISOString();
      const ok = persist((prev) => ({
        ...prev,
        vehicleLoans: prev.vehicleLoans.map((l) =>
          l.id === loanId
            ? {
                ...l,
                returnDateTime: payload.returnDateTime,
                endKm: payload.endKm,
                distanceKm,
                returnCondition: payload.returnCondition,
                returnNotes: payload.returnNotes,
                returnPhotoDataUrl: payload.returnPhotoDataUrl,
                returnPhotoName: payload.returnPhotoName,
                status: 'Selesai',
                returnedBy: actorName,
                updatedAt: now,
              }
            : l
        ),
        vehicles: prev.vehicles.map((v) =>
          v.id === target.vehicleId
            ? {
                ...v,
                availabilityStatus: payload.nextVehicleStatus,
                lastOdometerKm: Math.max(v.lastOdometerKm, payload.endKm),
              }
            : v
        ),
      }));
      if (ok) {
        notify(
          'success',
          'Pengembalian unit selesai',
          `${target.loanCode} · Jarak tempuh ${distanceKm.toLocaleString('id-ID')} km. Status unit: ${payload.nextVehicleStatus}.`
        );
      }
      return ok;
    },
    [actorName, db.vehicleLoans, notify, persist]
  );

  const deleteVehicleLoan = useCallback(
    (loanId: string): boolean => {
      const target = db.vehicleLoans.find((l) => l.id === loanId);
      if (!target) return false;
      if (target.status === 'Selesai' && role === 'field') {
        notify('error', 'Penghapusan dikunci', 'Riwayat peminjaman selesai hanya dapat dihapus oleh Admin HRGA.');
        return false;
      }
      const ok = persist((prev) => ({
        ...prev,
        vehicleLoans: prev.vehicleLoans.filter((l) => l.id !== loanId),
        vehicles:
          target.status === 'Aktif'
            ? prev.vehicles.map((v) =>
                v.id === target.vehicleId ? { ...v, availabilityStatus: 'Tersedia di Garasi' } : v
              )
            : prev.vehicles,
      }));
      if (ok) notify('success', 'Log peminjaman dihapus', target.loanCode);
      return ok;
    },
    [db.vehicleLoans, notify, persist, role]
  );

  // Spare key audit
  const recordSpareKeyAudit = useCallback(
    (items: SpareKeyBatchItem[], date = getTodayIsoDate()): boolean => {
      if (items.length === 0) return false;
      const nowIso = new Date().toISOString();
      const newLogs: SpareKeyAuditLog[] = items.map((item) => ({
        id: generateId('KEY'),
        date,
        vehicleId: item.vehicleId,
        status: item.status,
        storageLocation: item.storageLocation.trim() || 'Brankas HRGA',
        checkedBy: actorName,
        notes: item.notes.trim() || '-',
        createdAt: nowIso,
      }));
      const itemMap = new Map(items.map((i) => [i.vehicleId, i]));

      const ok = persist((prev) => ({
        ...prev,
        spareKeyLogs: [...newLogs, ...prev.spareKeyLogs],
        vehicles: prev.vehicles.map((v) => {
          const upd = itemMap.get(v.id);
          if (!upd) return v;
          return {
            ...v,
            spareKeyState: upd.status,
            spareKeyStatus: stateToLegacySpareKeyStatus(upd.status),
            spareKeyLocation: upd.storageLocation.trim() || v.spareKeyLocation,
            spareKeyLastChecked: date,
            spareKeyCheckedBy: actorName,
          };
        }),
      }));

      if (ok) {
        const missingCount = items.filter((i) => i.status !== 'Ada').length;
        notify(
          missingCount > 0 ? 'warning' : 'success',
          'Audit kunci cadangan tersimpan',
          `${items.length} unit diperiksa${missingCount > 0 ? `, ${missingCount} unit berstatus Tidak Ada / Hilang.` : '.'}`
        );
      }
      return ok;
    },
    [actorName, notify, persist]
  );

  // Location & Category CRUD
  const addLocation = useCallback(
    (loc: Omit<BuildingLocation, 'id'>) => {
      const next: BuildingLocation = { ...loc, id: generateId('LOC') };
      if (persist((prev) => ({ ...prev, locations: [...prev.locations, next] }))) {
        notify('success', 'Lokasi gedung ditambahkan', next.name);
      }
    },
    [notify, persist]
  );

  const updateLocation = useCallback(
    (loc: BuildingLocation): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA atau Developer yang dapat mengubah master bangunan.');
        return false;
      }
      const trimmedName = loc.name.trim();
      if (!trimmedName) {
        notify('warning', 'Validasi gagal', 'Nama gedung / lokasi wajib diisi.');
        return false;
      }
      const now = new Date().toISOString();
      const updated: BuildingLocation = {
        ...loc,
        name: trimmedName,
        address: loc.address.trim(),
        areas: loc.areas.map((a) => a.trim()).filter(Boolean),
        notes: loc.notes?.trim() || undefined,
        conditionStatus: loc.conditionStatus ?? 'Baik',
        updatedBy: actorName,
        updatedAt: now,
      };
      const auditEntry: VehicleAuditLog = {
        id: generateId('VAUD'),
        vehicleId: updated.id,
        plateNumber: 'GDG',
        brandModel: updated.name,
        action: 'Edit Bangunan',
        reason: `Status: ${updated.conditionStatus}; Area: ${updated.areas.length} ruangan`,
        performedBy: actorName,
        timestamp: now,
      };
      const ok = persist((prev) => ({
        ...prev,
        locations: prev.locations.map((l) => (l.id === updated.id ? updated : l)),
        vehicleAuditLogs: [auditEntry, ...(prev.vehicleAuditLogs ?? [])],
      }));
      if (ok) {
        notify('success', 'Master bangunan diperbarui', updated.name);
      }
      return ok;
    },
    [actorName, notify, persist, role]
  );

  const deleteLocation = useCallback(
    (id: string) => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menghapus lokasi.');
        return;
      }
      if (persist((prev) => ({ ...prev, locations: prev.locations.filter((l) => l.id !== id) }))) {
        notify('success', 'Lokasi gedung dihapus');
      }
    },
    [notify, persist, role]
  );

  const addCategory = useCallback(
    (cat: Omit<AssetCategory, 'id'>) => {
      const next: AssetCategory = { ...cat, id: generateId('CAT') };
      if (persist((prev) => ({ ...prev, categories: [...prev.categories, next] }))) {
        notify('success', 'Kategori perbaikan ditambahkan', next.name);
      }
    },
    [notify, persist]
  );

  const updateCategory = useCallback(
    (cat: AssetCategory): boolean => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA atau Developer yang dapat mengubah kategori fasilitas.');
        return false;
      }
      const trimmedName = cat.name.trim();
      if (!trimmedName) {
        notify('warning', 'Validasi gagal', 'Nama kategori wajib diisi.');
        return false;
      }
      const now = new Date().toISOString();
      const updated: AssetCategory = {
        ...cat,
        name: trimmedName,
        description: cat.description.trim(),
        updatedBy: actorName,
        updatedAt: now,
      };
      const ok = persist((prev) => ({
        ...prev,
        categories: prev.categories.map((c) => (c.id === updated.id ? updated : c)),
      }));
      if (ok) {
        notify('success', 'Kategori fasilitas diperbarui', updated.name);
      }
      return ok;
    },
    [actorName, notify, persist, role]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Hanya Admin HRGA yang dapat menghapus kategori.');
        return;
      }
      if (persist((prev) => ({ ...prev, categories: prev.categories.filter((c) => c.id !== id) }))) {
        notify('success', 'Kategori dihapus');
      }
    },
    [notify, persist, role]
  );

  // Building ticket CRUD
  const addBuildingTicket = useCallback(
    (
      ticket: Omit<BuildingTicket, 'id' | 'ticketCode' | 'createdAt' | 'updatedAt' | 'reportedBy'>
    ): boolean => {
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const seq = String(db.buildingTickets.length + 15).padStart(3, '0');
      const status: TicketStatus =
        role === 'field' && ticket.status === 'Selesai / Disetujui'
          ? 'Menunggu Verifikasi'
          : ticket.status;
      const newTicket: BuildingTicket = {
        ...ticket,
        status,
        id: generateId('BLD'),
        ticketCode: `BLD-${year}-${seq}`,
        reportedBy: actorName,
        createdAt: now,
        updatedAt: now,
        ...(status === 'Selesai / Disetujui' ? { approvedBy: actorName, approvedAt: now } : {}),
      };
      const ok = persist((prev) => ({
        ...prev,
        buildingTickets: [newTicket, ...prev.buildingTickets],
      }));
      if (ok) {
        notify('success', 'Laporan kerusakan dibuat', `${newTicket.ticketCode} · ${newTicket.title}`);
      }
      return ok;
    },
    [actorName, db.buildingTickets.length, notify, persist, role]
  );

  const updateBuildingTicket = useCallback(
    (ticket: BuildingTicket): boolean => {
      const existing = db.buildingTickets.find((t) => t.id === ticket.id);
      if (existing) {
        const perm = hrgaService.canEditRecord(existing.status, role);
        if (!perm.allowed) {
          notify('warning', 'Tiket terkunci', perm.reason);
          return false;
        }
      }
      const now = new Date().toISOString();
      const nextStatus: TicketStatus =
        role === 'field' && ticket.status === 'Selesai / Disetujui'
          ? 'Menunggu Verifikasi'
          : ticket.status;
      const updated: BuildingTicket = {
        ...ticket,
        status: nextStatus,
        updatedAt: now,
        updatedBy: actorName,
        ...(nextStatus === 'Selesai / Disetujui' && !ticket.approvedBy
          ? { approvedBy: actorName, approvedAt: now }
          : {}),
      };
      const ok = persist((prev) => ({
        ...prev,
        buildingTickets: prev.buildingTickets.map((t) => (t.id === updated.id ? updated : t)),
      }));
      if (ok) notify('success', 'Tiket perbaikan diperbarui', updated.ticketCode);
      return ok;
    },
    [actorName, db.buildingTickets, notify, persist, role]
  );

  const updateBuildingTicketStatus = useCallback(
    (id: string, status: TicketStatus, resolutionNotes?: string): boolean => {
      const target = db.buildingTickets.find((t) => t.id === id);
      if (!target) return false;
      const perm = hrgaService.canEditRecord(target.status, role);
      if (!perm.allowed) {
        notify('warning', 'Tiket terkunci', perm.reason);
        return false;
      }
      if (status === 'Selesai / Disetujui' && !isAdminOrDev(role)) {
        notify(
          'warning',
          'Perlu persetujuan Admin',
          'Staf lapangan hanya dapat mengubah status hingga "Menunggu Verifikasi".'
        );
        return false;
      }
      const now = new Date().toISOString();
      const ok = persist((prev) => ({
        ...prev,
        buildingTickets: prev.buildingTickets.map((t) =>
          t.id === id
            ? {
                ...t,
                status,
                resolutionNotes: resolutionNotes ?? t.resolutionNotes,
                updatedAt: now,
                updatedBy: actorName,
                ...(status === 'Selesai / Disetujui'
                  ? { approvedBy: actorName, approvedAt: now }
                  : { approvedBy: undefined, approvedAt: undefined }),
              }
            : t
        ),
      }));
      if (ok) notify('success', 'Status tiket diperbarui', `${target.ticketCode} -> ${status}`);
      return ok;
    },
    [actorName, db.buildingTickets, notify, persist, role]
  );

  const deleteBuildingTicket = useCallback(
    (id: string): boolean => {
      const target = db.buildingTickets.find((t) => t.id === id);
      if (!target) return false;
      const perm = hrgaService.canDeleteRecord(target.status, role);
      if (!perm.allowed) {
        notify('error', 'Penghapusan dikunci', perm.reason);
        return false;
      }
      const ok = persist((prev) => ({
        ...prev,
        buildingTickets: prev.buildingTickets.filter((t) => t.id !== id),
      }));
      if (ok) notify('success', 'Tiket perbaikan dihapus', target.ticketCode);
      return ok;
    },
    [db.buildingTickets, notify, persist, role]
  );

  // Import Excel/CSV
  const commitImport = useCallback(
    async (
      datasetType: ImportDatasetType,
      rows: ParsedImportRow[],
      duplicatePolicy: DuplicatePolicy,
      meta?: { fileName: string; datasetLabel: string; unmappedColumns: string[] }
    ): Promise<ImportCommitResult | null> => {
      if (!isAdminOrDev(role)) {
        notify('warning', 'Akses terbatas', 'Import database hanya tersedia pada Mode Admin HRGA.');
        return null;
      }

      const emitImportToast = (s: ImportApplySummary) => {
        if (s.inserted + s.updated > 0 && s.errors === 0) {
          notify(
            'success',
            'Import data selesai',
            `Berhasil menambahkan ${s.inserted} data, memperbarui ${s.updated}, melewati ${s.skipped}.`
          );
        } else if (s.inserted + s.updated > 0 && s.errors > 0) {
          notify(
            'warning',
            'Import selesai sebagian',
            `+${s.inserted} baru, ~${s.updated} diperbarui, ${s.skipped} dilewati, dan ${s.errors} baris diisolasi ke Exception Report tanpa membatalkan baris valid.`
          );
        } else if (s.errors > 0) {
          notify(
            'error',
            'Tidak ada baris tersimpan',
            `${s.errors} baris gagal/bentrok dan dicatat di Exception Report.`
          );
        } else {
          notify(
            'info',
            'Tidak ada perubahan baru',
            `${s.skipped} baris dilewati sesuai kebijakan duplikat.`
          );
        }
      };

      // Local sandbox mode
      if (!isCloudMode) {
        let result: ImportCommitResult | null = null;
        const ok = persist((prev) => {
          const res = applyImportRows(prev, datasetType, rows, duplicatePolicy, actorName);
          result = { summary: res.summary, exceptionRows: res.exceptionRows };
          const auditEntry: ImportAuditLog = {
            id: generateId('IMP'),
            timestamp: new Date().toISOString(),
            datasetType,
            datasetLabel: meta?.datasetLabel ?? datasetType,
            fileName: meta?.fileName ?? 'file-import',
            inserted: res.summary.inserted,
            updated: res.summary.updated,
            skipped: res.summary.skipped,
            errors: res.summary.errors,
            unmappedColumns: meta?.unmappedColumns ?? [],
            importedBy: actorName,
          };
          return {
            ...res.nextDb,
            importLogs: [auditEntry, ...(prev.importLogs ?? [])].slice(0, 100),
          };
        });
        if (ok && result) {
          emitImportToast((result as ImportCommitResult).summary);
        }
        return result;
      }

      // Supabase Cloud mode
      if (!session?.user) {
        notify('error', 'Belum login', 'Silakan masuk terlebih dahulu sebelum melakukan import.');
        return null;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        notify(
          'error',
          'Tidak Ada Koneksi Internet',
          'Import dibatalkan agar data lokal tetap konsisten dengan Supabase Cloud.'
        );
        return null;
      }

      inFlightSyncCountRef.current += 1;
      setIsSyncing(true);
      try {
        // Wait for any earlier queued syncs so snapshot is consistent
        await syncQueueRef.current;

        if (datasetType === 'vehicles') {
          const freshVehicles = await hrgaService.fetchCloudVehiclesFresh();
          const baseSnapshot: HrgaDatabase = {
            ...dbRef.current,
            vehicles: freshVehicles,
          };
          const res = applyImportRows(
            baseSnapshot,
            'vehicles',
            rows,
            duplicatePolicy,
            actorName
          );

          const cloudRes =
            res.vehicleChanges.length > 0
              ? await hrgaService.commitCloudVehicleImport(res.vehicleChanges, duplicatePolicy)
              : {
                  insertedVehicles: [] as Vehicle[],
                  updatedVehicles: [] as Vehicle[],
                  skippedRows: [] as Array<{ rowNumber: number; raw: Record<string, unknown>; reason: string }>,
                  failedRows: [] as Array<{ rowNumber: number; raw: Record<string, unknown>; reason: string }>,
                };

          const allExceptions: ImportExceptionRow[] = [
            ...res.exceptionRows,
            ...cloudRes.skippedRows.map((r) => ({
              rowNumber: r.rowNumber,
              status: 'duplicate' as const,
              reason: r.reason,
              raw: r.raw,
            })),
            ...cloudRes.failedRows.map((r) => ({
              rowNumber: r.rowNumber,
              status: 'error' as const,
              reason: r.reason,
              raw: r.raw,
            })),
          ].sort((a, b) => a.rowNumber - b.rowNumber);

          const finalSummary: ImportApplySummary = {
            inserted: cloudRes.insertedVehicles.length,
            updated: cloudRes.updatedVehicles.length,
            skipped: res.summary.skipped + cloudRes.skippedRows.length,
            errors: res.summary.errors + cloudRes.failedRows.length,
          };

          // Merge committed changes into live vehicles while preserving all relations
          const vehicleMap = new Map(freshVehicles.map((v) => [v.id, v]));
          for (const v of cloudRes.updatedVehicles) vehicleMap.set(v.id, v);
          for (const v of cloudRes.insertedVehicles) vehicleMap.set(v.id, v);
          const committedVehicles = Array.from(vehicleMap.values()).sort((a, b) =>
            (a.unitCode || '').localeCompare(b.unitCode || '')
          );

          // Record import audit log ONLY AFTER Supabase commit succeeded
          const auditEntry: ImportAuditLog = {
            id: generateId('IMP'),
            timestamp: new Date().toISOString(),
            datasetType,
            datasetLabel: meta?.datasetLabel ?? datasetType,
            fileName: meta?.fileName ?? 'file-import',
            inserted: finalSummary.inserted,
            updated: finalSummary.updated,
            skipped: finalSummary.skipped,
            errors: finalSummary.errors,
            unmappedColumns: meta?.unmappedColumns ?? [],
            importedBy: actorName,
          };

          let auditSaved = false;
          if (finalSummary.inserted + finalSummary.updated > 0) {
            try {
              await hrgaService.appendCloudImportAuditLog(auditEntry);
              auditSaved = true;
            } catch {
              auditSaved = false;
            }
          }

          const nextState: HrgaDatabase = {
            ...dbRef.current,
            vehicles: committedVehicles,
            importLogs: auditSaved
              ? [auditEntry, ...(dbRef.current.importLogs ?? [])].slice(0, 100)
              : dbRef.current.importLogs ?? [],
          };
          dbRef.current = nextState;
          setDb(nextState);
          setCloudError(null);
          emitImportToast(finalSummary);
          return { summary: finalSummary, exceptionRows: allExceptions };
        }

        // Other datasets: sync data FIRST, then append import audit log ONLY on success
        const prevSnapshot = dbRef.current;
        const res = applyImportRows(prevSnapshot, datasetType, rows, duplicatePolicy, actorName);
        await hrgaService.syncCloudDiff(prevSnapshot, res.nextDb, actorName);

        const auditEntry: ImportAuditLog = {
          id: generateId('IMP'),
          timestamp: new Date().toISOString(),
          datasetType,
          datasetLabel: meta?.datasetLabel ?? datasetType,
          fileName: meta?.fileName ?? 'file-import',
          inserted: res.summary.inserted,
          updated: res.summary.updated,
          skipped: res.summary.skipped,
          errors: res.summary.errors,
          unmappedColumns: meta?.unmappedColumns ?? [],
          importedBy: actorName,
        };
        let auditSaved = false;
        if (res.summary.inserted + res.summary.updated > 0) {
          try {
            await hrgaService.appendCloudImportAuditLog(auditEntry);
            auditSaved = true;
          } catch {
            auditSaved = false;
          }
        }
        const nextState: HrgaDatabase = {
          ...res.nextDb,
          importLogs: auditSaved
            ? [auditEntry, ...(prevSnapshot.importLogs ?? [])].slice(0, 100)
            : prevSnapshot.importLogs ?? [],
        };
        dbRef.current = nextState;
        setDb(nextState);
        setCloudError(null);
        emitImportToast(res.summary);
        return { summary: res.summary, exceptionRows: res.exceptionRows };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan import ke Supabase Cloud.';
        setCloudError(message);
        notify('error', 'Import Gagal', message);
        return null;
      } finally {
        inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
        if (inFlightSyncCountRef.current === 0) {
          setIsSyncing(false);
        }
      }
    },
    [actorName, isCloudMode, notify, persist, role, session?.user]
  );

  const appendSystemAuditLog = useCallback(
    (
      action: SystemAuditLog['action'],
      details: string,
      actorOverride?: AuthSession | null
    ) => {
      const actor = actorOverride ?? activeDevSession;
      if (!actor || actor.user.role !== 'developer') return;
      const entry: SystemAuditLog = {
        id: generateId('SAUD'),
        timestamp: new Date().toISOString(),
        action,
        details,
        status: 'success',
        performedBy: formatActorIdentity(actor.user),
        performedRole: 'DEVELOPER',
      };
      persist((prev) => ({
        ...prev,
        systemAuditLogs: [entry, ...(prev.systemAuditLogs ?? [])].slice(0, 150),
      }));
    },
    [activeDevSession, persist]
  );

  const updateSettings = useCallback(
    (settings: AppSettings) => {
      // Only role developer can alter app branding (appName, organizationName, logo)
      const canEditBranding = role === 'developer';
      const nextAppName = canEditBranding
        ? settings.appName?.trim() || DEFAULT_APP_NAME
        : dbRef.current.settings.appName || DEFAULT_APP_NAME;
      const nextOrgName = canEditBranding
        ? settings.organizationName.trim() || dbRef.current.settings.organizationName
        : dbRef.current.settings.organizationName;
      const nextLogoPath = canEditBranding
        ? settings.logoPath?.trim() || undefined
        : dbRef.current.settings.logoPath;
      const nextLogoUrl = canEditBranding
        ? getSafeLogoSrc(settings.logoUrl)
        : dbRef.current.settings.logoUrl;

      // Strip connection/GAS fields so clients (Admin HRGA / Field) can never modify API config
      if (
        persist((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            appName: nextAppName,
            organizationName: nextOrgName,
            logoUrl: nextLogoUrl,
            logoPath: nextLogoPath,
            reminderDaysStnk: settings.reminderDaysStnk,
            reminderDaysSpareKey: settings.reminderDaysSpareKey,
          },
        }))
      ) {
        if (canEditBranding) {
          saveCachedBranding({
            appName: nextAppName,
            organizationName: nextOrgName,
            logoUrl: nextLogoUrl,
            logoPath: nextLogoPath,
          });
        }
        notify('success', 'Pengaturan umum tersimpan');
      }
    },
    [notify, persist, role]
  );

  const updateDeveloperConnectionSettings = useCallback(
    (patch: {
      activeAdapter: 'local' | 'rest';
      apiEndpointUrl: string;
      apiAuthToken: string;
    }): boolean => {
      if (!activeDevSession) {
        notify(
          'error',
          'Akses ditolak',
          'Hanya role DEVELOPER yang dapat mengubah konfigurasi koneksi API / GAS.'
        );
        return false;
      }
      const prevAdapter = db.settings.activeAdapter;
      const entry: SystemAuditLog = {
        id: generateId('SAUD'),
        timestamp: new Date().toISOString(),
        action:
          prevAdapter !== patch.activeAdapter ? 'GANTI_MODE' : 'KONFIGURASI_API',
        details: `Mode: ${patch.activeAdapter === 'rest' ? 'LIVE (GAS/REST)' : 'SANDBOX LOKAL'} · Endpoint: ${patch.apiEndpointUrl || '(kosong)'} · API Key: ${patch.apiAuthToken ? 'Diatur' : 'Kosong'}`,
        status: 'success',
        performedBy: formatActorIdentity(activeDevSession.user),
        performedRole: 'DEVELOPER',
      };
      const ok = persist((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          activeAdapter: patch.activeAdapter,
          apiEndpointUrl: patch.apiEndpointUrl,
          apiAuthToken: patch.apiAuthToken,
        },
        systemAuditLogs: [entry, ...(prev.systemAuditLogs ?? [])].slice(0, 150),
      }));
      if (ok) {
        notify('success', 'Konfigurasi koneksi disimpan', 'Tercatat di System Audit Log.');
      }
      return ok;
    },
    [activeDevSession, db.settings.activeAdapter, notify, persist]
  );

  const runDeveloperApiAction = useCallback(
    async (
      action: ApiActionType,
      endpointUrl: string,
      apiKey: string
    ): Promise<ApiActionResult> => {
      if (!activeDevSession) {
        const msg = 'Akses ditolak: aksi koneksi database hanya diizinkan untuk role DEVELOPER.';
        notify('error', 'Akses ditolak', msg);
        return { ok: false, message: msg };
      }

      let result: ApiActionResult;
      try {
        if (action === 'ping') {
          result = await apiService.ping(endpointUrl, activeDevSession, apiKey);
        } else if (action === 'setup') {
          result = await apiService.setupDatabase(endpointUrl, activeDevSession, apiKey);
        } else if (action === 'pull') {
          const pullRes = await apiService.pullDatabase(endpointUrl, activeDevSession, apiKey);
          result = pullRes;
          if (pullRes.ok && pullRes.data) {
            const pulled = pullRes.data;
            persist((prev) => ({
              ...prev,
              vehicles: Array.isArray(pulled.vehicles) ? pulled.vehicles : prev.vehicles,
              taxRecords: Array.isArray(pulled.taxRecords) ? pulled.taxRecords : prev.taxRecords,
              fleetLogs: Array.isArray(pulled.fleetLogs) ? pulled.fleetLogs : prev.fleetLogs,
              vehicleLoans: Array.isArray(pulled.vehicleLoans)
                ? pulled.vehicleLoans
                : prev.vehicleLoans,
              spareKeyLogs: Array.isArray(pulled.spareKeyLogs)
                ? pulled.spareKeyLogs
                : prev.spareKeyLogs,
              locations: Array.isArray(pulled.locations) ? pulled.locations : prev.locations,
              categories: Array.isArray(pulled.categories) ? pulled.categories : prev.categories,
              buildingTickets: Array.isArray(pulled.buildingTickets)
                ? pulled.buildingTickets
                : prev.buildingTickets,
              importLogs: Array.isArray(pulled.importLogs) ? pulled.importLogs : prev.importLogs,
              vehicleAuditLogs: Array.isArray(pulled.vehicleAuditLogs)
                ? pulled.vehicleAuditLogs
                : prev.vehicleAuditLogs,
              placementLocations: Array.isArray(pulled.placementLocations)
                ? pulled.placementLocations
                : prev.placementLocations,
              placementMutations: Array.isArray(pulled.placementMutations)
                ? pulled.placementMutations
                : prev.placementMutations,
            }));
          }
        } else {
          result = await apiService.pushDatabase(endpointUrl, db, activeDevSession, apiKey);
        }
      } catch (err) {
        result = {
          ok: false,
          message: err instanceof Error ? err.message : 'Gagal menjalankan aksi API.',
        };
      }

      const actionMap: Record<ApiActionType, SystemAuditLog['action']> = {
        ping: 'PING_KONEKSI',
        setup: 'AUTO_SETUP_DB',
        pull: 'PULL_SINKRONISASI',
        push: 'PUSH_SINKRONISASI',
      };
      const entry: SystemAuditLog = {
        id: generateId('SAUD'),
        timestamp: new Date().toISOString(),
        action: actionMap[action],
        details: result.message,
        status: result.ok ? 'success' : 'error',
        performedBy: formatActorIdentity(activeDevSession.user),
        performedRole: 'DEVELOPER',
      };

      persist((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          lastConnectionTest:
            action === 'ping'
              ? {
                  ok: result.ok,
                  message: result.message,
                  testedAt: new Date().toISOString(),
                }
              : prev.settings.lastConnectionTest,
        },
        systemAuditLogs: [entry, ...(prev.systemAuditLogs ?? [])].slice(0, 150),
      }));

      notify(
        result.ok ? 'success' : 'error',
        result.ok ? `Aksi ${action.toUpperCase()} Berhasil` : `Aksi ${action.toUpperCase()} Gagal`,
        result.message
      );
      return result;
    },
    [activeDevSession, db, notify, persist]
  );

  const resetSandboxData = useCallback(() => {
    if (!activeDevSession) {
      notify(
        'error',
        'Akses ditolak',
        'Operasi reset data hanya diizinkan untuk role DEVELOPER.'
      );
      return;
    }
    if (isCloudMode) {
      notify(
        'warning',
        'Reset Dinonaktifkan di Mode Cloud',
        'Untuk melindungi data produksi klien, pengosongan database Supabase hanya dilakukan dari Supabase Dashboard / SQL Editor.'
      );
      return;
    }
    try {
      const fresh = hrgaService.resetSandbox();
      const entry: SystemAuditLog = {
        id: generateId('SAUD'),
        timestamp: new Date().toISOString(),
        action: 'RESET_SANDBOX',
        details: isDemoMode
          ? 'Seluruh data operasional sandbox dikembalikan ke data awal.'
          : 'Seluruh data operasional dikosongkan ke kondisi awal bersih.',
        status: 'success',
        performedBy: formatActorIdentity(activeDevSession.user),
        performedRole: 'DEVELOPER',
      };
      const withAudit: HrgaDatabase = {
        ...fresh,
        systemAuditLogs: [entry, ...(db.systemAuditLogs ?? [])].slice(0, 150),
      };
      hrgaService.saveDatabase(withAudit);
      dbRef.current = withAudit;
      setDb(withAudit);
      notify(
        'success',
        isDemoMode ? 'Data sandbox direset' : 'Data operasional dikosongkan',
        isDemoMode
          ? 'Seluruh data dummy awal telah dipulihkan.'
          : 'Penyimpanan lokal telah dikembalikan ke kondisi bersih tanpa data dummy.'
      );
    } catch {
      notify('error', 'Gagal mereset data');
    }
  }, [activeDevSession, db.systemAuditLogs, isCloudMode, notify]);

  const value: HrgaContextValue = {
    db,
    session,
    devSession,
    currentUser,
    authReady,
    isCloudMode,
    cloudLoading,
    cloudError,
    isSyncing,
    isOnline,
    refreshFromCloud,
    devConsoleOpen,
    openDevConsole,
    closeDevConsole,
    login,
    logout,
    loginDeveloperMaintenance,
    logoutDeveloperMaintenance,
    refreshSessionUser,
    role,
    activePage,
    navigate,
    fleetNavTarget,
    clearFleetNavTarget,
    goToVehicle,
    goToFleetLoans,
    buildingNavTarget,
    clearBuildingNavTarget,
    goToBuildingReport,
    dueAlerts,
    spareKeyAlerts,
    toasts,
    notify,
    dismissToast,
    addVehicle,
    updateVehicle,
    updateVehicleAvailability,
    deactivateVehicle,
    reactivateVehicle,
    deleteVehicle,
    addTaxRecord,
    updateTaxRecord,
    deleteTaxRecord,
    addPlacementLocation,
    updatePlacementLocation,
    deletePlacementLocation,
    submitPlacementMutation,
    approvePlacementMutation,
    rejectPlacementMutation,
    verifyVehicleLocation,
    addFleetLog,
    updateFleetLog,
    updateFleetLogStatus,
    updateFleetLogDocumentStatus,
    deleteFleetLog,
    addVehicleLoan,
    completeVehicleLoan,
    deleteVehicleLoan,
    recordSpareKeyAudit,
    addFieldAudit,
    deleteFieldAudit,
    addLocation,
    updateLocation,
    deleteLocation,
    addCategory,
    updateCategory,
    deleteCategory,
    addBuildingTicket,
    updateBuildingTicket,
    updateBuildingTicketStatus,
    deleteBuildingTicket,
    commitImport,
    updateSettings,
    updateDeveloperConnectionSettings,
    runDeveloperApiAction,
    appendSystemAuditLog,
    resetSandboxData,
  };

  return <HrgaContext.Provider value={value}>{children}</HrgaContext.Provider>;
}

export function useHrga(): HrgaContextValue {
  const ctx = useContext(HrgaContext);
  if (!ctx) throw new Error('useHrga must be used inside HrgaProvider');
  return ctx;
}
