import * as XLSX from 'xlsx';
import type {
  BuildingTicket,
  FleetLog,
  FleetRecordType,
  HrgaDatabase,
  PlacementLocation,
  ServiceDocumentStatus,
  ServiceLineItem,
  SpareKeyAuditLog,
  SpareKeyState,
  TicketStatus,
  Vehicle,
  VehicleAvailabilityStatus,
  VehicleLoan,
  VehicleTaxRecord,
  VehicleType,
} from '../types/hrga';
import { generateId, getTodayIsoDate } from '../utils/format';
import {
  normalizeLocationToken,
  resolveCanonicalLocation,
  UNASSIGNED_LOCATION_LABEL,
} from '../utils/placement';
import {
  buildBrandSummaryFromItems,
  buildWorkDescriptionFromItems,
  parseServiceItemsFromExcel,
  sumServiceItemQty,
  sumServiceItems,
} from '../utils/serviceItems';

export const IMPORT_KEEP_UNVERIFIED = '__UNVERIFIED__';

export interface ImportLocationAnalysisItem {
  rawKey: string;
  displayLabel: string;
  rowCount: number;
  confidence: 'exact' | 'alias' | 'fuzzy' | 'empty' | 'unmapped';
  suggestedCanonical: string | null;
}

export function analyzeImportLocations(
  rawRows: Record<string, unknown>[],
  locationHeader: string | undefined,
  locations: PlacementLocation[]
): ImportLocationAnalysisItem[] {
  if (!locationHeader) return [];
  const counts = new Map<string, { displayLabel: string; rowCount: number }>();
  for (const row of rawRows) {
    const rawVal = normalizeStr(row[locationHeader]);
    const key = rawVal ? normalizeLocationToken(rawVal) : '__EMPTY__';
    const existing = counts.get(key);
    if (existing) {
      existing.rowCount += 1;
    } else {
      counts.set(key, { displayLabel: rawVal || '(Kosong)', rowCount: 1 });
    }
  }
  const out: ImportLocationAnalysisItem[] = [];
  for (const [rawKey, info] of counts.entries()) {
    const res =
      rawKey === '__EMPTY__'
        ? { canonical: null, confidence: 'empty' as const }
        : resolveCanonicalLocation(info.displayLabel, locations);
    out.push({
      rawKey,
      displayLabel: info.displayLabel,
      rowCount: info.rowCount,
      confidence: res.confidence,
      suggestedCanonical: res.canonical,
    });
  }
  return out.sort((a, b) => {
    const priority = { unmapped: 0, empty: 1, fuzzy: 2, alias: 3, exact: 4 };
    if (priority[a.confidence] !== priority[b.confidence]) {
      return priority[a.confidence] - priority[b.confidence];
    }
    return b.rowCount - a.rowCount;
  });
}

export type ImportDatasetType =
  | 'vehicles'
  | 'taxRecords'
  | 'fleetLogs'
  | 'vehicleLoans'
  | 'spareKeyLogs'
  | 'buildingTickets';

export type DuplicatePolicy = 'skip' | 'update';

export interface FieldDefinition {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
}

export interface DatasetMeta {
  id: ImportDatasetType;
  label: string;
  description: string;
  columns: string[];
  fields: FieldDefinition[];
  sampleRow: Record<string, string | number>;
}

