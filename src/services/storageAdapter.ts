import type { HrgaDatabase, SpareKeyState, Vehicle } from '../types/hrga';
import { createEmptyDatabase, createSeedDatabase } from '../data/seedData';
import { isDemoMode } from '../utils/appConfig';

const STORAGE_KEY = isDemoMode ? 'hrga_ops_sandbox_db_v1' : 'hrga_ops_db_v1';

function createInitialDatabase(): HrgaDatabase {
  return isDemoMode ? createSeedDatabase() : createEmptyDatabase();
}

function inferSpareKeyState(v: Partial<Vehicle>): SpareKeyState {
  if (v.spareKeyState === 'Ada' || v.spareKeyState === 'Tidak Ada' || v.spareKeyState === 'Hilang') {
    return v.spareKeyState;
  }
  if (v.spareKeyStatus === 'Tidak Ada' || v.spareKeyStatus === 'Dalam Pembuatan') return 'Hilang';
  if (v.spareKeyStatus === 'Dipinjam') return 'Tidak Ada';
  return 'Ada';
}

function migrateVehicle(v: Partial<Vehicle>, fallback: Vehicle | undefined, idx: number): Vehicle {
  const spareKeyState = inferSpareKeyState(v);
  const autoCode = `GA-${String(idx + 1).padStart(3, '0')}`;
  return {
    id: v.id ?? fallback?.id ?? `veh-${idx + 1}`,
    unitCode: v.unitCode ?? fallback?.unitCode ?? autoCode,
    plateNumber: v.plateNumber ?? fallback?.plateNumber ?? '-',
    oldPlateNumber: v.oldPlateNumber ?? fallback?.oldPlateNumber,
    brandModel: v.brandModel ?? fallback?.brandModel ?? '-',
    type: v.type ?? fallback?.type ?? 'MPV',
    bodyType: v.bodyType ?? fallback?.bodyType,
    year: v.year ?? fallback?.year ?? new Date().getFullYear(),
    color: v.color ?? fallback?.color,
    chassisNumber: v.chassisNumber ?? fallback?.chassisNumber,
    engineNumber: v.engineNumber ?? fallback?.engineNumber,
    ownerEntity: v.ownerEntity ?? fallback?.ownerEntity,
    assetHolder: v.assetHolder ?? fallback?.assetHolder,
    bpkbNumber: v.bpkbNumber ?? fallback?.bpkbNumber,
    bpkbLocation: v.bpkbLocation ?? fallback?.bpkbLocation,
    karoseriNotes: v.karoseriNotes ?? fallback?.karoseriNotes,
    stnkDueDate: v.stnkDueDate ?? fallback?.stnkDueDate ?? '2027-01-01',
    plate5YearDueDate: v.plate5YearDueDate ?? fallback?.plate5YearDueDate ?? '2029-01-01',
    lastOdometerKm: v.lastOdometerKm ?? fallback?.lastOdometerKm ?? 0,
    availabilityStatus: v.availabilityStatus ?? fallback?.availabilityStatus ?? 'Tersedia di Garasi',
    spareKeyStatus:
      v.spareKeyStatus ??
      (spareKeyState === 'Ada'
        ? 'Tersedia di Lemari HRGA'
        : spareKeyState === 'Tidak Ada'
          ? 'Dipinjam'
          : 'Tidak Ada'),
    spareKeyState,
    spareKeyLocation:
      v.spareKeyLocation ?? fallback?.spareKeyLocation ?? 'Brankas HRGA',
    spareKeyLastChecked: v.spareKeyLastChecked ?? fallback?.spareKeyLastChecked,
    spareKeyCheckedBy: v.spareKeyCheckedBy ?? fallback?.spareKeyCheckedBy,
    assignedUnit: v.assignedUnit ?? fallback?.assignedUnit ?? 'Belum Ditempatkan',
    placementStartDate: v.placementStartDate ?? fallback?.placementStartDate,
    placementStatus: v.placementStatus ?? fallback?.placementStatus,
    locationNeedsVerification: v.locationNeedsVerification,
    rawImportedLocation: v.rawImportedLocation,
    notes: v.notes,
    deactivatedAt: v.deactivatedAt,
    deactivatedBy: v.deactivatedBy,
    deactivationReason: v.deactivationReason,
    kirRequired: v.kirRequired ?? fallback?.kirRequired,
    kirNumber: v.kirNumber ?? fallback?.kirNumber,
    kirLastTestDate: v.kirLastTestDate ?? fallback?.kirLastTestDate,
    kirExpiryDate: v.kirExpiryDate ?? fallback?.kirExpiryDate,
    kirCost: v.kirCost ?? fallback?.kirCost,
    kirPhotoDataUrl: v.kirPhotoDataUrl ?? fallback?.kirPhotoDataUrl,
    kirPhotoName: v.kirPhotoName ?? fallback?.kirPhotoName,
  };
}

