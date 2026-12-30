import * as XLSX from 'xlsx';
import type { HrgaDatabase } from '../types/hrga';
import { getTodayIsoDate } from '../utils/format';
import { resolveAppName, resolveOrgName } from '../utils/branding';
import { formatServiceItemsForExcel } from '../utils/serviceItems';
import { getLoanDisplayInfo } from '../utils/loanDisplay';

export interface ExcelExportMeta {
  dataSourceLabel: string;
  exportedBy?: string;
}

export interface ExcelExportResult {
  fileName: string;
  sheetCount: number;
  totalRows: number;
}

function safeAttachmentLabel(url?: string, fileName?: string): string {
  if (fileName && fileName.trim()) return fileName.trim();
  if (url && url.trim()) return 'Terlampir';
  return '-';
}

function buildWorksheet(headers: string[], rows: Array<Array<string | number>>): XLSX.WorkSheet {
  const aoa: Array<Array<string | number>> = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Auto-size columns cleanly within readable bounds
  ws['!cols'] = headers.map((header, colIdx) => {
    let maxLen = header.length;
    for (let r = 0; r < rows.length; r++) {
      const val = rows[r]?.[colIdx];
      const len = val === undefined || val === null ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.max(12, Math.min(42, maxLen + 2)) };
  });

  return ws;
}

function boolId(val: boolean | undefined): string {
  return val ? 'Ya' : 'Tidak';
}

/**
 * Exports the entire active HRGA database into a single multi-sheet .xlsx workbook.
 * Empty tables still emit a worksheet containing their column headers so the file
 * structure remains consistent and reusable.
 */