export const IMPORT_DATASETS: DatasetMeta[] = [
  {
    id: 'vehicles',
    label: 'Master Armada',
    description: 'ID Unit (GA-001), Nopol Aktif/Lama, legalitas BPKB/rangka/mesin, kepemilikan, lokasi dapur & kunci cadangan.',
    columns: [
      'id_unit',
      'nopol_aktif',
      'nopol_lama',
      'kategori',
      'merk_tipe',
      'tipe_bodi',
      'tahun',
      'warna',
      'no_rangka',
      'no_mesin',
      'pemilik_pt',
      'pemegang_asset',
      'no_bpkb',
      'posisi_bpkb',
      'lokasi_dapur',
      'rencana_penempatan',
      'remarks_penempatan',
      'karoseri_ket',
      'stnk_tahunan',
      'plat_5_tahunan',
      'km_terakhir',
      'status_ketersediaan',
      'status_kunci',
      'lokasi_kunci',
      'catatan',
    ],
    fields: [
      { key: 'id_unit', label: 'ID Unit (mis. GA-001)', aliases: ['id_unit', 'kode_unit', 'unit_code', 'id_kendaraan', 'kode_armada', 'kode_aset', 'no_unit'] },
      { key: 'nopol_aktif', label: 'Nopol Aktif', required: true, aliases: ['nopol_aktif', 'plat_nomor', 'plat', 'nopol', 'no_pol', 'no_polisi', 'nomor_polisi', 'no_plat', 'plate', 'plate_number', 'license_plate'] },
      { key: 'nopol_lama', label: 'Nopol Lama', aliases: ['nopol_lama', 'plat_lama', 'no_pol_lama', 'nomor_polisi_lama', 'old_plate', 'prev_plate', 'eks_nopol'] },
      { key: 'kategori', label: 'Kategori (MPV/SUV/dll)', aliases: ['kategori', 'jenis', 'jenis_kendaraan', 'type', 'vehicle_type', 'golongan'] },
      { key: 'merk_tipe', label: 'Jenis / Merk Kendaraan', required: true, aliases: ['jenis_merk_kendaraan', 'merk_tipe', 'merk', 'tipe', 'model', 'kendaraan', 'nama_kendaraan', 'nama_unit', 'brand', 'brand_model', 'vehicle'] },
      { key: 'tipe_bodi', label: 'Tipe Bodi', aliases: ['tipe_bodi', 'bodi', 'body_type', 'model_bodi', 'jenis_bodi', 'karoseri_tipe'] },
      { key: 'tahun', label: 'Tahun Pembuatan', aliases: ['tahun', 'thn', 'year', 'tahun_kendaraan', 'tahun_pembuatan', 'tahun_rakit'] },
      { key: 'warna', label: 'Warna', aliases: ['warna', 'color', 'warna_kendaraan', 'kelir'] },
      { key: 'no_rangka', label: 'No. Rangka', aliases: ['no_rangka', 'nomor_rangka', 'rangka', 'chassis', 'chassis_number', 'vin', 'no_vin'] },
      { key: 'no_mesin', label: 'No. Mesin', aliases: ['no_mesin', 'nomor_mesin', 'mesin', 'engine', 'engine_number', 'no_engine'] },
      { key: 'pemilik_pt', label: 'Pemilik / PT', aliases: ['pemilik_pt', 'pemilik', 'pt', 'perusahaan', 'owner', 'owner_entity', 'nama_pemilik', 'badan_hukum'] },
      { key: 'pemegang_asset', label: 'Pemegang Asset', aliases: ['pemegang_asset', 'pemegang_aset', 'pic_aset', 'asset_holder', 'user_pic', 'pemakai', 'penanggung_jawab'] },
      { key: 'no_bpkb', label: 'No. BPKB', aliases: ['no_bpkb', 'nomor_bpkb', 'bpkb', 'bpkb_number', 'no_dok_bpkb'] },
      { key: 'posisi_bpkb', label: 'Posisi BPKB', aliases: ['posisi_bpkb', 'lokasi_bpkb', 'simpan_bpkb', 'bpkb_location', 'penyimpanan_bpkb', 'status_bpkb'] },
      { key: 'lokasi_dapur', label: 'Lokasi / Dapur Terkini', aliases: ['lokasi_dapur_terkini', 'lokasi_dapur', 'dapur', 'unit_pengguna', 'penempatan', 'lokasi', 'cabang', 'divisi', 'departemen', 'assigned_unit', 'branch'] },
      { key: 'rencana_penempatan', label: 'Alokasi / Rencana Penempatan', aliases: ['rencana_penempatan', 'alokasi_rencana_penempatan', 'alokasi_cabang', 'alokasi', 'home_branch', 'planned_location', 'rencana_alokasi', 'cabang_pemilik'] },
      { key: 'remarks_penempatan', label: 'Remarks / Catatan Penempatan', aliases: ['remarks_penempatan', 'catatan_penempatan', 'placement_remarks', 'remarks', 'remark_penempatan', 'keterangan_penempatan'] },
      { key: 'karoseri_ket', label: 'Karoseri / Ket.', aliases: ['karoseri_ket', 'karoseri', 'spek_karoseri', 'karoseri_notes', 'spesifikasi', 'box_karoseri'] },
      { key: 'stnk_tahunan', label: 'Jatuh Tempo Pajak / STNK Thn', aliases: ['stnk_tahunan', 'jatuh_tempo_pajak_thn', 'stnk', 'pajak', 'jatuh_tempo_stnk', 'jatuh_tempo_pajak', 'tgl_stnk', 'tgl_pajak', 'exp_stnk', 'stnk_due', 'tax_due', 'masa_berlaku_stnk'] },
      { key: 'plat_5_tahunan', label: 'Berlaku STNK 5 Thn', aliases: ['plat_5_tahunan', 'berlaku_stnk_5_thn', 'plat_5_thn', 'ganti_plat', 'stnk_5_tahunan', 'stnk_5th', 'plate_5_year', 'exp_plat'] },
      { key: 'km_terakhir', label: 'KM / Odometer Terakhir', aliases: ['km_terakhir', 'km', 'odometer', 'odo', 'kilometer', 'last_km', 'last_odometer'] },
      { key: 'status_ketersediaan', label: 'Status Ketersediaan', aliases: ['status_ketersediaan', 'status_unit', 'ketersediaan', 'status_armada', 'availability', 'status'] },
      { key: 'status_kunci', label: 'Status Kunci Cadangan', aliases: ['status_kunci', 'kunci_cadangan', 'kunci', 'spare_key', 'spare_key_status'] },
      { key: 'lokasi_kunci', label: 'Lokasi Kunci Cadangan', aliases: ['lokasi_kunci', 'tempat_kunci', 'simpan_kunci', 'key_location', 'lokasi_penyimpanan'] },
      { key: 'catatan', label: 'Catatan', aliases: ['catatan', 'keterangan', 'ket', 'note', 'notes'] },
    ],
    sampleRow: {
      id_unit: 'GA-008',
      nopol_aktif: 'B 8899 HRG',
      nopol_lama: 'D 1122 ABC',
      kategori: 'Pickup / Box',
      merk_tipe: 'Daihatsu Gran Max 1.5 Blind Van',
      tipe_bodi: 'Box Pendingin',
      tahun: 2024,
      warna: 'Putih',
      no_rangka: 'MHKV1AA2JMK009876',
      no_mesin: '3SZDE123456',
      pemilik_pt: 'PT Kuliner Nusantara Sejahtera',
      pemegang_asset: 'Tim Logistik Dapur Pusat',
      no_bpkb: 'P-01234567',
      posisi_bpkb: 'Brankas Finance HO',
      lokasi_dapur: 'Pool / Garasi Pusat',
      rencana_penempatan: 'Dapur Pusat — Cakung',
      remarks_penempatan: 'Unit milik Dapur Cakung, parkir sementara di Pool menunggu karoseri selesai',
      karoseri_ket: 'Karoseri Thermo King standar food grade',
      stnk_tahunan: '2027-05-20',
      plat_5_tahunan: '2029-05-20',
      km_terakhir: 12500,
      status_ketersediaan: 'Tersedia di Garasi',
      status_kunci: 'Ada',
      lokasi_kunci: 'Brankas HRGA · Rak A-03',
      catatan: 'Unit baru pengadaan Q2',
    },
  },
  {
    id: 'taxRecords',
    label: 'Pajak & Legal',
    description: 'Jadwal STNK 5 tahunan, pajak tahunan, nominal budget (Rp), bulan permintaan dana & lokasi dapur.',
    columns: [
      'id_unit',
      'nopol_aktif',
      'nopol_lama',
      'stnk_5_thn',
      'jatuh_tempo_pajak',
      'nominal_budget',
      'bulan_permintaan_dana',
      'tahun_budget',
      'lokasi_dapur',
      'catatan',
    ],
    fields: [
      { key: 'id_unit', label: 'ID Unit (mis. GA-001)', aliases: ['id_unit', 'kode_unit', 'unit_code', 'id_kendaraan', 'kode_armada', 'no_unit'] },
      { key: 'nopol_aktif', label: 'Nopol Aktif', aliases: ['nopol_aktif', 'plat_nomor', 'plat', 'nopol', 'no_pol', 'no_polisi', 'nomor_polisi', 'plate', 'plate_number'] },
      { key: 'nopol_lama', label: 'Nopol Lama', aliases: ['nopol_lama', 'plat_lama', 'no_pol_lama', 'old_plate'] },
      { key: 'stnk_5_thn', label: 'Berlaku STNK 5 Thn', aliases: ['berlaku_stnk_5_thn', 'stnk_5_thn', 'stnk_5_tahunan', 'plat_5_tahunan', 'plat_5_thn', 'ganti_plat', 'exp_stnk_5th'] },
      { key: 'jatuh_tempo_pajak', label: 'Jatuh Tempo Pajak Thn', required: true, aliases: ['jatuh_tempo_pajak_thn', 'jatuh_tempo_pajak', 'pajak_tahunan', 'tgl_pajak', 'jatuh_tempo_stnk', 'stnk_tahunan', 'exp_pajak', 'tax_due'] },
      { key: 'nominal_budget', label: 'Nominal Pajak / Budget (Rp)', aliases: ['nominal_pajak_budget', 'nominal_budget', 'nominal_pajak', 'budget_pajak', 'budget', 'biaya_pajak', 'nominal', 'biaya', 'amount'] },
      { key: 'bulan_permintaan_dana', label: 'Bulan Permintaan Dana', aliases: ['bulan_permintaan_dana', 'bulan_pengajuan', 'bulan_budget', 'bulan_dana', 'bulan', 'request_month'] },
      { key: 'tahun_budget', label: 'Tahun Budget', aliases: ['tahun_budget', 'thn_budget', 'tahun', 'budget_year', 'periode_tahun'] },
      { key: 'lokasi_dapur', label: 'Lokasi Dapur', aliases: ['lokasi_dapur', 'dapur', 'lokasi', 'cabang', 'penempatan', 'unit_pengguna', 'kitchen_location'] },
      { key: 'catatan', label: 'Catatan', aliases: ['catatan', 'keterangan', 'ket', 'notes', 'remarks'] },
    ],
    sampleRow: {
      id_unit: 'GA-001',
      nopol_aktif: 'B 1248 SJK',
      nopol_lama: '',
      stnk_5_thn: '2028-04-15',
      jatuh_tempo_pajak: '2027-04-15',
      nominal_budget: 4250000,
      bulan_permintaan_dana: 'Maret',
      tahun_budget: 2027,
      lokasi_dapur: 'Dapur Pusat — Cakung',
      catatan: 'Pengajuan dana pajak tahunan H-30',
    },
  },
  {
    id: 'fleetLogs',
    label: 'History Servis & PP',
    description: 'Log servis, sparepart, qty, merk/tipe, biaya (Rp), bengkel/vendor, serta status PP Rencana vs Selesai.',
    columns: [
      'kode_log',
      'id_unit',
      'nopol_aktif',
      'tanggal',
      'km_servis',
      'uraian_pekerjaan',
      'qty',
      'merk_tipe_part',
      'biaya',
      'biaya_tambahan',
      'rincian_item',
      'bengkel',
      'status_dokumen',
      'jenis_catatan',
      'catatan',
      'petugas',
    ],
    fields: [
      { key: 'kode_log', label: 'Kode / ID Log', aliases: ['kode_log', 'id', 'kode', 'no_nota', 'no_pp', 'no_wo', 'no_spk', 'ref', 'invoice'] },
      { key: 'id_unit', label: 'ID Unit (mis. GA-001)', aliases: ['id_unit', 'kode_unit', 'unit_code', 'id_kendaraan', 'kode_armada', 'no_unit'] },
      { key: 'nopol_aktif', label: 'Nopol Aktif', aliases: ['nopol_aktif', 'plat_nomor', 'plat', 'nopol', 'no_pol', 'no_polisi', 'nomor_polisi', 'plate'] },
      { key: 'tanggal', label: 'Tanggal', required: true, aliases: ['tanggal', 'tgl', 'date', 'tgl_servis', 'tanggal_servis', 'tgl_transaksi', 'tgl_pp'] },
      { key: 'km_servis', label: 'KM Servis', aliases: ['km_servis', 'km', 'odometer', 'odo', 'kilometer'] },
      { key: 'uraian_pekerjaan', label: 'Uraian Pekerjaan / Sparepart', aliases: ['uraian_pekerjaan_sparepart', 'uraian_pekerjaan', 'uraian', 'sparepart', 'item_pekerjaan', 'pekerjaan_detail', 'pekerjaan', 'item', 'deskripsi'] },
      { key: 'qty', label: 'Qty', aliases: ['qty', 'jumlah_unit', 'kuantitas', 'jml', 'quantity'] },
      { key: 'merk_tipe_part', label: 'Merk / Tipe (Sparepart)', aliases: ['merk_tipe', 'merk_tipe_part', 'merk_part', 'tipe_part', 'merek_sparepart', 'brand_part', 'part_brand'] },
      { key: 'biaya', label: 'Biaya (Rp)', aliases: ['biaya', 'nominal', 'total', 'harga', 'jumlah', 'cost', 'amount', 'total_biaya'] },
      { key: 'biaya_tambahan', label: 'Biaya Tambahan / Diskon (Rp)', aliases: ['biaya_tambahan', 'biaya_tambahan_diskon', 'diskon', 'adjustment', 'additional_cost'] },
      { key: 'rincian_item', label: 'Rincian Multi-Item (Opsional)', aliases: ['rincian_item', 'rincian_item_sparepart_jasa', 'detail_item', 'service_items', 'item_servis', 'daftar_item', 'sparepart_detail', 'detail_sparepart'] },
      { key: 'bengkel', label: 'Bengkel / Vendor', aliases: ['bengkel_vendor', 'bengkel', 'vendor', 'tempat', 'lokasi', 'workshop', 'toko', 'samsat'] },
      { key: 'status_dokumen', label: 'Status Dokumen (PP Rencana / Selesai)', aliases: ['status_dokumen', 'status_pp', 'dokumen', 'document_status', 'jenis_pp', 'tahap_pp'] },
      { key: 'jenis_catatan', label: 'Jenis Catatan', aliases: ['jenis_catatan', 'jenis', 'kategori', 'type', 'record_type', 'layanan'] },
      { key: 'status', label: 'Status Tiket (Opsional)', aliases: ['status', 'state', 'progress'] },
      { key: 'catatan', label: 'Catatan Tambahan', aliases: ['catatan', 'rincian', 'keterangan', 'ket', 'notes'] },
      { key: 'petugas', label: 'Petugas / PIC', aliases: ['petugas', 'pic', 'dicatat_oleh', 'admin', 'driver', 'supir', 'created_by'] },
    ],
    sampleRow: {
      kode_log: 'FLG-IMP-001',
      id_unit: 'GA-001',
      nopol_aktif: 'B 1248 SJK',
      tanggal: getTodayIsoDate(),
      km_servis: 48900,
      uraian_pekerjaan: 'Ganti oli mesin & filter oli',
      qty: 5,
      merk_tipe_part: 'TMO 5W-30 Full Synthetic, Toyota Genuine',
      biaya: 885000,
      biaya_tambahan: 0,
      rincian_item: 'Oli Mesin [TMO 5W-30] x4 liter @150000; Filter Oli [Toyota Genuine] x1 pcs @85000; Jasa Ganti Oli x1 jasa @200000',
      bengkel: 'Auto2000 Sudirman',
      status_dokumen: 'Selesai (PP & History)',
      jenis_catatan: 'Servis Berkala',
      catatan: 'Pekerjaan selesai sesuai SPK',
      petugas: 'Budi Santoso (GA)',
    },
  },
  {
    id: 'vehicleLoans',
    label: 'Log Peminjaman Unit',
    description: 'Riwayat peminjaman dan pengembalian kendaraan cadangan / garasi.',
    columns: [
      'kode_pinjam',
      'plat_nomor',
      'nama_peminjam',
      'divisi',
      'keperluan',
      'waktu_keluar',
      'km_awal',
      'waktu_kembali',
      'km_akhir',
      'kondisi_kembali',
      'status',
      'catatan',
    ],
    fields: [
      { key: 'kode_pinjam', label: 'Kode Pinjam', aliases: ['kode_pinjam', 'kode', 'id', 'no_pinjam', 'loan_code'] },
      { key: 'plat_nomor', label: 'Plat Nomor', required: true, aliases: ['plat_nomor', 'plat', 'nopol', 'no_polisi', 'plate'] },
      { key: 'nama_peminjam', label: 'Nama Peminjam', required: true, aliases: ['nama_peminjam', 'peminjam', 'nama', 'driver', 'pengguna', 'borrower'] },
      { key: 'divisi', label: 'Divisi / Dept', aliases: ['divisi', 'departemen', 'dept', 'unit', 'bagian', 'department'] },
      { key: 'keperluan', label: 'Keperluan / Tujuan', aliases: ['keperluan', 'tujuan', 'agenda', 'purpose', 'keterangan'] },
      { key: 'waktu_keluar', label: 'Tanggal/Jam Keluar', required: true, aliases: ['waktu_keluar', 'tgl_keluar', 'tanggal_keluar', 'tgl_pinjam', 'out_date', 'tanggal', 'tgl'] },
      { key: 'km_awal', label: 'KM Awal', aliases: ['km_awal', 'odo_awal', 'start_km', 'km_keluar'] },
      { key: 'waktu_kembali', label: 'Tanggal/Jam Kembali', aliases: ['waktu_kembali', 'tgl_kembali', 'tanggal_kembali', 'return_date'] },
      { key: 'km_akhir', label: 'KM Akhir', aliases: ['km_akhir', 'odo_akhir', 'end_km', 'km_kembali'] },
      { key: 'kondisi_kembali', label: 'Kondisi Kembali', aliases: ['kondisi_kembali', 'kondisi', 'condition'] },
      { key: 'status', label: 'Status (Aktif/Selesai)', aliases: ['status', 'state'] },
      { key: 'catatan', label: 'Catatan', aliases: ['catatan', 'ket', 'notes', 'remarks'] },
    ],
    sampleRow: {
      kode_pinjam: 'PMJ-IMP-001',
      plat_nomor: 'B 1248 SJK',
      nama_peminjam: 'Andi Wijaya',
      divisi: 'Operasional',
      keperluan: 'Survey lokasi vendor Tangerang',
      waktu_keluar: `${getTodayIsoDate()}T08:00`,
      km_awal: 48250,
      waktu_kembali: `${getTodayIsoDate()}T16:30`,
      km_akhir: 48340,
      kondisi_kembali: 'Baik',
      status: 'Selesai',
      catatan: 'BBM kembali penuh',
    },
  },
  {
    id: 'spareKeyLogs',
    label: 'Audit Cek Kunci Cadangan',
    description: 'Riwayat pemeriksaan keberadaan dan lokasi penyimpanan kunci cadangan unit.',
    columns: ['tanggal', 'plat_nomor', 'status_kunci', 'lokasi_penyimpanan', 'pemeriksa', 'catatan'],
    fields: [
      { key: 'tanggal', label: 'Tanggal Cek', required: true, aliases: ['tanggal', 'tgl', 'tgl_cek', 'date', 'tanggal_audit'] },
      { key: 'plat_nomor', label: 'Plat Nomor', required: true, aliases: ['plat_nomor', 'plat', 'nopol', 'no_polisi', 'plate'] },
      { key: 'status_kunci', label: 'Status Kunci (Ada/Tidak Ada/Hilang)', required: true, aliases: ['status_kunci', 'status', 'kondisi', 'ada_tidak', 'keberadaan'] },
      { key: 'lokasi_penyimpanan', label: 'Lokasi Penyimpanan', aliases: ['lokasi_penyimpanan', 'lokasi', 'tempat', 'storage', 'brankas', 'pic_kunci'] },
      { key: 'pemeriksa', label: 'Pemeriksa', aliases: ['pemeriksa', 'petugas', 'checker', 'pic', 'auditor'] },
      { key: 'catatan', label: 'Catatan', aliases: ['catatan', 'keterangan', 'ket', 'notes'] },
    ],
    sampleRow: {
      tanggal: getTodayIsoDate(),
      plat_nomor: 'B 1248 SJK',
      status_kunci: 'Ada',
      lokasi_penyimpanan: 'Brankas HRGA · Rak A-01',
      pemeriksa: 'Budi Santoso (GA)',
      catatan: 'Kunci dan remote utuh',
    },
  },
  {
    id: 'buildingTickets',
    label: 'Master & Riwayat Bangunan',
    description: 'Tiket kerusakan & perbaikan gedung (lokasi baru otomatis ditambahkan bila belum ada).',
    columns: [
      'kode_tiket',
      'tanggal',
      'nama_gedung',
      'area_ruangan',
      'kategori',
      'judul',
      'deskripsi',
      'prioritas',
      'status',
      'vendor',
      'biaya',
      'pelapor',
      'catatan_penyelesaian',
    ],
    fields: [
      { key: 'kode_tiket', label: 'Kode Tiket', aliases: ['kode_tiket', 'kode', 'id', 'no_tiket', 'ticket_code'] },
      { key: 'tanggal', label: 'Tanggal', required: true, aliases: ['tanggal', 'tgl', 'date', 'tgl_lapor'] },
      { key: 'nama_gedung', label: 'Nama Gedung / Lokasi', required: true, aliases: ['nama_gedung', 'gedung', 'lokasi', 'cabang', 'building', 'location', 'kantor'] },
      { key: 'area_ruangan', label: 'Area / Ruangan', aliases: ['area_ruangan', 'area', 'ruangan', 'ruang', 'lantai', 'room'] },
      { key: 'kategori', label: 'Kategori Aset', aliases: ['kategori', 'jenis', 'category', 'bidang'] },
      { key: 'judul', label: 'Judul Kerusakan / Pekerjaan', required: true, aliases: ['judul', 'masalah', 'pekerjaan', 'item', 'title', 'kerusakan', 'keluhan'] },
      { key: 'deskripsi', label: 'Deskripsi / Rincian', aliases: ['deskripsi', 'rincian', 'detail', 'description', 'uraian'] },
      { key: 'prioritas', label: 'Prioritas', aliases: ['prioritas', 'urgensi', 'priority'] },
      { key: 'status', label: 'Status', aliases: ['status', 'state', 'progress'] },
      { key: 'vendor', label: 'Vendor / Teknisi', aliases: ['vendor', 'teknisi', 'kontraktor', 'bengkel', 'pelaksana'] },
      { key: 'biaya', label: 'Biaya (Rp)', aliases: ['biaya', 'nominal', 'total', 'harga', 'cost', 'amount'] },
      { key: 'pelapor', label: 'Pelapor', aliases: ['pelapor', 'pic', 'reporter', 'nama_pelapor'] },
      { key: 'catatan_penyelesaian', label: 'Catatan Penyelesaian', aliases: ['catatan_penyelesaian', 'catatan', 'keterangan', 'hasil', 'solusi', 'resolution', 'notes'] },
    ],
    sampleRow: {
      kode_tiket: 'BLD-IMP-001',
      tanggal: getTodayIsoDate(),
      nama_gedung: 'Gedung Kantor Pusat (Sudirman)',
      area_ruangan: 'Lobi Utama',
      kategori: 'AC & Tata Udara',
      judul: 'Cuci AC rutin lobi utama',
      deskripsi: 'Perawatan triwulan 2 unit AC cassette lobi.',
      prioritas: 'Sedang',
      status: 'Selesai / Disetujui',
      vendor: 'CV Sejuk Teknik Jaya',
      biaya: 550000,
      pelapor: 'Rina Kusuma (Admin GA)',
      catatan_penyelesaian: 'Selesai dibersihkan dan suhu normal',
    },
  },
];