const MONTH_NAMES_ID = [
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

function deriveMonthName(iso: string): string {
  const m = Number(iso.slice(5, 7));
  return MONTH_NAMES_ID[Math.max(0, Math.min(11, m - 1))] ?? 'Januari';
}

/**
 * LocalStorage persistence adapter.
 * In production mode (isDemoMode === false), it NEVER auto-seeds dummy data
 * and keeps missing collections cleanly empty.
 */
export const storageAdapter = {
  load(): HrgaDatabase {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const initial = createInitialDatabase();
        this.save(initial);
        return initial;
      }
      const parsed = JSON.parse(raw) as Partial<HrgaDatabase>;
      if (!parsed || !Array.isArray(parsed.vehicles) || !parsed.settings) {
        const initial = createInitialDatabase();
        this.save(initial);
        return initial;
      }
      const defaults = createInitialDatabase();
      const defaultVehMap = new Map(defaults.vehicles.map((v) => [v.id, v]));
      const migratedVehicles = parsed.vehicles.map((v, idx) =>
        migrateVehicle(v, defaultVehMap.get(v.id), idx)
      );
      const vehById = new Map(migratedVehicles.map((v) => [v.id, v]));
      const defaultTaxByVeh = new Map(defaults.taxRecords.map((t) => [t.vehicleId, t]));

      const migratedTaxRecords = Array.isArray(parsed.taxRecords)
        ? parsed.taxRecords.map((t) => {
            const v = vehById.get(t.vehicleId);
            return {
              ...t,
              unitCode: t.unitCode || v?.unitCode || '-',
              plateNumber: t.plateNumber || v?.plateNumber || '-',
              oldPlateNumber: t.oldPlateNumber ?? v?.oldPlateNumber,
              kitchenLocation: t.kitchenLocation || v?.assignedUnit || '-',
            };
          })
        : isDemoMode
          ? migratedVehicles.map((v) => {
              const seedTax = defaultTaxByVeh.get(v.id);
              if (seedTax) return seedTax;
              return {
                id: `tax-mig-${v.id}`,
                vehicleId: v.id,
                unitCode: v.unitCode,
                plateNumber: v.plateNumber,
                oldPlateNumber: v.oldPlateNumber,
                stnk5YearExpiry: v.plate5YearDueDate,
                annualTaxDueDate: v.stnkDueDate,
                taxBudgetAmount: 0,
                requestMonth: deriveMonthName(v.stnkDueDate),
                budgetYear: Number(v.stnkDueDate.slice(0, 4)) || new Date().getFullYear(),
                kitchenLocation: v.assignedUnit,
                createdBy: 'Migrasi Sistem',
                updatedAt: new Date().toISOString(),
              };
            })
          : [];

      const migratedFleetLogs = (
        Array.isArray(parsed.fleetLogs) ? parsed.fleetLogs : defaults.fleetLogs
      ).map((l) => {
        const v = vehById.get(l.vehicleId);
        return {
          ...l,
          unitCode: l.unitCode ?? v?.unitCode,
          plateNumber: l.plateNumber ?? v?.plateNumber,
          workDescription: l.workDescription ?? l.notes,
          documentStatus:
            l.documentStatus ??
            (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana'),
        };
      });

      const migratedPlacementLocations = Array.isArray(parsed.placementLocations)
        ? parsed.placementLocations
        : defaults.placementLocations;

      const migratedPlacementMutations = Array.isArray(parsed.placementMutations)
        ? parsed.placementMutations
        : defaults.placementMutations;

      return {
        version: defaults.version,
        vehicles: migratedVehicles,
        taxRecords: migratedTaxRecords,
        fleetLogs: migratedFleetLogs,
        vehicleLoans: Array.isArray(parsed.vehicleLoans)
          ? parsed.vehicleLoans
          : defaults.vehicleLoans,
        spareKeyLogs: Array.isArray(parsed.spareKeyLogs)
          ? parsed.spareKeyLogs
          : defaults.spareKeyLogs,
        fieldAudits: Array.isArray(parsed.fieldAudits)
          ? parsed.fieldAudits
          : defaults.fieldAudits,
        locations: Array.isArray(parsed.locations) ? parsed.locations : defaults.locations,
        categories: Array.isArray(parsed.categories) ? parsed.categories : defaults.categories,
        buildingTickets: Array.isArray(parsed.buildingTickets)
          ? parsed.buildingTickets
          : defaults.buildingTickets,
        placementLocations: migratedPlacementLocations,
        placementMutations: migratedPlacementMutations,
        importLogs: Array.isArray(parsed.importLogs) ? parsed.importLogs : [],
        vehicleAuditLogs: Array.isArray(parsed.vehicleAuditLogs) ? parsed.vehicleAuditLogs : [],
        systemAuditLogs: Array.isArray(parsed.systemAuditLogs) ? parsed.systemAuditLogs : [],
        settings: {
          ...defaults.settings,
          ...parsed.settings,
          reminderDaysSpareKey:
            parsed.settings.reminderDaysSpareKey ?? defaults.settings.reminderDaysSpareKey,
        },
      };
    } catch {
      return createInitialDatabase();
    }
  },

  save(db: HrgaDatabase): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'QuotaExceededError') {
        throw new Error(
          'Penyimpanan browser (LocalStorage) penuh. Hapus beberapa foto lama atau ekspor backup JSON.'
        );
      }
      throw new Error('Gagal menyimpan data ke penyimpanan lokal browser.');
    }
  },

  reset(): HrgaDatabase {
    const fresh = createInitialDatabase();
    this.save(fresh);
    return fresh;
  },
};
