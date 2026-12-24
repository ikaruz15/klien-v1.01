import type { HrgaDatabase, SpareKeyState, Vehicle } from '../types/hrga';
import { createSeedDatabase } from '../data/seedData';

const STORAGE_KEY = 'hrga_ops_sandbox_db_v1';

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
    assignedUnit: v.assignedUnit ?? fallback?.assignedUnit ?? 'Operasional Umum',
    placementStartDate: v.placementStartDate ?? fallback?.placementStartDate,
    placementStatus: v.placementStatus ?? fallback?.placementStatus,
    locationNeedsVerification: v.locationNeedsVerification,
    rawImportedLocation: v.rawImportedLocation,
    notes: v.notes,
    deactivatedAt: v.deactivatedAt,
    deactivatedBy: v.deactivatedBy,
    deactivationReason: v.deactivationReason,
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
 * LocalStorage persistence adapter used in Sandbox / Demo mode.
 * Safely migrates v1/v2/v3 stored databases so existing user records remain intact.
 */
export const storageAdapter = {
  load(): HrgaDatabase {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createSeedDatabase();
        this.save(seed);
        return seed;
      }
      const parsed = JSON.parse(raw) as Partial<HrgaDatabase>;
      if (!parsed || !Array.isArray(parsed.vehicles) || !parsed.settings) {
        const seed = createSeedDatabase();
        this.save(seed);
        return seed;
      }
      const seedDefaults = createSeedDatabase();
      const seedVehMap = new Map(seedDefaults.vehicles.map((v) => [v.id, v]));
      const migratedVehicles = parsed.vehicles.map((v, idx) =>
        migrateVehicle(v, seedVehMap.get(v.id), idx)
      );
      const vehById = new Map(migratedVehicles.map((v) => [v.id, v]));
      const seedTaxByVeh = new Map(seedDefaults.taxRecords.map((t) => [t.vehicleId, t]));

      const migratedTaxRecords = Array.isArray(parsed.taxRecords) && parsed.taxRecords.length > 0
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
        : migratedVehicles.map((v) => {
            const seedTax = seedTaxByVeh.get(v.id);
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
          });

      const migratedFleetLogs = (
        Array.isArray(parsed.fleetLogs) ? parsed.fleetLogs : seedDefaults.fleetLogs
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

      const migratedPlacementLocations =
        Array.isArray(parsed.placementLocations) && parsed.placementLocations.length > 0
          ? parsed.placementLocations
          : seedDefaults.placementLocations;

      const migratedPlacementMutations = Array.isArray(parsed.placementMutations)
        ? parsed.placementMutations
        : seedDefaults.placementMutations;

      return {
        version: seedDefaults.version,
        vehicles: migratedVehicles,
        taxRecords: migratedTaxRecords,
        fleetLogs: migratedFleetLogs,
        vehicleLoans: Array.isArray(parsed.vehicleLoans)
          ? parsed.vehicleLoans
          : seedDefaults.vehicleLoans,
        spareKeyLogs: Array.isArray(parsed.spareKeyLogs)
          ? parsed.spareKeyLogs
          : seedDefaults.spareKeyLogs,
        locations: Array.isArray(parsed.locations) ? parsed.locations : seedDefaults.locations,
        categories: Array.isArray(parsed.categories) ? parsed.categories : seedDefaults.categories,
        buildingTickets: Array.isArray(parsed.buildingTickets)
          ? parsed.buildingTickets
          : seedDefaults.buildingTickets,
        placementLocations: migratedPlacementLocations,
        placementMutations: migratedPlacementMutations,
        importLogs: Array.isArray(parsed.importLogs) ? parsed.importLogs : [],
        vehicleAuditLogs: Array.isArray(parsed.vehicleAuditLogs) ? parsed.vehicleAuditLogs : [],
        systemAuditLogs: Array.isArray(parsed.systemAuditLogs) ? parsed.systemAuditLogs : [],
        settings: {
          ...seedDefaults.settings,
          ...parsed.settings,
          reminderDaysSpareKey:
            parsed.settings.reminderDaysSpareKey ?? seedDefaults.settings.reminderDaysSpareKey,
        },
      };
    } catch {
      return createSeedDatabase();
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
    const seed = createSeedDatabase();
    this.save(seed);
    return seed;
  },
};