export interface RawSpreadsheetData {
  headers: string[];
  rawRows: Record<string, unknown>[];
}

export interface ParsedImportRow {
  rowNumber: number;
  raw: Record<string, unknown>;
  status: 'valid' | 'error' | 'duplicate';
  errors: string[];
  summary: string;
  normalized: Record<string, unknown>;
  duplicateKey?: string;
}

export interface ImportApplySummary {
  inserted: number;
  updated: number;
  skipped: number;
  errors: number;
}

export interface ImportExceptionRow {
  rowNumber: number;
  status: 'error' | 'duplicate';
  reason: string;
  raw: Record<string, unknown>;
}

export interface ImportCommitResult {
  summary: ImportApplySummary;
  exceptionRows: ImportExceptionRow[];
}

export interface VehicleImportChange {
  rowNumber: number;
  raw: Record<string, unknown>;
  vehicle: Vehicle;
  action: 'insert' | 'update';
}

export interface ImportExceptionReport {
  generatedAt: string;
  datasetType: ImportDatasetType;
  datasetLabel: string;
  fileName: string;
  unmappedHeaders: string[];
  appendedToNotes: boolean;
  summary: ImportApplySummary;
  exceptionRows: ImportExceptionRow[];
}

function normalizeUnitCode(val: unknown): string {
  return String(val ?? '').trim().toUpperCase();
}

function findVehicleMatchIndex(
  vehicles: Vehicle[],
  unitCodeRaw: string,
  plateRaw: string,
  oldPlateRaw = ''
): number {
  const code = normalizeUnitCode(unitCodeRaw);
  if (code) {
    const byCode = vehicles.findIndex((v) => normalizeUnitCode(v.unitCode) === code);
    if (byCode >= 0) return byCode;
    const byId = vehicles.findIndex((v) => normalizeUnitCode(v.id) === code);
    if (byId >= 0) return byId;
  }
  const p = normPlate(plateRaw);
  if (p) {
    const byPlate = vehicles.findIndex((v) => normPlate(v.plateNumber) === p);
    if (byPlate >= 0) return byPlate;
    const byOld = vehicles.findIndex((v) => v.oldPlateNumber && normPlate(v.oldPlateNumber) === p);
    if (byOld >= 0) return byOld;
  }
  const op = normPlate(oldPlateRaw);
  if (op) {
    const byOld = vehicles.findIndex((v) => v.oldPlateNumber && normPlate(v.oldPlateNumber) === op);
    if (byOld >= 0) return byOld;
    const byPlate = vehicles.findIndex((v) => normPlate(v.plateNumber) === op);
    if (byPlate >= 0) return byPlate;
  }
  return -1;
}

function normalizeHeaderToken(h: string): string {
  return h
    .toLowerCase()
    .trim()
    .replace(/[\s\-./]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function normalizeStr(val: unknown): string {
  return String(val ?? '').trim();
}

function parseNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  const str = normalizeStr(val);
  if (!str) return 0;
  const digits = str.replace(/[^\d-]/g, '');
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  return Number.isSafeInteger(num) ? num : null;
}

function parseIsoDate(val: unknown): string | null {
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (!parsed) return null;
    return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
  }
  const str = normalizeStr(val);
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const iso = str.slice(0, 10);
    const d = new Date(`${iso}T00:00:00`);
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    const d = new Date(`${iso}T00:00:00`);
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  return null;
}

function parseIsoDateTime(val: unknown): string | null {
  const str = normalizeStr(val);
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) return str.slice(0, 16);
  const spaceDt = str.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})/);
  if (spaceDt) return `${spaceDt[1]}T${spaceDt[2].padStart(5, '0')}`;
  const dateOnly = parseIsoDate(val);
  return dateOnly ? `${dateOnly}T08:00` : null;
}

function mapSpareKeyStateAlias(rawVal: string): SpareKeyState | null {
  const low = rawVal.trim().toLowerCase();
  if (!low) return 'Ada';
  if (['ada', 'tersedia', 'ready', 'ok', 'yes', 'ya', 'tersedia di lemari hrga', 'brankas'].some((k) => low.includes(k))) {
    return 'Ada';
  }
  if (['hilang', 'lost', 'kosong', 'rusak'].some((k) => low.includes(k))) {
    return 'Hilang';
  }
  if (['tidak', 'dipinjam', 'belum', 'no', 'absent', 'missing', 'keluar'].some((k) => low.includes(k))) {
    return 'Tidak Ada';
  }
  return null;
}