export function exportDatabaseToXlsx(
  db: HrgaDatabase,
  meta: ExcelExportMeta
): ExcelExportResult {
  const today = getTodayIsoDate();
  const fileName = `Backup_HRGA_${today}.xlsx`;

  const vehicleMap = new Map(db.vehicles.map((v) => [v.id, v]));
  const locationMap = new Map(db.locations.map((l) => [l.id, l.name]));
  const categoryMap = new Map(db.categories.map((c) => [c.id, c.name]));

  const taxRecords = db.taxRecords ?? [];
  const fieldAudits = db.fieldAudits ?? [];
  const placementLocations = db.placementLocations ?? [];
  const placementMutations = db.placementMutations ?? [];

  // 1. Vehicles
  const vehicleHeaders = [
    'ID',
    'ID Unit',
    'Nopol Aktif',
    'Nopol Lama',
    'Merk / Model',
    'Tipe Kendaraan',
    'Tipe Bodi',
    'Tahun',
    'Warna',
    'No. Rangka',
    'No. Mesin',
    'Pemilik / PT',
    'Pemegang Asset',
    'No. BPKB',
    'Posisi BPKB',
    'Karoseri / Keterangan',
    'Jatuh Tempo STNK Tahunan',
    'Berlaku STNK 5 Tahunan',
    'KM Terakhir',
    'Status Ketersediaan',
    'Status Kunci Cadangan',
    'Lokasi Kunci Cadangan',
    'Cek Kunci Terakhir',
    'Pemeriksa Kunci',
    'Lokasi Penempatan Saat Ini',
    'Alokasi / Rencana Penempatan',
    'Remarks Penempatan',
    'Tgl Mulai Penempatan',
    'Status Penempatan',
    'Status Peminjaman Aktif',
    'Tgl Keluar / Kembali Pinjam',
    'Wajib KIR',
    'No. Uji KIR',
    'Tgl Uji KIR Terakhir',
    'Masa Aktif / Jatuh Tempo KIR',
    'Biaya Uji KIR (Rp)',
    'Lampiran Buku KIR',
    'Catatan',
  ];
  const vehicleRows = db.vehicles.map((v) => {
    const loanInfo = getLoanDisplayInfo(v, db.vehicleLoans);
    return [
      v.id,
      v.unitCode,
      v.plateNumber,
      v.oldPlateNumber ?? '',
      v.brandModel,
      v.type,
      v.bodyType ?? '',
      v.year,
      v.color ?? '',
      v.chassisNumber ?? '',
      v.engineNumber ?? '',
      v.ownerEntity ?? '',
      v.assetHolder ?? '',
      v.bpkbNumber ?? '',
      v.bpkbLocation ?? '',
      v.karoseriNotes ?? '',
      v.stnkDueDate,
      v.plate5YearDueDate,
      v.lastOdometerKm,
      v.availabilityStatus,
      v.spareKeyState,
      v.spareKeyLocation,
      v.spareKeyLastChecked ?? '',
      v.spareKeyCheckedBy ?? '',
      loanInfo.permanentLocation,
      v.plannedLocation ?? '',
      v.placementRemarks ?? '',
      v.placementStartDate ?? '',
      v.placementStatus ?? '',
      loanInfo.isLoaned ? loanInfo.loanBadgeLabel : '-',
      loanInfo.isLoaned ? loanInfo.loanDateLabel ?? '-' : '-',
      boolId(v.kirRequired),
      v.kirNumber ?? '',
      v.kirLastTestDate ?? '',
      v.kirExpiryDate ?? '',
      v.kirCost ?? 0,
      safeAttachmentLabel(v.kirPhotoDataUrl, v.kirPhotoName),
      v.notes ?? '',
    ];
  });

  // 2. Vehicle Tax & KIR Records
  const taxHeaders = [
    'ID',
    'Vehicle ID',
    'ID Unit',
    'Nopol Aktif',
    'Nopol Lama',
    'Berlaku STNK 5 Thn',
    'Jatuh Tempo Pajak Thn',
    'Nominal Budget Pajak (Rp)',
    'Bulan Permintaan Dana',
    'Tahun Budget',
    'Lokasi Dapur',
    'Wajib KIR',
    'No. Uji KIR',
    'Tgl Uji KIR Terakhir',
    'Masa Aktif / Jatuh Tempo KIR',
    'Biaya Uji KIR (Rp)',
    'Lampiran Buku KIR',
    'Catatan',
    'Dibuat Oleh',
    'Diperbarui Pada',
  ];
  const taxRows = taxRecords.map((t) => [
    t.id,
    t.vehicleId,
    t.unitCode,
    t.plateNumber,
    t.oldPlateNumber ?? '',
    t.stnk5YearExpiry,
    t.annualTaxDueDate,
    t.taxBudgetAmount,
    t.requestMonth,
    t.budgetYear,
    t.kitchenLocation,
    boolId(t.kirRequired),
    t.kirNumber ?? '',
    t.kirLastTestDate ?? '',
    t.kirExpiryDate ?? '',
    t.kirCost ?? 0,
    safeAttachmentLabel(t.kirPhotoDataUrl, t.kirPhotoName),
    t.notes ?? '',
    t.createdBy ?? '',
    t.updatedAt ?? '',
  ]);

  // 3. Field Audits
  const auditHeaders = [
    'ID',
    'Kode Audit',
    'Tanggal',
    'Vehicle ID',
    'ID Unit',
    'Nopol Aktif',
    'Nama Pemeriksa',
    'KM Terkini',
    'Kondisi Umum',
    'Bodi & Eksterior',
    'Ban & Tekanan',
    'Rem & Kaki-kaki',
    'Lampu & Kelistrikan',
    'Interior & Kabin',
    'Mesin, Oli & Cairan',
    'Status Kunci Cadangan',
    'Lokasi Kunci Cadangan',
    'Catatan Temuan',
    'Foto Bukti',
    'Dicatat Oleh',
    'Dibuat Pada',
  ];
  const auditRows = fieldAudits.map((a) => [
    a.id,
    a.auditCode,
    a.date,
    a.vehicleId,
    a.unitCode,
    a.plateNumber,
    a.inspectorName,
    a.odometerKm,
    a.overallCondition,
    a.checklist.body,
    a.checklist.tires,
    a.checklist.brakes,
    a.checklist.lights,
    a.checklist.interior,
    a.checklist.engine,
    a.spareKeyState,
    a.spareKeyLocation,
    a.findings,
    a.photos && a.photos.length > 0
      ? a.photos
          .map(
            (p, idx) =>
              `${p.caption || `Foto ${idx + 1}`}: ${safeAttachmentLabel(p.url, p.name) || 'Terlampir'}`
          )
          .join(' | ')
      : safeAttachmentLabel(a.photoDataUrl, a.photoName),
    a.createdBy,
    a.createdAt,
  ]);

  // 4. Service & PP History (fleetLogs)
  const fleetLogHeaders = [
    'ID Log',
    'Vehicle ID',
    'ID Unit',
    'Nopol Aktif',
    'Kendaraan',
    'Tanggal',
    'Jenis Catatan',
    'Uraian Pekerjaan / Sparepart',
    'Qty',
    'Merk / Tipe Part',
    'Bengkel / Vendor',
    'KM Servis',
    'Biaya (Rp)',
    'Biaya Tambahan / Diskon (Rp)',
    'Jumlah Item',
    'Rincian Item Sparepart / Jasa',
    'Status Dokumen',
    'Status Tiket',
    'Catatan',
    'Foto Nota / Lampiran',
    'Dicatat Oleh',
    'Disetujui Oleh',
    'Diperbarui Pada',
  ];
  const fleetLogRows = db.fleetLogs.map((l) => {
    const v = vehicleMap.get(l.vehicleId);
    return [
      l.id,
      l.vehicleId,
      l.unitCode ?? v?.unitCode ?? '',
      l.plateNumber ?? v?.plateNumber ?? '',
      v?.brandModel ?? '',
      l.date,
      l.recordType,
      l.workDescription ?? l.notes,
      l.qty ?? 1,
      l.partBrandType ?? '',
      l.workshop,
      l.odometerKm,
      l.cost,
      l.additionalCost ?? 0,
      l.serviceItems?.length ?? 0,
      formatServiceItemsForExcel(l.serviceItems),
      l.documentStatus ??
        (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana'),
      l.status,
      l.notes,
      safeAttachmentLabel(l.photoDataUrl, l.photoName),
      l.createdBy,
      l.approvedBy ?? '',
      l.updatedAt,
    ];
  });

  // 4b. Service Line Items (Detail_Item_Servis)
  const serviceItemHeaders = [
    'ID Item',
    'ID Log Servis',
    'ID Unit',
    'Nopol Aktif',
    'Tanggal',
    'Bengkel / Vendor',
    'Nama Sparepart / Pekerjaan',
    'Merk / Tipe',
    'Qty',
    'Satuan',
    'Harga Satuan (Rp)',
    'Subtotal (Rp)',
  ];
  const serviceItemRows: Array<Array<string | number>> = [];
  for (const l of db.fleetLogs) {
    if (!l.serviceItems || l.serviceItems.length === 0) continue;
    const v = vehicleMap.get(l.vehicleId);
    for (const item of l.serviceItems) {
      serviceItemRows.push([
        item.id,
        l.id,
        l.unitCode ?? v?.unitCode ?? '',
        l.plateNumber ?? v?.plateNumber ?? '',
        l.date,
        l.workshop,
        item.name,
        item.brandType ?? '',
        item.qty,
        item.unit,
        item.unitPrice,
        item.subtotal,
      ]);
    }
  }

  // 5. Vehicle Loans
  const loanHeaders = [
    'ID',
    'Kode Peminjaman',
    'Vehicle ID',
    'ID Unit',
    'Nopol Aktif',
    'Peminjam',
    'Departemen',
    'Keperluan',
    'Waktu Keluar',
    'KM Awal',
    'Catatan Keluar',
    'Foto Keluar',
    'Waktu Kembali',
    'KM Akhir',
    'Jarak Tempuh (KM)',
    'Kondisi Kembali',
    'Catatan Kembali',
    'Foto Kembali',
    'Status',
    'Diserahkan Oleh',
    'Diterima Oleh',
  ];
  const loanRows = db.vehicleLoans.map((loan) => {
    const v = vehicleMap.get(loan.vehicleId);
    return [
      loan.id,
      loan.loanCode,
      loan.vehicleId,
      v?.unitCode ?? '',
      v?.plateNumber ?? '',
      loan.borrowerName,
      loan.department,
      loan.purpose,
      loan.outDateTime,
      loan.startKm,
      loan.outConditionNotes ?? '',
      safeAttachmentLabel(loan.outPhotoDataUrl, loan.outPhotoName),
      loan.returnDateTime ?? '',
      loan.endKm ?? '',
      loan.distanceKm ?? '',
      loan.returnCondition ?? '',
      loan.returnNotes ?? '',
      safeAttachmentLabel(loan.returnPhotoDataUrl, loan.returnPhotoName),
      loan.status,
      loan.createdBy,
      loan.returnedBy ?? '',
    ];
  });

  // 6. Spare Key Logs
  const keyHeaders = [
    'ID',
    'Tanggal',
    'Vehicle ID',
    'ID Unit',
    'Nopol Aktif',
    'Status Kunci',
    'Lokasi Penyimpanan',
    'Diperiksa Oleh',
    'Catatan',
    'Dibuat Pada',
  ];
  const keyRows = db.spareKeyLogs.map((k) => {
    const v = vehicleMap.get(k.vehicleId);
    return [
      k.id,
      k.date,
      k.vehicleId,
      v?.unitCode ?? '',
      v?.plateNumber ?? '',
      k.status,
      k.storageLocation,
      k.checkedBy,
      k.notes,
      k.createdAt,
    ];
  });

  // 7. Placement Locations & Mutations
  const placementLocHeaders = ['ID', 'Nama Lokasi', 'Grup', 'Alias', 'Alamat', 'Aktif'];
  const placementLocRows = placementLocations.map((p) => [
    p.id,
    p.name,
    p.group,
    (p.aliases ?? []).join(', '),
    p.address ?? '',
    boolId(p.isActive),
  ]);

  const mutationHeaders = [
    'ID',
    'Kode Mutasi',
    'Vehicle ID',
    'ID Unit',
    'Nopol Aktif',
    'Dari Lokasi',
    'Ke Lokasi',
    'Tgl Efektif',
    'Alasan',
    'Status Target',
    'PIC',
    'Status Pengajuan',
    'Diajukan Oleh',
    'Disetujui Oleh',
    'Alasan Penolakan',
    'Catatan',
    'Dibuat Pada',
  ];
  const mutationRows = placementMutations.map((m) => [
    m.id,
    m.mutationCode,
    m.vehicleId,
    m.unitCode,
    m.plateNumber,
    m.fromLocation,
    m.toLocation,
    m.effectiveDate,
    m.reason,
    m.targetStatus,
    m.picName,
    m.status,
    m.requestedBy,
    m.approvedBy ?? '',
    m.rejectionReason ?? '',
    m.notes ?? '',
    m.createdAt,
  ]);

  // 8. Building Tickets, Locations & Categories
  const buildingHeaders = [
    'ID',
    'Kode Tiket',
    'Tanggal',
    'Lokasi / Gedung',
    'Area / Ruangan',
    'Kategori',
    'Judul Masalah',
    'Deskripsi',
    'Prioritas',
    'Status',
    'Vendor / Teknisi',
    'Biaya (Rp)',
    'Foto Sebelum',
    'Foto Sesudah',
    'Pelapor',
    'Disetujui Oleh',
    'Catatan Penyelesaian',
    'Diperbarui Pada',
  ];
  const buildingRows = db.buildingTickets.map((t) => [
    t.id,
    t.ticketCode,
    t.date,
    locationMap.get(t.locationId) ?? t.locationId,
    t.area,
    categoryMap.get(t.categoryId) ?? t.categoryId,
    t.title,
    t.description,
    t.priority,
    t.status,
    t.vendorName ?? '',
    t.cost,
    safeAttachmentLabel(t.beforePhotoDataUrl, t.beforePhotoName),
    safeAttachmentLabel(t.afterPhotoDataUrl, t.afterPhotoName),
    t.reportedBy,
    t.approvedBy ?? '',
    t.resolutionNotes ?? '',
    t.updatedAt,
  ]);

  const buildingLocHeaders = ['ID', 'Nama Gedung / Lokasi', 'Alamat', 'Daftar Area'];
  const buildingLocRows = db.locations.map((l) => [
    l.id,
    l.name,
    l.address,
    (l.areas ?? []).join(', '),
  ]);

  const categoryHeaders = ['ID', 'Nama Kategori', 'Deskripsi'];
  const categoryRows = db.categories.map((c) => [c.id, c.name, c.description]);

  const sheets: Array<{ name: string; headers: string[]; rows: Array<Array<string | number>> }> = [
    { name: 'Vehicles', headers: vehicleHeaders, rows: vehicleRows },
    { name: 'Vehicle_Tax_Records', headers: taxHeaders, rows: taxRows },
    { name: 'Field_Audits', headers: auditHeaders, rows: auditRows },
    { name: 'Riwayat_Servis_PP', headers: fleetLogHeaders, rows: fleetLogRows },
    { name: 'Detail_Item_Servis', headers: serviceItemHeaders, rows: serviceItemRows },
    { name: 'Peminjaman_Armada', headers: loanHeaders, rows: loanRows },
    { name: 'Kunci_Cadangan', headers: keyHeaders, rows: keyRows },
    { name: 'Lokasi_Penempatan', headers: placementLocHeaders, rows: placementLocRows },
    { name: 'Mutasi_Penempatan', headers: mutationHeaders, rows: mutationRows },
    { name: 'Tiket_Bangunan', headers: buildingHeaders, rows: buildingRows },
    { name: 'Lokasi_Gedung', headers: buildingLocHeaders, rows: buildingLocRows },
    { name: 'Kategori_Aset', headers: categoryHeaders, rows: categoryRows },
  ];

  const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);

  // Summary sheet placed first for immediate overview
  const summaryRows: Array<Array<string | number>> = [
    ['Aplikasi', resolveAppName(db.settings)],
    ['Organisasi / Klien', resolveOrgName(db.settings)],
    ['Tanggal Unduh', today],
    ['Waktu Unduh (ISO)', new Date().toISOString()],
    ['Sumber Data', meta.dataSourceLabel],
    ['Diekspor Oleh', meta.exportedBy || '-'],
    ['Total Data (baris)', totalRows],
    ['', ''],
    ['Nama Sheet', 'Jumlah Baris'],
    ...sheets.map((s) => [s.name, s.rows.length]),
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    buildWorksheet(['Keterangan', 'Nilai'], summaryRows),
    'Ringkasan'
  );

  for (const sheet of sheets) {
    const ws = buildWorksheet(sheet.headers, sheet.rows);
    XLSX.utils.book_append_sheet(workbook, ws, sheet.name);
  }

  XLSX.writeFile(workbook, fileName);

  return {
    fileName,
    sheetCount: sheets.length + 1,
    totalRows,
  };
}
