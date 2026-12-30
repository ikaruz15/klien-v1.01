import type {
  BuildingTicket,
  ConnectionTestResult,
  DueAlertItem,
  FleetLog,
  HrgaDatabase,
  SpareKeyAlertItem,
  UserRole,
  Vehicle,
} from '../types/hrga';
import { storageAdapter } from './storageAdapter';
import { restAdapter } from './restAdapter';
import { supabaseAdapter } from './supabaseAdapter';
import {
  exportDatabaseToXlsx,
  type ExcelExportMeta,
  type ExcelExportResult,
} from './excelExportService';
import { isSupabaseConfigured } from '../utils/appConfig';
import { formatServiceItemsForExcel } from '../utils/serviceItems';
import { getLoanDisplayInfo } from '../utils/loanDisplay';
import {
  daysUntil,
  downloadTextFile,
  escapeCsvCell,
  formatDateId,
  getTodayIsoDate,
  isRecordLocked,
} from '../utils/format';
import {
  classifyPlacementGroup,
  doesVehicleNeedLocationVerification,
  getVehiclePlacementStatus,
  getVehicleWheelClass,
} from '../utils/placement';

/**
 * Business service facade separating UI components from persistence & business rules.
 */
export const hrgaService = {
  isCloudEnabled: isSupabaseConfigured,

  loadDatabase(): HrgaDatabase {
    return storageAdapter.load();
  },

  saveDatabase(db: HrgaDatabase): void {
    storageAdapter.save(db);
  },

  loadCloudDatabase(forceRefreshMedia = false): Promise<HrgaDatabase> {
    return supabaseAdapter.loadAll(forceRefreshMedia);
  },

  loadPublicBranding() {
    return supabaseAdapter.loadPublicBranding();
  },

  syncCloudDiff(prev: HrgaDatabase, next: HrgaDatabase, actorName?: string): Promise<void> {
    return supabaseAdapter.syncDiff(prev, next, actorName);
  },

  fetchCloudVehiclesFresh() {
    return supabaseAdapter.fetchVehiclesFresh();
  },

  commitCloudVehicleImport(
    items: Array<{
      rowNumber: number;
      raw: Record<string, unknown>;
      vehicle: Vehicle;
      action: 'insert' | 'update';
    }>,
    duplicatePolicy: 'skip' | 'update'
  ) {
    return supabaseAdapter.commitVehicleImport(items, duplicatePolicy);
  },

  appendCloudImportAuditLog(entry: HrgaDatabase['importLogs'][number]): Promise<void> {
    return supabaseAdapter.appendImportAuditLog(entry);
  },

  subscribeRealtime(onRemoteChange: () => void): () => void {
    return supabaseAdapter.subscribeRealtime(onRemoteChange);
  },

  pingCloud(): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    return supabaseAdapter.ping();
  },

  resetSandbox(): HrgaDatabase {
    return storageAdapter.reset();
  },

  testApiConnection(endpointUrl: string, authToken?: string): Promise<ConnectionTestResult> {
    return restAdapter.testConnection(endpointUrl, authToken);
  },

  canDeleteRecord(status: string, role: UserRole): { allowed: boolean; reason?: string } {
    if (isRecordLocked(status) && role === 'field') {
      return {
        allowed: false,
        reason: 'Data berstatus "Selesai / Disetujui" terkunci dan tidak dapat dihapus oleh Staf Lapangan.',
      };
    }
    return { allowed: true };
  },

  canEditRecord(status: string, role: UserRole): { allowed: boolean; reason?: string } {
    if (isRecordLocked(status) && role === 'field') {
      return {
        allowed: false,
        reason: 'Data berstatus "Selesai / Disetujui" telah dikunci oleh Admin HRGA.',
      };
    }
    return { allowed: true };
  },

  getVehicleHistoryCounts(
    db: HrgaDatabase,
    vehicleId: string
  ): {
    serviceCount: number;
    inspectionCount: number;
    loanCount: number;
    fieldAuditCount: number;
    keyAuditCount: number;
    taxCount: number;
    mutationCount: number;
    totalCount: number;
    hasActiveLoan: boolean;
  } {
    const fleetLogs = db.fleetLogs.filter((l) => l.vehicleId === vehicleId);
    const serviceCount = fleetLogs.filter((l) => l.recordType !== 'Inspeksi Rutin').length;
    const inspectionCount = fleetLogs.filter((l) => l.recordType === 'Inspeksi Rutin').length;
    const loans = db.vehicleLoans.filter((l) => l.vehicleId === vehicleId);
    const loanCount = loans.length;
    const hasActiveLoan = loans.some((l) => l.status === 'Aktif');
    const fieldAuditCount = (db.fieldAudits ?? []).filter((a) => a.vehicleId === vehicleId).length;
    const keyAuditCount = db.spareKeyLogs.filter((k) => k.vehicleId === vehicleId).length;
    const taxCount = (db.taxRecords ?? []).filter((t) => t.vehicleId === vehicleId).length;
    const mutationCount = (db.placementMutations ?? []).filter((m) => m.vehicleId === vehicleId).length;
    return {
      serviceCount,
      inspectionCount,
      loanCount,
      fieldAuditCount,
      keyAuditCount,
      taxCount,
      mutationCount,
      totalCount:
        serviceCount +
        inspectionCount +
        loanCount +
        fieldAuditCount +
        keyAuditCount +
        taxCount +
        mutationCount,
      hasActiveLoan,
    };
  },

  formatVehicleHistoryBreakdown(counts: {
    serviceCount: number;
    inspectionCount: number;
    loanCount: number;
    fieldAuditCount: number;
    keyAuditCount: number;
    taxCount: number;
    mutationCount: number;
  }): string {
    return [
      counts.serviceCount > 0 ? `${counts.serviceCount} servis` : '',
      counts.inspectionCount > 0 ? `${counts.inspectionCount} inspeksi` : '',
      counts.loanCount > 0 ? `${counts.loanCount} pinjam` : '',
      counts.fieldAuditCount > 0 ? `${counts.fieldAuditCount} audit lapangan` : '',
      counts.keyAuditCount > 0 ? `${counts.keyAuditCount} cek kunci` : '',
      counts.taxCount > 0 ? `${counts.taxCount} pajak/KIR` : '',
      counts.mutationCount > 0 ? `${counts.mutationCount} mutasi` : '',
    ]
      .filter(Boolean)
      .join(', ');
  },

  computeDueAlerts(db: HrgaDatabase): DueAlertItem[] {
    const threshold = db.settings.reminderDaysStnk;
    const alerts: DueAlertItem[] = [];

    for (const v of db.vehicles) {
      if (v.availabilityStatus === 'Nonaktif') continue;
      const stnkDays = daysUntil(v.stnkDueDate);
      if (stnkDays <= threshold) {
        alerts.push({
          id: `${v.id}-stnk`,
          vehicleId: v.id,
          plateNumber: v.plateNumber,
          brandModel: v.brandModel,
          alertType: 'STNK / Pajak Tahunan',
          dueDate: v.stnkDueDate,
          daysLeft: stnkDays,
          severity: stnkDays < 0 ? 'overdue' : stnkDays <= 14 ? 'warning' : 'upcoming',
        });
      }

      const plateDays = daysUntil(v.plate5YearDueDate);
      if (plateDays <= threshold) {
        alerts.push({
          id: `${v.id}-plate5`,
          vehicleId: v.id,
          plateNumber: v.plateNumber,
          brandModel: v.brandModel,
          alertType: 'Ganti Plat 5 Tahunan',
          dueDate: v.plate5YearDueDate,
          daysLeft: plateDays,
          severity: plateDays < 0 ? 'overdue' : plateDays <= 14 ? 'warning' : 'upcoming',
        });
      }

      if (v.kirRequired && v.kirExpiryDate) {
        const kirDays = daysUntil(v.kirExpiryDate);
        if (kirDays <= threshold) {
          alerts.push({
            id: `${v.id}-kir`,
            vehicleId: v.id,
            plateNumber: v.plateNumber,
            brandModel: v.brandModel,
            alertType: 'Uji KIR',
            dueDate: v.kirExpiryDate,
            daysLeft: kirDays,
            severity: kirDays < 0 ? 'overdue' : kirDays <= 14 ? 'warning' : 'upcoming',
          });
        }
      }
    }

    return alerts.sort((a, b) => a.daysLeft - b.daysLeft);
  },

  computeSpareKeyAlerts(db: HrgaDatabase): SpareKeyAlertItem[] {
    const threshold = db.settings.reminderDaysSpareKey || 30;
    const alerts: SpareKeyAlertItem[] = [];

    for (const v of db.vehicles) {
      if (v.availabilityStatus === 'Nonaktif') continue;
      const daysSince = v.spareKeyLastChecked ? -daysUntil(v.spareKeyLastChecked) : null;
      const isMissing = v.spareKeyState === 'Tidak Ada' || v.spareKeyState === 'Hilang';
      const isOverdue = daysSince === null || daysSince > threshold;

      if (isMissing || isOverdue) {
        alerts.push({
          id: `${v.id}-keyalert`,
          vehicleId: v.id,
          plateNumber: v.plateNumber,
          brandModel: v.brandModel,
          spareKeyState: v.spareKeyState,
          spareKeyLocation: v.spareKeyLocation,
          lastChecked: v.spareKeyLastChecked,
          daysSinceCheck: daysSince,
          reason: isMissing ? 'missing' : 'overdue',
        });
      }
    }

    return alerts.sort((a, b) => {
      if (a.reason !== b.reason) return a.reason === 'missing' ? -1 : 1;
      return (b.daysSinceCheck ?? 9999) - (a.daysSinceCheck ?? 9999);
    });
  },

  exportFleetCsv(db: HrgaDatabase, logs: FleetLog[]): void {
    const vehicleMap = new Map(db.vehicles.map((v) => [v.id, v]));
    const headers = [
      'ID Log',
      'ID Unit',
      'Nopol Aktif',
      'Tanggal',
      'Kendaraan',
      'Jenis Catatan',
      'Uraian Pekerjaan / Sparepart',
      'Qty',
      'Merk / Tipe Part',
      'Bengkel / Vendor',
      'KM Servis',
      'Biaya (IDR)',
      'Jumlah Item',
      'Rincian Item Sparepart / Jasa',
      'Status Dokumen',
      'Status Tiket',
      'Catatan',
      'Dicatat Oleh',
      'Disetujui Oleh',
    ];
    const rows = logs.map((l) => {
      const v = vehicleMap.get(l.vehicleId);
      return [
        l.id,
        l.unitCode ?? v?.unitCode ?? '-',
        l.plateNumber ?? v?.plateNumber ?? l.vehicleId,
        l.date,
        v?.brandModel ?? '-',
        l.recordType,
        l.workDescription ?? l.notes,
        l.qty ?? 1,
        l.partBrandType ?? '',
        l.workshop,
        l.odometerKm,
        l.cost,
        l.serviceItems?.length ?? 0,
        formatServiceItemsForExcel(l.serviceItems),
        l.documentStatus ??
          (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana'),
        l.status,
        l.notes,
        l.createdBy,
        l.approvedBy ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    downloadTextFile(`rekap-armada-${getTodayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8;');
  },

  exportBuildingCsv(db: HrgaDatabase, tickets: BuildingTicket[]): void {
    const locMap = new Map(db.locations.map((l) => [l.id, l.name]));
    const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
    const headers = [
      'Kode Tiket',
      'Tanggal',
      'Lokasi / Gedung',
      'Area / Ruangan',
      'Kategori',
      'Judul Masalah',
      'Prioritas',
      'Status',
      'Vendor / Teknisi',
      'Biaya (IDR)',
      'Pelapor',
      'Disetujui Oleh',
      'Catatan Penyelesaian',
    ];
    const rows = tickets.map((t) =>
      [
        t.ticketCode,
        t.date,
        locMap.get(t.locationId) ?? t.locationId,
        t.area,
        catMap.get(t.categoryId) ?? t.categoryId,
        t.title,
        t.priority,
        t.status,
        t.vendorName ?? '',
        t.cost,
        t.reportedBy,
        t.approvedBy ?? '',
        t.resolutionNotes ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    downloadTextFile(`rekap-bangunan-${getTodayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8;');
  },

  exportCombinedCsv(db: HrgaDatabase, fleetLogs: FleetLog[], tickets: BuildingTicket[]): void {
    const vehicleMap = new Map(db.vehicles.map((v) => [v.id, v]));
    const locMap = new Map(db.locations.map((l) => [l.id, l.name]));
    const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
    const headers = [
      'Modul',
      'Kode / ID',
      'Tanggal',
      'Objek / Lokasi',
      'Kategori / Jenis',
      'Deskripsi',
      'Biaya (IDR)',
      'Status',
      'Petugas',
    ];

    const combined = [
      ...fleetLogs.map((l) => {
        const v = vehicleMap.get(l.vehicleId);
        return {
          sortDate: l.date,
          cells: [
            'Armada',
            l.id,
            formatDateId(l.date),
            v ? `${v.plateNumber} - ${v.brandModel}` : l.vehicleId,
            l.recordType,
            `${l.workshop}: ${l.notes}`,
            l.cost,
            l.status,
            l.createdBy,
          ],
        };
      }),
      ...tickets.map((t) => ({
        sortDate: t.date,
        cells: [
          'Bangunan',
          t.ticketCode,
          formatDateId(t.date),
          `${locMap.get(t.locationId) ?? '-'} / ${t.area}`,
          catMap.get(t.categoryId) ?? '-',
          t.title,
          t.cost,
          t.status,
          t.reportedBy,
        ],
      })),
    ].sort((a, b) => b.sortDate.localeCompare(a.sortDate));

    const rows = combined.map((item) => item.cells.map(escapeCsvCell).join(','));
    const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    downloadTextFile(`rekap-hrga-gabungan-${getTodayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8;');
  },

  exportFullJson(db: HrgaDatabase): void {
    const content = JSON.stringify(db, null, 2);
    downloadTextFile(`backup-hrga-ops-${getTodayIsoDate()}.json`, content, 'application/json;charset=utf-8;');
  },

  exportDatabaseXlsx(db: HrgaDatabase, meta: ExcelExportMeta): ExcelExportResult {
    return exportDatabaseToXlsx(db, meta);
  },

  exportPlacementCsv(db: HrgaDatabase, vehicles: Vehicle[]): void {
    const locations = db.placementLocations ?? [];
    const headers = [
      'ID Unit',
      'Nopol Aktif',
      'Jenis / Merk',
      'Kategori',
      'Roda (R4/R2)',
      'Tipe Bodi',
      'Pemegang Asset',
      'Grup Lokasi',
      'Lokasi Penempatan Saat Ini',
      'Status Peminjaman Aktif',
      'Tgl Keluar / Kembali Pinjam',
      'Tgl Mulai Menempati',
      'Status Penempatan',
      'Perlu Verifikasi',
      'Teks Mentah Import',
    ];
    const rows = vehicles.map((v) => {
      const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
      const group = classifyPlacementGroup(loanInfo.permanentLocation, locations);
      const needsVerify = doesVehicleNeedLocationVerification(
        { ...v, assignedUnit: loanInfo.permanentLocation },
        locations
      );
      return [
        v.unitCode,
        v.plateNumber,
        v.brandModel,
        v.type,
        getVehicleWheelClass(v.type),
        v.bodyType ?? '-',
        v.assetHolder ?? '-',
        group,
        loanInfo.permanentLocation,
        loanInfo.isLoaned ? loanInfo.loanBadgeLabel : '-',
        loanInfo.isLoaned ? loanInfo.loanDateLabel ?? '-' : '-',
        v.placementStartDate || '-',
        getVehiclePlacementStatus(v),
        needsVerify ? 'Ya' : 'Tidak',
        v.rawImportedLocation ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    downloadTextFile(`rekap-penempatan-armada-${getTodayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8;');
  },
};