function mapRecordTypeAlias(rawVal: string): FleetRecordType {
  const low = rawVal.trim().toLowerCase();
  if (low.includes('pajak') || low.includes('stnk') || low.includes('tax')) return 'Pajak / STNK';
  if (low.includes('inspeksi') || low.includes('cek') || low.includes('check')) return 'Inspeksi Rutin';
  if (low.includes('suku cadang') || low.includes('spare') || low.includes('part') || low.includes('ban') || low.includes('kampas') || low.includes('oli')) {
    return 'Ganti Suku Cadang';
  }
  if (low.includes('perbaikan') || low.includes('repair') || low.includes('rusak')) return 'Perbaikan';
  return 'Servis Berkala';
}

function mapStatusAlias(rawVal: string, fallback: TicketStatus): TicketStatus {
  const low = rawVal.trim().toLowerCase();
  if (!low) return fallback;
  if (low.includes('selesai') || low.includes('setuju') || low.includes('approve') || low.includes('done') || low.includes('lunas') || low.includes('closed')) {
    return 'Selesai / Disetujui';
  }
  if (low.includes('verifikasi') || low.includes('pending') || low.includes('tunggu') || low.includes('review')) {
    return 'Menunggu Verifikasi';
  }
  if (low.includes('proses') || low.includes('progress') || low.includes('kerja')) return 'Proses';
  if (low.includes('baru') || low.includes('open') || low.includes('new')) return 'Baru';
  return fallback;
}

function mapDocumentStatusAlias(rawVal: string, statusFallback: TicketStatus): ServiceDocumentStatus {
  const low = rawVal.trim().toLowerCase();
  if (low.includes('selesai') || low.includes('history') || low.includes('realisasi') || low.includes('lunas') || low.includes('done') || low.includes('closed')) {
    return 'Selesai (PP & History)';
  }
  if (low.includes('rencana') || low.includes('plan') || low.includes('draft') || low.includes('pengajuan')) {
    return 'PP Rencana';
  }
  return statusFallback === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana';
}

function normPlate(val: string): string {
  return val.trim().toUpperCase().replace(/\s+/g, ' ');
}

function deriveMonthNameId(isoDate: string): string {
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const m = Number.parseInt(isoDate.slice(5, 7), 10);
  return months[Math.max(0, Math.min(11, (Number.isFinite(m) ? m : 1) - 1))] ?? 'Januari';
}

function inferVehicleType(raw: string): VehicleType {
  const low = raw.trim().toLowerCase();
  if (low.includes('pickup') || low.includes('box') || low.includes('blind') || low.includes('van') || low.includes('truck') || low.includes('engkel') || low.includes('cdd')) {
    return 'Pickup / Box';
  }
  if (low.includes('minibus') || low.includes('hiace') || low.includes('elf') || low.includes('bus')) return 'Minibus';
  if (low.includes('suv')) return 'SUV';
  if (low.includes('sedan')) return 'Sedan';
  if (low.includes('motor') || low.includes('roda 2')) return 'Motor Operasional';
  return 'MPV';
}

export function downloadImportTemplate(type: ImportDatasetType, format: 'xlsx' | 'csv' = 'xlsx'): void {
  const meta = IMPORT_DATASETS.find((d) => d.id === type);
  if (!meta) return;
  const worksheet = XLSX.utils.json_to_sheet([meta.sampleRow], { header: meta.columns });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, meta.id);

  if (format === 'csv') {
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-${meta.id}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    XLSX.writeFile(workbook, `template-${meta.id}.xlsx`);
  }
}

/**
 * Reads any raw Excel (.xlsx/.xls) or CSV file without enforcing template columns.
 */
export async function readRawSpreadsheet(file: File): Promise<RawSpreadsheetData> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return { headers: [], rawRows: [] };

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: '' });
  if (matrix.length === 0) return { headers: [], rawRows: [] };

  // Find the first non-empty row as header row (handles legacy Excel files with blank title rows)
  const headerIdx = matrix.findIndex(
    (r) => Array.isArray(r) && r.some((cell) => normalizeStr(cell) !== '')
  );
  if (headerIdx < 0) return { headers: [], rawRows: [] };

  const headerRow = matrix[headerIdx] as unknown[];
  const headers = headerRow
    .map((h, i) => normalizeStr(h) || `Kolom_${i + 1}`)
    .filter((h, i, arr) => {
      // Keep non-blank or columns that have data below
      if (!h.startsWith('Kolom_')) return true;
      return matrix.slice(headerIdx + 1).some((row) => normalizeStr((row as unknown[])[i]) !== '');
    });

  const rawRows: Record<string, unknown>[] = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] as unknown[];
    if (!Array.isArray(rowArr)) continue;
    const isEmpty = rowArr.every((cell) => normalizeStr(cell) === '');
    if (isEmpty) continue;
    const obj: Record<string, unknown> = {};
    headerRow.forEach((h, i) => {
      const key = normalizeStr(h) || `Kolom_${i + 1}`;
      if (headers.includes(key)) {
        obj[key] = rowArr[i] ?? '';
      }
    });
    rawRows.push(obj);
  }

  return { headers, rawRows };
}

/**
 * Automatically maps arbitrary Excel headers to system fields using ID/EN aliases.
 */
export function suggestColumnMapping(
  headers: string[],
  datasetType: ImportDatasetType
): Record<string, string> {
  const meta = IMPORT_DATASETS.find((d) => d.id === datasetType);
  if (!meta) return {};
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();

  // Pass 1: exact normalized match against field key or aliases
  for (const field of meta.fields) {
    const aliasTokens = new Set(field.aliases.map(normalizeHeaderToken));
    const exact = headers.find((h) => !usedHeaders.has(h) && aliasTokens.has(normalizeHeaderToken(h)));
    if (exact) {
      mapping[field.key] = exact;
      usedHeaders.add(exact);
    }
  }

  // Pass 2: fuzzy substring match for remaining unmapped fields
  for (const field of meta.fields) {
    if (mapping[field.key]) continue;
    const aliasTokens = field.aliases.map(normalizeHeaderToken).filter((t) => t.length >= 3);
    const partial = headers.find((h) => {
      if (usedHeaders.has(h)) return false;
      const token = normalizeHeaderToken(h);
      return aliasTokens.some((alias) => token.includes(alias) || alias.includes(token));
    });
    if (partial) {
      mapping[field.key] = partial;
      usedHeaders.add(partial);
    }
  }

  return mapping;
}

export function getUnmappedHeaders(headers: string[], mapping: Record<string, string>): string[] {
  const mappedSet = new Set(Object.values(mapping).filter(Boolean));
  return headers.filter((h) => !mappedSet.has(h));
}

function buildExtraNotes(
  raw: Record<string, unknown>,
  unmappedHeaders: string[],
  appendUnmappedToNotes: boolean
): string {
  if (!appendUnmappedToNotes || unmappedHeaders.length === 0) return '';
  const extras = unmappedHeaders
    .map((h) => {
      const val = normalizeStr(raw[h]);
      return val ? `${h}: ${val}` : '';
    })
    .filter(Boolean);
  return extras.length > 0 ? `[Data Tambahan Excel] ${extras.join(' | ')}` : '';
}

function joinNotes(base: string, extra: string): string {
  const cleanBase = base && base !== '-' ? base : '';
  if (cleanBase && extra) return `${cleanBase}\n${extra}`;
  return cleanBase || extra || '-';
}

export function evaluateMappedRows(
  rawRows: Record<string, unknown>[],
  datasetType: ImportDatasetType,
  mapping: Record<string, string>,
  unmappedHeaders: string[],
  appendUnmappedToNotes: boolean,
  db: HrgaDatabase,
  locationOverrides: Record<string, string> = {}
): ParsedImportRow[] {
  const placementLocations = db.placementLocations ?? [];

  const resolveImportedLocation = (rawLoc: string) => {
    const clean = rawLoc.trim();
    const key = clean ? normalizeLocationToken(clean) : '__EMPTY__';
    const override = locationOverrides[key];
    if (override === IMPORT_KEEP_UNVERIFIED) {
      return {
        assignedUnit: clean || UNASSIGNED_LOCATION_LABEL,
        needsVerification: true,
        rawImportedLocation: clean || '(Kosong)',
        matchNote: 'Ditandai Perlu Verifikasi',
      };
    }
    if (override) {
      return {
        assignedUnit: override,
        needsVerification: false,
        rawImportedLocation: undefined,
        matchNote: clean && normalizeLocationToken(clean) !== normalizeLocationToken(override)
          ? `Dinormalisasi: "${clean}" → "${override}"`
          : undefined,
      };
    }
    const res = resolveCanonicalLocation(clean, placementLocations);
    if (res.canonical) {
      return {
        assignedUnit: res.canonical,
        needsVerification: false,
        rawImportedLocation: undefined,
        matchNote:
          res.confidence === 'alias' || res.confidence === 'fuzzy'
            ? `Dinormalisasi: "${clean}" → "${res.canonical}"`
            : undefined,
      };
    }
    return {
      assignedUnit: clean ? UNASSIGNED_LOCATION_LABEL : UNASSIGNED_LOCATION_LABEL,
      needsVerification: true,
      rawImportedLocation: clean || '(Kosong)',
      matchNote: clean
        ? `Lokasi "${clean}" belum terdaftar (ditandai Perlu Verifikasi)`
        : 'Lokasi kosong (ditandai Perlu Verifikasi)',
    };
  };

  const existingPlateMap = new Map<string, Vehicle>();
  const existingOldPlateMap = new Map<string, Vehicle>();
  const existingUnitCodeMap = new Map<string, Vehicle>();
  const existingVehicleIdMap = new Map<string, Vehicle>();
  for (const v of db.vehicles) {
    existingPlateMap.set(normPlate(v.plateNumber), v);
    if (v.oldPlateNumber) existingOldPlateMap.set(normPlate(v.oldPlateNumber), v);
    if (v.unitCode) existingUnitCodeMap.set(normalizeUnitCode(v.unitCode), v);
    if (v.id) existingVehicleIdMap.set(normalizeUnitCode(v.id), v);
  }
  const resolveVehicle = (unitCodeRaw: string, plateRaw: string, oldPlateRaw = ''): Vehicle | undefined => {
    const code = normalizeUnitCode(unitCodeRaw);
    if (code && existingUnitCodeMap.has(code)) return existingUnitCodeMap.get(code);
    if (code && existingVehicleIdMap.has(code)) return existingVehicleIdMap.get(code);
    const p = normPlate(plateRaw);
    if (p && existingPlateMap.has(p)) return existingPlateMap.get(p);
    if (p && existingOldPlateMap.has(p)) return existingOldPlateMap.get(p);
    const op = normPlate(oldPlateRaw);
    if (op && existingOldPlateMap.has(op)) return existingOldPlateMap.get(op);
    if (op && existingPlateMap.has(op)) return existingPlateMap.get(op);
    return undefined;
  };

  const existingTaxKeys = new Set(
    (db.taxRecords ?? []).map((t) => `${t.vehicleId}|${t.budgetYear}|${t.annualTaxDueDate}`)
  );
  const existingFleetLogIds = new Set(db.fleetLogs.map((l) => l.id.trim().toUpperCase()));
  const existingLoanCodes = new Set(db.vehicleLoans.map((l) => l.loanCode.trim().toUpperCase()));
  const existingKeyLogKeys = new Set(
    db.spareKeyLogs.map((k) => {
      const plate = db.vehicles.find((v) => v.id === k.vehicleId)?.plateNumber ?? '';
      return `${k.date}|${normPlate(plate)}`;
    })
  );
  const existingTicketCodes = new Set(
    db.buildingTickets.map((t) => t.ticketCode.trim().toUpperCase())
  );

  const validAvailability: VehicleAvailabilityStatus[] = [
    'Tersedia di Garasi',
    'Sedang Dipinjam',
    'Servis/Bengkel',
    'Nonaktif',
  ];

  const getField = (raw: Record<string, unknown>, key: string): unknown => {
    const header = mapping[key];
    if (!header) return '';
    return raw[header] ?? '';
  };

  return rawRows.map((raw, idx) => {
    const rowNumber = idx + 2;
    const errors: string[] = [];
    const extraNotes = buildExtraNotes(raw, unmappedHeaders, appendUnmappedToNotes);

    if (datasetType === 'vehicles') {
      const unitCode = normalizeUnitCode(getField(raw, 'id_unit'));
      const plate = normPlate(normalizeStr(getField(raw, 'nopol_aktif')));
      const oldPlate = normPlate(normalizeStr(getField(raw, 'nopol_lama')));
      const brandModel = normalizeStr(getField(raw, 'merk_tipe'));
      const kategoriRaw = normalizeStr(getField(raw, 'kategori')) || 'MPV';
      const tahun = parseNumber(getField(raw, 'tahun')) ?? new Date().getFullYear();
      const stnkRaw = getField(raw, 'stnk_tahunan');
      const stnkDue = stnkRaw === '' ? getTodayIsoDate() : parseIsoDate(stnkRaw);
      const plate5Raw = getField(raw, 'plat_5_tahunan');
      const plate5 = plate5Raw === '' ? stnkDue : parseIsoDate(plate5Raw);
      const kmRaw = getField(raw, 'km_terakhir');
      const km = kmRaw === '' ? 0 : parseNumber(kmRaw);
      const avail = normalizeStr(getField(raw, 'status_ketersediaan')) || 'Tersedia di Garasi';
      const keyStateMapped = mapSpareKeyStateAlias(normalizeStr(getField(raw, 'status_kunci')));

      if (!plate) errors.push('Nopol Aktif kosong');
      if (!brandModel) errors.push('Jenis / Merk kendaraan kosong');
      if (stnkRaw !== '' && !stnkDue) {
        errors.push('Format tanggal STNK tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY)');
      }
      if (km === null || km < 0) errors.push('Nilai KM tidak valid');
      if (!keyStateMapped) errors.push('Status kunci tidak dikenali (gunakan Ada / Tidak Ada / Hilang)');

      const rawLocation = normalizeStr(getField(raw, 'lokasi_dapur'));
      const locResolution = resolveImportedLocation(rawLocation);

      const matched = resolveVehicle(unitCode, plate, oldPlate);
      const plateOwner = plate ? existingPlateMap.get(plate) : undefined;
      if (matched && plateOwner && plateOwner.id !== matched.id) {
        errors.push(
          `Bentrok Nopol Aktif "${plate}" sudah terdaftar pada unit ${plateOwner.unitCode || plateOwner.id}`
        );
      }
      const duplicate = Boolean(matched);
      return {
        rowNumber,
        raw,
        status: errors.length > 0 ? 'error' : duplicate ? 'duplicate' : 'valid',
        errors,
        duplicateKey: matched ? matched.unitCode || matched.id : unitCode || plate,
        summary: `${unitCode || '(auto)'} · ${plate || '-'} · ${brandModel || '-'}${locResolution.matchNote ? ` · [${locResolution.matchNote}]` : ''}`,
        normalized: {
          unitCode,
          plateNumber: plate,
          oldPlateNumber: oldPlate || undefined,
          brandModel,
          type: inferVehicleType(kategoriRaw),
          bodyType: normalizeStr(getField(raw, 'tipe_bodi')) || undefined,
          year: tahun,
          color: normalizeStr(getField(raw, 'warna')) || undefined,
          chassisNumber: normalizeStr(getField(raw, 'no_rangka')) || undefined,
          engineNumber: normalizeStr(getField(raw, 'no_mesin')) || undefined,
          ownerEntity: normalizeStr(getField(raw, 'pemilik_pt')) || undefined,
          assetHolder: normalizeStr(getField(raw, 'pemegang_asset')) || undefined,
          bpkbNumber: normalizeStr(getField(raw, 'no_bpkb')) || undefined,
          bpkbLocation: normalizeStr(getField(raw, 'posisi_bpkb')) || undefined,
          karoseriNotes: normalizeStr(getField(raw, 'karoseri_ket')) || undefined,
          stnkDueDate: stnkDue ?? getTodayIsoDate(),
          plate5YearDueDate: plate5 ?? stnkDue ?? getTodayIsoDate(),
          lastOdometerKm: km ?? 0,
          availabilityStatus: validAvailability.includes(avail as VehicleAvailabilityStatus)
            ? avail
            : 'Tersedia di Garasi',
          spareKeyState: keyStateMapped ?? 'Ada',
          spareKeyLocation: normalizeStr(getField(raw, 'lokasi_kunci')) || 'Brankas HRGA',
          assignedUnit: locResolution.assignedUnit,
          plannedLocation: normalizeStr(getField(raw, 'rencana_penempatan')) || undefined,
          placementRemarks: normalizeStr(getField(raw, 'remarks_penempatan')) || undefined,
          locationNeedsVerification: locResolution.needsVerification,
          rawImportedLocation: locResolution.rawImportedLocation,
          notes: joinNotes(normalizeStr(getField(raw, 'catatan')), extraNotes),
        },
      };
    }

    if (datasetType === 'taxRecords') {
      const unitCode = normalizeStr(getField(raw, 'id_unit')).toUpperCase();
      const plate = normPlate(normalizeStr(getField(raw, 'nopol_aktif')));
      const oldPlate = normPlate(normalizeStr(getField(raw, 'nopol_lama')));
      const matched = resolveVehicle(unitCode, plate, oldPlate);
      const stnk5Raw = getField(raw, 'stnk_5_thn');
      const stnk5 = stnk5Raw === '' ? matched?.plate5YearDueDate ?? getTodayIsoDate() : parseIsoDate(stnk5Raw);
      const annualDue = parseIsoDate(getField(raw, 'jatuh_tempo_pajak'));
      const budgetRaw = getField(raw, 'nominal_budget');
      const budgetAmount = budgetRaw === '' ? 0 : parseNumber(budgetRaw);
      const budgetYearRaw = getField(raw, 'tahun_budget');
      const budgetYear =
        budgetYearRaw === ''
          ? annualDue
            ? Number(annualDue.slice(0, 4))
            : new Date().getFullYear()
          : parseNumber(budgetYearRaw);

      if (!unitCode && !plate && !oldPlate) {
        errors.push('Isi minimal ID Unit atau Nopol Aktif');
      } else if (!matched) {
        errors.push(`Unit "${unitCode || plate || oldPlate}" belum terdaftar di Master Armada`);
      }
      if (!annualDue) errors.push('Jatuh Tempo Pajak Thn tidak valid (YYYY-MM-DD / DD/MM/YYYY)');
      if (stnk5Raw !== '' && !stnk5) errors.push('Format Berlaku STNK 5 Thn tidak valid');
      if (budgetAmount === null || budgetAmount < 0) errors.push('Nominal Pajak / Budget tidak valid');
      if (budgetYear === null || budgetYear < 2000 || budgetYear > 2100) {
        errors.push('Tahun Budget tidak valid');
      }

      const dupKey = `${matched?.id ?? ''}|${budgetYear ?? ''}|${annualDue ?? ''}`;
      const duplicate = Boolean(matched && annualDue && existingTaxKeys.has(dupKey));
      const reqMonth =
        normalizeStr(getField(raw, 'bulan_permintaan_dana')) ||
        (annualDue ? deriveMonthNameId(annualDue) : 'Januari');

      const rawKitchen = normalizeStr(getField(raw, 'lokasi_dapur'));
      const resolvedKitchen = rawKitchen
        ? resolveImportedLocation(rawKitchen).needsVerification
          ? rawKitchen
          : resolveImportedLocation(rawKitchen).assignedUnit
        : matched?.assignedUnit || UNASSIGNED_LOCATION_LABEL;

      return {
        rowNumber,
        raw,
        status: errors.length > 0 ? 'error' : duplicate ? 'duplicate' : 'valid',
        errors,
        duplicateKey: `${matched?.unitCode ?? unitCode} (${budgetYear ?? '-'})`,
        summary: `${matched?.unitCode ?? unitCode ?? '-'} · ${matched?.plateNumber ?? plate ?? '-'} · ${annualDue ?? '-'} · Rp ${(budgetAmount ?? 0).toLocaleString('id-ID')}`,
        normalized: {
          vehicleId: matched?.id ?? '',
          unitCode: matched?.unitCode ?? unitCode,
          plateNumber: matched?.plateNumber ?? plate,
          oldPlateNumber: oldPlate || matched?.oldPlateNumber || undefined,
          stnk5YearExpiry: stnk5 ?? annualDue ?? getTodayIsoDate(),
          annualTaxDueDate: annualDue ?? getTodayIsoDate(),
          taxBudgetAmount: budgetAmount ?? 0,
          requestMonth: reqMonth,
          budgetYear: budgetYear ?? new Date().getFullYear(),
          kitchenLocation: resolvedKitchen,
          notes: joinNotes(normalizeStr(getField(raw, 'catatan')), extraNotes),
        },
      };
    }

    if (datasetType === 'fleetLogs') {
      const code = normalizeStr(getField(raw, 'kode_log')).toUpperCase();
      const unitCode = normalizeStr(getField(raw, 'id_unit')).toUpperCase();
      const plate = normPlate(normalizeStr(getField(raw, 'nopol_aktif')));
      const matched = resolveVehicle(unitCode, plate);
      const date = parseIsoDate(getField(raw, 'tanggal'));
      const recType = mapRecordTypeAlias(
        normalizeStr(getField(raw, 'jenis_catatan')) || normalizeStr(getField(raw, 'uraian_pekerjaan'))
      );
      const workshop = normalizeStr(getField(raw, 'bengkel')) || 'Internal Pool HRGA';
      const kmRaw = getField(raw, 'km_servis');
      const km = kmRaw === '' ? 0 : parseNumber(kmRaw);
      const qtyRaw = getField(raw, 'qty');
      const qty = qtyRaw === '' ? 1 : parseNumber(qtyRaw);
      const costRaw = getField(raw, 'biaya');
      const costParsed = costRaw === '' ? null : parseNumber(costRaw);
      const addCostRaw = getField(raw, 'biaya_tambahan');
      const additionalCostParsed = addCostRaw === '' ? 0 : parseNumber(addCostRaw) ?? 0;
      const rawItemsText = normalizeStr(getField(raw, 'rincian_item'));
      const parsedItems = rawItemsText ? parseServiceItemsFromExcel(rawItemsText) : [];
      const hasItems = parsedItems.length > 0;
      const autoCost = hasItems
        ? Math.max(0, sumServiceItems(parsedItems) + additionalCostParsed)
        : 0;
      const cost = costParsed !== null && costParsed > 0 ? costParsed : hasItems ? autoCost : (costParsed ?? 0);
      const workDescription =
        normalizeStr(getField(raw, 'uraian_pekerjaan')) ||
        (hasItems ? buildWorkDescriptionFromItems(parsedItems) : '');
      const partBrandType =
        normalizeStr(getField(raw, 'merk_tipe_part')) ||
        (hasItems ? buildBrandSummaryFromItems(parsedItems) ?? '' : '');
      const finalQty =
        qtyRaw === '' && hasItems ? sumServiceItemQty(parsedItems) || parsedItems.length : (qty ?? 1);
      const rawDocStatus = normalizeStr(getField(raw, 'status_dokumen'));
      const rawStatus = normalizeStr(getField(raw, 'status'));
      const fallbackStatus = mapStatusAlias(
        rawStatus || rawDocStatus,
        rawDocStatus.toLowerCase().includes('selesai') ? 'Selesai / Disetujui' : 'Menunggu Verifikasi'
      );
      const documentStatus = mapDocumentStatusAlias(rawDocStatus, fallbackStatus);
      const status: TicketStatus =
        documentStatus === 'Selesai (PP & History)' ? 'Selesai / Disetujui' : fallbackStatus;

      if (!date) errors.push('Format tanggal tidak valid');
      if (!unitCode && !plate) errors.push('Isi minimal ID Unit atau Nopol Aktif');
      else if (!matched) {
        errors.push(`Unit "${unitCode || plate}" belum terdaftar di Master Armada`);
      }
      if (km === null || km < 0) errors.push('Nilai KM tidak valid');
      if (qty === null || qty < 0) errors.push('Nilai Qty tidak valid');
      if (costParsed !== null && costParsed < 0) errors.push('Nominal biaya tidak valid');

      const duplicate = Boolean(code && existingFleetLogIds.has(code));
      const baseNote = normalizeStr(getField(raw, 'catatan')) || workDescription;
      return {
        rowNumber,
        raw,
        status: errors.length > 0 ? 'error' : duplicate ? 'duplicate' : 'valid',
        errors,
        duplicateKey: code || `${date}|${matched?.unitCode ?? plate}|${recType}`,
        summary: `${date ?? '-'} · ${matched?.unitCode ?? unitCode} (${matched?.plateNumber ?? plate}) · ${workDescription || recType}${hasItems ? ` [${parsedItems.length} item]` : ''} · ${documentStatus}`,
        normalized: {
          id: code || generateId('FLG'),
          vehicleId: matched?.id ?? '',
          unitCode: matched?.unitCode ?? unitCode,
          plateNumber: matched?.plateNumber ?? plate,
          date: date ?? getTodayIsoDate(),
          recordType: recType,
          workshop,
          odometerKm: km ?? 0,
          workDescription: workDescription || baseNote || '-',
          qty: finalQty,
          partBrandType: partBrandType || undefined,
          serviceItems: hasItems ? parsedItems : undefined,
          additionalCost: additionalCostParsed !== 0 ? Math.round(additionalCostParsed) : undefined,
          documentStatus,
          cost,
          status,
          notes: joinNotes(baseNote, extraNotes),
          createdBy: normalizeStr(getField(raw, 'petugas')) || 'Import Excel (Admin)',
        },
      };
    }

    if (datasetType === 'vehicleLoans') {
      const code = normalizeStr(getField(raw, 'kode_pinjam')).toUpperCase();
      const plate = normalizeStr(getField(raw, 'plat_nomor')).toUpperCase();
      const borrower = normalizeStr(getField(raw, 'nama_peminjam'));
      const outDt = parseIsoDateTime(getField(raw, 'waktu_keluar'));
      const startKmRaw = getField(raw, 'km_awal');
      const startKm = startKmRaw === '' ? 0 : parseNumber(startKmRaw);
      const retDt = parseIsoDateTime(getField(raw, 'waktu_kembali'));
      const endKmRaw = getField(raw, 'km_akhir');
      const endKm = endKmRaw !== '' && endKmRaw !== undefined ? parseNumber(endKmRaw) : null;
      const statusRaw = normalizeStr(getField(raw, 'status')).toLowerCase();
      const status = statusRaw === 'aktif' || (!retDt && statusRaw !== 'selesai') ? 'Aktif' : 'Selesai';

      if (!plate) errors.push('Plat nomor kosong');
      else if (!existingPlateMap.has(plate)) {
        errors.push(`Plat "${plate}" belum terdaftar di Master Armada`);
      }
      if (!borrower) errors.push('Nama peminjam kosong');
      if (!outDt) errors.push('Waktu keluar tidak valid');
      if (startKm === null || startKm < 0) errors.push('KM awal tidak valid');
      if (endKm !== null && startKm !== null && endKm < startKm) {
        errors.push('KM akhir lebih kecil dari KM awal');
      }

      const duplicate = Boolean(code && existingLoanCodes.has(code));
      return {
        rowNumber,
        raw,
        status: errors.length > 0 ? 'error' : duplicate ? 'duplicate' : 'valid',
        errors,
        duplicateKey: code,
        summary: `${code || '-'} · ${plate || '-'} · ${borrower || '-'} (${status})`,
        normalized: {
          loanCode: code || generateId('PMJ'),
          vehicleId: existingPlateMap.get(plate)?.id ?? '',
          borrowerName: borrower,
          department: normalizeStr(getField(raw, 'divisi')) || 'Umum',
          purpose: normalizeStr(getField(raw, 'keperluan')) || '-',
          outDateTime: outDt ?? `${getTodayIsoDate()}T08:00`,
          startKm: startKm ?? 0,
          returnDateTime: retDt ?? undefined,
          endKm: endKm ?? undefined,
          distanceKm: endKm !== null && startKm !== null ? Math.max(0, endKm - startKm) : undefined,
          returnCondition:
            normalizeStr(getField(raw, 'kondisi_kembali')).toLowerCase().includes('rusak')
              ? 'Rusak / Perlu Servis'
              : normalizeStr(getField(raw, 'kondisi_kembali')).toLowerCase().includes('kendala')
                ? 'Ada Kendala Ringan'
                : 'Baik',
          returnNotes: joinNotes(normalizeStr(getField(raw, 'catatan')), extraNotes),
          status,
        },
      };
    }

    if (datasetType === 'spareKeyLogs') {
      const date = parseIsoDate(getField(raw, 'tanggal'));
      const plate = normalizeStr(getField(raw, 'plat_nomor')).toUpperCase();
      const keyState = mapSpareKeyStateAlias(normalizeStr(getField(raw, 'status_kunci')));
      const location = normalizeStr(getField(raw, 'lokasi_penyimpanan')) || 'Brankas HRGA';

      if (!date) errors.push('Format tanggal tidak valid');
      if (!plate) errors.push('Plat nomor kosong');
      else if (!existingPlateMap.has(plate)) {
        errors.push(`Plat "${plate}" belum terdaftar di Master Armada`);
      }
      if (!keyState) errors.push('Status kunci tidak dikenali (Ada / Tidak Ada / Hilang)');

      const dupKey = `${date ?? ''}|${plate}`;
      const duplicate = Boolean(date && plate && existingKeyLogKeys.has(dupKey));
      return {
        rowNumber,
        raw,
        status: errors.length > 0 ? 'error' : duplicate ? 'duplicate' : 'valid',
        errors,
        duplicateKey: dupKey,
        summary: `${date ?? '-'} · ${plate || '-'} · ${keyState ?? '-'} (${location})`,
        normalized: {
          date: date ?? getTodayIsoDate(),
          vehicleId: existingPlateMap.get(plate)?.id ?? '',
          status: keyState ?? 'Ada',
          storageLocation: location,
          checkedBy: normalizeStr(getField(raw, 'pemeriksa')) || 'Import Excel (Admin)',
          notes: joinNotes(normalizeStr(getField(raw, 'catatan')), extraNotes),
        },
      };
    }

    // buildingTickets
    const code = normalizeStr(getField(raw, 'kode_tiket')).toUpperCase();
    const date = parseIsoDate(getField(raw, 'tanggal'));
    const gedung = normalizeStr(getField(raw, 'nama_gedung'));
    const area = normalizeStr(getField(raw, 'area_ruangan')) || 'Area Umum';
    const kategori = normalizeStr(getField(raw, 'kategori')) || 'Sipil & Bangunan';
    const judul = normalizeStr(getField(raw, 'judul'));
    const costRaw = getField(raw, 'biaya');
    const cost = costRaw === '' ? 0 : parseNumber(costRaw);
    const status = mapStatusAlias(normalizeStr(getField(raw, 'status')), 'Baru');
    const priorityRaw = normalizeStr(getField(raw, 'prioritas')).toLowerCase();

    if (!date) errors.push('Format tanggal tidak valid');
    if (!gedung) errors.push('Nama gedung/lokasi kosong');
    if (!judul) errors.push('Judul kerusakan/pekerjaan kosong');
    if (cost === null || cost < 0) errors.push('Nominal biaya tidak valid');

    const duplicate = Boolean(code && existingTicketCodes.has(code));
    return {
      rowNumber,
      raw,
      status: errors.length > 0 ? 'error' : duplicate ? 'duplicate' : 'valid',
      errors,
      duplicateKey: code,
      summary: `${code || '-'} · ${gedung || '-'} · ${judul || '-'}`,
      normalized: {
        ticketCode: code || generateId('BLD'),
        date: date ?? getTodayIsoDate(),
        locationName: gedung,
        area,
        categoryName: kategori,
        title: judul,
        description: normalizeStr(getField(raw, 'deskripsi')) || '-',
        priority: priorityRaw.includes('tinggi') || priorityRaw.includes('high')
          ? 'Tinggi'
          : priorityRaw.includes('rendah') || priorityRaw.includes('low')
            ? 'Rendah'
            : 'Sedang',
        status,
        vendorName: normalizeStr(getField(raw, 'vendor')) || undefined,
        cost: cost ?? 0,
        reportedBy: normalizeStr(getField(raw, 'pelapor')) || 'Import Excel (Admin)',
        resolutionNotes: joinNotes(normalizeStr(getField(raw, 'catatan_penyelesaian')), extraNotes),
      },
    };
  });
}

export function applyImportRows(
  prev: HrgaDatabase,
  datasetType: ImportDatasetType,
  rows: ParsedImportRow[],
  duplicatePolicy: DuplicatePolicy,
  actorName: string
): {
  nextDb: HrgaDatabase;
  summary: ImportApplySummary;
  exceptionRows: ImportExceptionRow[];
  vehicleChanges: VehicleImportChange[];
} {
  const nowIso = new Date().toISOString();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;
  const exceptionRows: ImportExceptionRow[] = [];
  const vehicleChanges: VehicleImportChange[] = [];
  const vehicleChangeIdxById = new Map<string, number>();

  let vehicles = [...prev.vehicles];
  let taxRecords = [...(prev.taxRecords ?? [])];
  let fleetLogs = [...prev.fleetLogs];
  let vehicleLoans = [...prev.vehicleLoans];
  let spareKeyLogs = [...prev.spareKeyLogs];
  let locations = [...prev.locations];
  let categories = [...prev.categories];
  let buildingTickets = [...prev.buildingTickets];

  const getNextUnitCode = () => {
    let maxNum = 0;
    for (const v of vehicles) {
      const m = normalizeUnitCode(v.unitCode).match(/^GA-(\d+)$/);
      if (m) {
        const num = Number.parseInt(m[1], 10);
        if (Number.isFinite(num) && num > maxNum) maxNum = num;
      }
    }
    return `GA-${String(maxNum + 1).padStart(3, '0')}`;
  };

  for (const row of rows) {
    if (row.status === 'error') {
      errors += 1;
      exceptionRows.push({
        rowNumber: row.rowNumber,
        status: 'error',
        reason: row.errors.join('; ') || 'Validasi baris gagal',
        raw: row.raw,
      });
      continue;
    }
    if (row.status === 'duplicate' && duplicatePolicy === 'skip') {
      skipped += 1;
      exceptionRows.push({
        rowNumber: row.rowNumber,
        status: 'duplicate',
        reason: `Duplikat (${row.duplicateKey ?? '-'}) — dilewati sesuai pilihan Skip`,
        raw: row.raw,
      });
      continue;
    }

    const n = row.normalized;

    if (datasetType === 'vehicles') {
      const unitCodeRaw = normalizeUnitCode(n.unitCode);
      const plate = normPlate(String(n.plateNumber));
      const oldPlate = n.oldPlateNumber ? normPlate(String(n.oldPlateNumber)) : '';
      const idx = findVehicleMatchIndex(vehicles, unitCodeRaw, plate, oldPlate);
      const spareKeyState = n.spareKeyState as SpareKeyState;
      const spareKeyStatus =
        spareKeyState === 'Ada'
          ? 'Tersedia di Lemari HRGA'
          : spareKeyState === 'Tidak Ada'
            ? 'Dipinjam'
            : 'Tidak Ada';

      if (idx >= 0) {
        const existing = vehicles[idx];
        const existingCode = existing.unitCode || existing.id;
        if (duplicatePolicy === 'skip') {
          skipped += 1;
          exceptionRows.push({
            rowNumber: row.rowNumber,
            status: 'duplicate',
            reason: `Duplikat (${existingCode}) ditemukan di database — dilewati sesuai pilihan Skip`,
            raw: row.raw,
          });
          continue;
        }

        // Isolate unique constraint conflicts on plate_number with a different unit
        if (plate) {
          const plateConflictIdx = vehicles.findIndex(
            (v, vIdx) => vIdx !== idx && normPlate(v.plateNumber) === plate
          );
          if (plateConflictIdx >= 0) {
            errors += 1;
            const conflictVeh = vehicles[plateConflictIdx];
            exceptionRows.push({
              rowNumber: row.rowNumber,
              status: 'error',
              reason: `Bentrok Nopol Aktif "${plate}" dengan unit ${conflictVeh.unitCode || conflictVeh.id} — baris diisolasi tanpa membatalkan baris lain.`,
              raw: row.raw,
            });
            continue;
          }
        }

        const nextUnitCode = unitCodeRaw || existing.unitCode || getNextUnitCode();
        // Check unit_code collision with a different existing unit
        const codeConflictIdx = vehicles.findIndex(
          (v, vIdx) =>
            vIdx !== idx && normalizeUnitCode(v.unitCode) === normalizeUnitCode(nextUnitCode)
        );
        if (codeConflictIdx >= 0) {
          errors += 1;
          const conflictVeh = vehicles[codeConflictIdx];
          exceptionRows.push({
            rowNumber: row.rowNumber,
            status: 'error',
            reason: `Bentrok ID Unit "${nextUnitCode}" dengan unit lain (${conflictVeh.plateNumber}) — baris diisolasi tanpa membatalkan baris lain.`,
            raw: row.raw,
          });
          continue;
        }

        const updatedVehicle: Vehicle = {
          ...existing,
          id: existing.id, // Always preserve PK so Control Card, logs, tax/KIR & audit FKs remain intact
          unitCode: nextUnitCode,
          plateNumber: plate || existing.plateNumber,
          oldPlateNumber: oldPlate || existing.oldPlateNumber,
          brandModel: (n.brandModel as string) || existing.brandModel,
          type: (n.type as VehicleType) || existing.type,
          bodyType: (n.bodyType as string | undefined) ?? existing.bodyType,
          year: Number.isFinite(Number(n.year)) ? Number(n.year) : existing.year,
          color: (n.color as string | undefined) ?? existing.color,
          chassisNumber: (n.chassisNumber as string | undefined) ?? existing.chassisNumber,
          engineNumber: (n.engineNumber as string | undefined) ?? existing.engineNumber,
          ownerEntity: (n.ownerEntity as string | undefined) ?? existing.ownerEntity,
          assetHolder: (n.assetHolder as string | undefined) ?? existing.assetHolder,
          bpkbNumber: (n.bpkbNumber as string | undefined) ?? existing.bpkbNumber,
          bpkbLocation: (n.bpkbLocation as string | undefined) ?? existing.bpkbLocation,
          karoseriNotes: (n.karoseriNotes as string | undefined) ?? existing.karoseriNotes,
          stnkDueDate: (n.stnkDueDate as string) || existing.stnkDueDate,
          plate5YearDueDate: (n.plate5YearDueDate as string) || existing.plate5YearDueDate,
          lastOdometerKm: Number.isFinite(Number(n.lastOdometerKm))
            ? Number(n.lastOdometerKm)
            : existing.lastOdometerKm,
          availabilityStatus:
            (n.availabilityStatus as VehicleAvailabilityStatus) || existing.availabilityStatus,
          spareKeyStatus,
          spareKeyState,
          spareKeyLocation: (n.spareKeyLocation as string) || existing.spareKeyLocation,
          assignedUnit: (n.assignedUnit as string) || existing.assignedUnit,
          plannedLocation:
            (n.plannedLocation as string | undefined) ?? existing.plannedLocation,
          placementRemarks:
            (n.placementRemarks as string | undefined) ?? existing.placementRemarks,
          locationNeedsVerification: Boolean(n.locationNeedsVerification),
          rawImportedLocation: n.rawImportedLocation as string | undefined,
          notes:
            n.notes === '-' || n.notes === undefined
              ? existing.notes
              : (n.notes as string),
          updatedBy: actorName,
          updatedAt: nowIso,
        };
        vehicles[idx] = updatedVehicle;

        const existingChangePos = vehicleChangeIdxById.get(updatedVehicle.id);
        if (existingChangePos !== undefined) {
          vehicleChanges[existingChangePos] = {
            ...vehicleChanges[existingChangePos],
            rowNumber: row.rowNumber,
            raw: row.raw,
            vehicle: updatedVehicle,
          };
        } else {
          vehicleChangeIdxById.set(updatedVehicle.id, vehicleChanges.length);
          vehicleChanges.push({
            rowNumber: row.rowNumber,
            raw: row.raw,
            vehicle: updatedVehicle,
            action: 'update',
          });
          updated += 1;
        }
      } else {
        // Isolate plate conflict before attempting insert
        if (plate) {
          const plateConflictIdx = vehicles.findIndex((v) => normPlate(v.plateNumber) === plate);
          if (plateConflictIdx >= 0) {
            errors += 1;
            const conflictVeh = vehicles[plateConflictIdx];
            exceptionRows.push({
              rowNumber: row.rowNumber,
              status: 'error',
              reason: `Bentrok Nopol Aktif "${plate}" dengan unit ${conflictVeh.unitCode || conflictVeh.id} — baris diisolasi tanpa membatalkan baris lain.`,
              raw: row.raw,
            });
            continue;
          }
        }
        const newVehicle: Vehicle = {
          id: generateId('VEH'),
          unitCode: unitCodeRaw || getNextUnitCode(),
          plateNumber: plate,
          oldPlateNumber: oldPlate || undefined,
          brandModel: String(n.brandModel),
          type: n.type as VehicleType,
          bodyType: n.bodyType as string | undefined,
          year: Number(n.year),
          color: n.color as string | undefined,
          chassisNumber: n.chassisNumber as string | undefined,
          engineNumber: n.engineNumber as string | undefined,
          ownerEntity: n.ownerEntity as string | undefined,
          assetHolder: n.assetHolder as string | undefined,
          bpkbNumber: n.bpkbNumber as string | undefined,
          bpkbLocation: n.bpkbLocation as string | undefined,
          karoseriNotes: n.karoseriNotes as string | undefined,
          stnkDueDate: String(n.stnkDueDate),
          plate5YearDueDate: String(n.plate5YearDueDate),
          lastOdometerKm: Number(n.lastOdometerKm),
          availabilityStatus: n.availabilityStatus as VehicleAvailabilityStatus,
          spareKeyStatus,
          spareKeyState,
          spareKeyLocation: String(n.spareKeyLocation),
          assignedUnit: String(n.assignedUnit),
          plannedLocation: (n.plannedLocation as string | undefined) || undefined,
          placementRemarks: (n.placementRemarks as string | undefined) || undefined,
          placementStartDate: getTodayIsoDate(),
          placementStatus: n.locationNeedsVerification ? 'Cadangan' : 'Aktif',
          locationNeedsVerification: Boolean(n.locationNeedsVerification),
          rawImportedLocation: n.rawImportedLocation as string | undefined,
          notes: n.notes === '-' ? undefined : (n.notes as string | undefined),
          updatedBy: actorName,
          updatedAt: nowIso,
        };
        vehicles.push(newVehicle);
        vehicleChangeIdxById.set(newVehicle.id, vehicleChanges.length);
        vehicleChanges.push({
          rowNumber: row.rowNumber,
          raw: row.raw,
          vehicle: newVehicle,
          action: 'insert',
        });
        inserted += 1;
      }
    } else if (datasetType === 'taxRecords') {
      const vehicleId = String(n.vehicleId);
      const budgetYear = Number(n.budgetYear);
      const annualTaxDueDate = String(n.annualTaxDueDate);
      const idx = taxRecords.findIndex(
        (t) =>
          t.vehicleId === vehicleId &&
          t.budgetYear === budgetYear &&
          t.annualTaxDueDate === annualTaxDueDate
      );
      const entry: VehicleTaxRecord = {
        id: idx >= 0 ? taxRecords[idx].id : generateId('TAX'),
        vehicleId,
        unitCode: String(n.unitCode),
        plateNumber: String(n.plateNumber),
        oldPlateNumber: n.oldPlateNumber as string | undefined,
        stnk5YearExpiry: String(n.stnk5YearExpiry),
        annualTaxDueDate,
        taxBudgetAmount: Number(n.taxBudgetAmount),
        requestMonth: String(n.requestMonth),
        budgetYear,
        kitchenLocation: String(n.kitchenLocation),
        notes: n.notes === '-' ? undefined : (n.notes as string | undefined),
        createdBy: actorName,
        updatedAt: nowIso,
      };
      if (idx >= 0) {
        taxRecords[idx] = entry;
        updated += 1;
      } else {
        taxRecords = [entry, ...taxRecords];
        inserted += 1;
      }
      const vIdx = vehicles.findIndex((v) => v.id === vehicleId);
      if (vIdx >= 0) {
        vehicles[vIdx] = {
          ...vehicles[vIdx],
          stnkDueDate:
            annualTaxDueDate > vehicles[vIdx].stnkDueDate
              ? annualTaxDueDate
              : vehicles[vIdx].stnkDueDate,
          plate5YearDueDate:
            entry.stnk5YearExpiry > vehicles[vIdx].plate5YearDueDate
              ? entry.stnk5YearExpiry
              : vehicles[vIdx].plate5YearDueDate,
        };
      }
    } else if (datasetType === 'fleetLogs') {
      const id = String(n.id);
      const idx = fleetLogs.findIndex((l) => l.id.toUpperCase() === id.toUpperCase());
      const entry: FleetLog = {
        id,
        vehicleId: String(n.vehicleId),
        unitCode: n.unitCode as string | undefined,
        plateNumber: n.plateNumber as string | undefined,
        date: String(n.date),
        recordType: n.recordType as FleetRecordType,
        workshop: String(n.workshop),
        odometerKm: Number(n.odometerKm),
        workDescription: n.workDescription as string | undefined,
        qty: typeof n.qty === 'number' ? n.qty : undefined,
        partBrandType: n.partBrandType as string | undefined,
        serviceItems: Array.isArray(n.serviceItems) ? (n.serviceItems as ServiceLineItem[]) : undefined,
        additionalCost: typeof n.additionalCost === 'number' ? n.additionalCost : undefined,
        documentStatus: n.documentStatus as ServiceDocumentStatus | undefined,
        cost: Number(n.cost),
        status: n.status as TicketStatus,
        notes: String(n.notes),
        createdBy: String(n.createdBy),
        createdAt: nowIso,
        updatedAt: nowIso,
        ...(n.status === 'Selesai / Disetujui' ? { approvedBy: actorName, approvedAt: nowIso } : {}),
      };
      if (idx >= 0) {
        fleetLogs[idx] = { ...fleetLogs[idx], ...entry, createdAt: fleetLogs[idx].createdAt };
        updated += 1;
      } else {
        fleetLogs = [entry, ...fleetLogs];
        inserted += 1;
      }
      const vIdx = vehicles.findIndex((v) => v.id === entry.vehicleId);
      if (vIdx >= 0 && entry.odometerKm > vehicles[vIdx].lastOdometerKm) {
        vehicles[vIdx] = { ...vehicles[vIdx], lastOdometerKm: entry.odometerKm };
      }
    } else if (datasetType === 'vehicleLoans') {
      const code = String(n.loanCode).toUpperCase();
      const idx = vehicleLoans.findIndex((l) => l.loanCode.toUpperCase() === code);
      const entry: VehicleLoan = {
        id: idx >= 0 ? vehicleLoans[idx].id : generateId('LON'),
        loanCode: code,
        vehicleId: String(n.vehicleId),
        borrowerName: String(n.borrowerName),
        department: String(n.department),
        purpose: String(n.purpose),
        outDateTime: String(n.outDateTime),
        startKm: Number(n.startKm),
        returnDateTime: n.returnDateTime as string | undefined,
        endKm: n.endKm as number | undefined,
        distanceKm: n.distanceKm as number | undefined,
        returnCondition: n.returnCondition as VehicleLoan['returnCondition'],
        returnNotes: n.returnNotes === '-' ? undefined : (n.returnNotes as string | undefined),
        status: n.status as 'Aktif' | 'Selesai',
        createdBy: actorName,
        createdAt: idx >= 0 ? vehicleLoans[idx].createdAt : nowIso,
        updatedAt: nowIso,
      };
      if (idx >= 0) {
        vehicleLoans[idx] = entry;
        updated += 1;
      } else {
        vehicleLoans = [entry, ...vehicleLoans];
        inserted += 1;
      }
    } else if (datasetType === 'spareKeyLogs') {
      const date = String(n.date);
      const vehicleId = String(n.vehicleId);
      const idx = spareKeyLogs.findIndex((k) => k.date === date && k.vehicleId === vehicleId);
      const entry: SpareKeyAuditLog = {
        id: idx >= 0 ? spareKeyLogs[idx].id : generateId('KEY'),
        date,
        vehicleId,
        status: n.status as SpareKeyState,
        storageLocation: String(n.storageLocation),
        checkedBy: String(n.checkedBy),
        notes: String(n.notes),
        createdAt: nowIso,
      };
      if (idx >= 0) {
        spareKeyLogs[idx] = entry;
        updated += 1;
      } else {
        spareKeyLogs = [entry, ...spareKeyLogs];
        inserted += 1;
      }
      const vIdx = vehicles.findIndex((v) => v.id === vehicleId);
      if (vIdx >= 0) {
        const last = vehicles[vIdx].spareKeyLastChecked ?? '';
        if (!last || date >= last) {
          vehicles[vIdx] = {
            ...vehicles[vIdx],
            spareKeyState: entry.status,
            spareKeyStatus:
              entry.status === 'Ada'
                ? 'Tersedia di Lemari HRGA'
                : entry.status === 'Tidak Ada'
                  ? 'Dipinjam'
                  : 'Tidak Ada',
            spareKeyLocation: entry.storageLocation,
            spareKeyLastChecked: entry.date,
            spareKeyCheckedBy: entry.checkedBy,
          };
        }
      }
    } else if (datasetType === 'buildingTickets') {
      const locName = String(n.locationName);
      let loc = locations.find((l) => l.name.toLowerCase() === locName.toLowerCase());
      if (!loc) {
        loc = {
          id: generateId('LOC'),
          name: locName,
          address: '-',
          areas: [String(n.area)],
        };
        locations.push(loc);
      } else if (!loc.areas.includes(String(n.area))) {
        loc.areas = [...loc.areas, String(n.area)];
      }

      const catName = String(n.categoryName);
      let cat = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
      if (!cat) {
        cat = {
          id: generateId('CAT'),
          name: catName,
          description: 'Ditambahkan otomatis dari import Excel/CSV',
        };
        categories.push(cat);
      }

      const code = String(n.ticketCode).toUpperCase();
      const idx = buildingTickets.findIndex((t) => t.ticketCode.toUpperCase() === code);
      const entry: BuildingTicket = {
        id: idx >= 0 ? buildingTickets[idx].id : generateId('BLD'),
        ticketCode: code,
        date: String(n.date),
        locationId: loc.id,
        area: String(n.area),
        categoryId: cat.id,
        title: String(n.title),
        description: String(n.description),
        priority: n.priority as 'Rendah' | 'Sedang' | 'Tinggi',
        status: n.status as TicketStatus,
        vendorName: n.vendorName as string | undefined,
        cost: Number(n.cost),
        reportedBy: String(n.reportedBy),
        resolutionNotes: n.resolutionNotes === '-' ? undefined : (n.resolutionNotes as string | undefined),
        createdAt: idx >= 0 ? buildingTickets[idx].createdAt : nowIso,
        updatedAt: nowIso,
        ...(n.status === 'Selesai / Disetujui' ? { approvedBy: actorName, approvedAt: nowIso } : {}),
      };
      if (idx >= 0) {
        buildingTickets[idx] = entry;
        updated += 1;
      } else {
        buildingTickets = [entry, ...buildingTickets];
        inserted += 1;
      }
    }
  }

  return {
    nextDb: {
      ...prev,
      vehicles,
      taxRecords,
      fleetLogs,
      vehicleLoans,
      spareKeyLogs,
      locations,
      categories,
      buildingTickets,
    },
    summary: { inserted, updated, skipped, errors },
    exceptionRows,
    vehicleChanges,
  };
}

/**
 * Downloads an Exception Report (.xlsx or .csv) containing all failed/skipped rows
 * plus a sheet summarizing unmapped Excel headers.
 */
export function downloadExceptionReport(
  report: ImportExceptionReport,
  format: 'xlsx' | 'csv' = 'xlsx'
): void {
  const rowsOut = report.exceptionRows.map((item) => ({
    baris_excel: item.rowNumber,
    status: item.status === 'error' ? 'Gagal / Error' : 'Dilewati (Duplikat)',
    alasan: item.reason,
    ...item.raw,
  }));

  if (format === 'csv') {
    const csvRows =
      rowsOut.length > 0
        ? rowsOut
        : [
            {
              baris_excel: '-',
              status: 'Info',
              alasan: 'Tidak ada baris gagal/dilewati',
            },
          ];
    const ws = XLSX.utils.json_to_sheet(csvRows);
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-pengecualian-${report.datasetType}-${getTodayIsoDate()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  const wb = XLSX.utils.book_new();
  const wsExceptions = XLSX.utils.json_to_sheet(
    rowsOut.length > 0
      ? rowsOut
      : [{ info: 'Tidak ada baris gagal atau dilewati pada proses import ini.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsExceptions, 'Baris_Gagal_Terlewat');

  const unmappedSheetRows =
    report.unmappedHeaders.length > 0
      ? report.unmappedHeaders.map((h, i) => ({
          no: i + 1,
          nama_kolom_excel: h,
          tindakan: report.appendedToNotes
            ? 'Ditampung ke kolom Catatan'
            : 'Diabaikan dari field utama',
        }))
      : [{ no: 1, nama_kolom_excel: '(Tidak ada)', tindakan: 'Semua kolom berhasil dipetakan' }];
  const wsUnmapped = XLSX.utils.json_to_sheet(unmappedSheetRows);
  XLSX.utils.book_append_sheet(wb, wsUnmapped, 'Kolom_Tak_Dikenal');

  XLSX.writeFile(wb, `laporan-pengecualian-${report.datasetType}-${getTodayIsoDate()}.xlsx`);
}
