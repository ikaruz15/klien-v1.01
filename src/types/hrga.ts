export type UserRole = 'field' | 'admin' | 'developer';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  department: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  loggedInAt: string;
  expiresAt: string;
  adapter: 'local' | 'rest';
}

export type NavPage = 'dashboard' | 'fleet' | 'sparekeys' | 'building' | 'history' | 'settings';

export type TicketStatus =
  | 'Baru'
  | 'Proses'
  | 'Menunggu Verifikasi'
  | 'Selesai / Disetujui';

export type FleetRecordType =
  | 'Inspeksi Rutin'
  | 'Servis Berkala'
  | 'Perbaikan'
  | 'Ganti Suku Cadang'
  | 'Pajak / STNK';

export type SpareKeyStatus = 'Tersedia di Lemari HRGA' | 'Dipinjam' | 'Dalam Pembuatan' | 'Tidak Ada';

export type SpareKeyState = 'Ada' | 'Tidak Ada' | 'Hilang';

export type VehicleAvailabilityStatus =
  | 'Tersedia di Garasi'
  | 'Sedang Dipinjam'
  | 'Servis/Bengkel'
  | 'Nonaktif';

export type VehicleType = 'MPV' | 'SUV' | 'Pickup / Box' | 'Minibus' | 'Sedan' | 'Motor Operasional';

export type ServiceDocumentStatus = 'PP Rencana' | 'Selesai (PP & History)';

export type PlacementGroup =
  | 'Dapur / Cabang'
  | 'Pool / Karoseri'
  | 'Kantor / Cadangan'
  | 'Belum Ditempatkan';

export type PlacementStatus = 'Aktif' | 'Mutasi' | 'Cadangan' | 'Karoseri';

export type PlacementMutationStatus = 'Menunggu Verifikasi' | 'Disetujui' | 'Ditolak';

export interface PlacementLocation {
  id: string;
  name: string;
  group: Exclude<PlacementGroup, 'Belum Ditempatkan'>;
  aliases: string[];
  address?: string;
  isActive: boolean;
}

export interface VehiclePlacementMutation {
  id: string;
  mutationCode: string;
  vehicleId: string;
  unitCode: string;
  plateNumber: string;
  fromLocation: string;
  toLocation: string;
  effectiveDate: string; // YYYY-MM-DD
  reason: string;
  targetStatus: PlacementStatus;
  picName: string;
  notes?: string;
  status: PlacementMutationStatus;
  requestedBy: string;
  createdAt: string; // ISO
  approvedBy?: string;
  approvedAt?: string; // ISO
  rejectionReason?: string;
}

export interface Vehicle {
  id: string;
  /** Human-facing relational primary key (mis. GA-001) */
  unitCode: string;
  /** Nopol Aktif */
  plateNumber: string;
  /** Nopol Lama (opsional bila pernah mutasi/ganti plat) */
  oldPlateNumber?: string;
  brandModel: string;
  type: VehicleType;
  bodyType?: string;
  year: number;
  color?: string;
  chassisNumber?: string;
  engineNumber?: string;
  ownerEntity?: string; // Pemilik / PT
  assetHolder?: string; // Pemegang Asset
  bpkbNumber?: string;
  bpkbLocation?: string;
  karoseriNotes?: string; // Karoseri / Ket.
  stnkDueDate: string; // YYYY-MM-DD (pajak tahunan)
  plate5YearDueDate: string; // YYYY-MM-DD (STNK 5 tahunan)
  lastOdometerKm: number;
  availabilityStatus: VehicleAvailabilityStatus;
  /** Legacy descriptive status kept synced with spareKeyState & spareKeyLocation */
  spareKeyStatus: SpareKeyStatus;
  spareKeyState: SpareKeyState;
  spareKeyLocation: string;
  spareKeyLastChecked?: string; // YYYY-MM-DD
  spareKeyCheckedBy?: string;
  /** Lokasi / Dapur Terkini */
  assignedUnit: string;
  /** Alokasi / Rencana Penempatan (Home Branch) — terpisah dari lokasi fisik saat ini */
  plannedLocation?: string;
  /** Catatan / Remarks singkat terkait penempatan atau rencana alokasi */
  placementRemarks?: string;
  placementStartDate?: string; // YYYY-MM-DD
  placementStatus?: PlacementStatus;
  locationNeedsVerification?: boolean;
  rawImportedLocation?: string;
  notes?: string;
  deactivatedAt?: string;
  deactivatedBy?: string;
  deactivationReason?: string;
  /** Data Uji KIR */
  kirRequired?: boolean;
  kirNumber?: string;
  kirLastTestDate?: string; // YYYY-MM-DD
  kirExpiryDate?: string; // YYYY-MM-DD
  kirCost?: number; // IDR integer
  kirPhotoDataUrl?: string;
  kirPhotoName?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface VehicleTaxRecord {
  id: string;
  vehicleId: string;
  unitCode: string; // ID Unit (mis. GA-001)
  plateNumber: string; // Nopol Aktif
  oldPlateNumber?: string; // Nopol Lama
  stnk5YearExpiry: string; // Berlaku STNK 5 Thn (YYYY-MM-DD)
  annualTaxDueDate: string; // Jatuh Tempo Pajak Thn (YYYY-MM-DD)
  taxBudgetAmount: number; // Nominal Pajak / Budget (Rp)
  requestMonth: string; // Bulan Permintaan Dana (mis. Januari)
  budgetYear: number; // Tahun Budget (mis. 2026)
  kitchenLocation: string; // Lokasi Dapur
  notes?: string;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
  /** Data Uji KIR */
  kirRequired?: boolean;
  kirNumber?: string;
  kirLastTestDate?: string; // YYYY-MM-DD
  kirExpiryDate?: string; // YYYY-MM-DD
  kirCost?: number; // IDR integer
  kirPhotoDataUrl?: string;
  kirPhotoName?: string;
}

export type ServiceItemUnit = 'pcs' | 'liter' | 'set' | 'jasa' | 'paket' | 'unit';

export interface ServiceLineItem {
  id: string;
  name: string;
  brandType?: string;
  qty: number;
  unit: ServiceItemUnit;
  unitPrice: number; // IDR integer
  subtotal: number; // qty * unitPrice
}

export interface FleetLog {
  id: string;
  vehicleId: string;
  unitCode?: string; // ID Unit (mis. GA-001)
  plateNumber?: string; // Nopol Aktif
  date: string; // YYYY-MM-DD
  recordType: FleetRecordType;
  workshop: string;
  odometerKm: number;
  workDescription?: string; // Uraian Pekerjaan / Sparepart (data lama atau ringkasan item)
  qty?: number; // Qty
  partBrandType?: string; // Merk / Tipe
  /** Rincian multi-item sparepart & jasa dalam satu transaksi servis */
  serviceItems?: ServiceLineItem[];
  /** Penyesuaian biaya tambahan (+) atau diskon (-) bila ada */
  additionalCost?: number;
  /** True jika total biaya diisi manual (nota gelondongan) */
  useManualTotal?: boolean;
  documentStatus?: ServiceDocumentStatus; // Status Dokumen ("PP Rencana" vs "Selesai (PP & History)")
  cost: number; // IDR integer
  status: TicketStatus;
  notes: string;
  photoDataUrl?: string;
  photoName?: string;
  createdBy: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  updatedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  checklist?: {
    oli: boolean;
    rem: boolean;
    ban: boolean;
    lampu: boolean;
    kebersihan: boolean;
    dokumen: boolean;
  };
}

export type LoanStatus = 'Aktif' | 'Selesai';

export interface VehicleLoan {
  id: string;
  loanCode: string;
  vehicleId: string;
  borrowerName: string;
  department: string;
  purpose: string;
  outDateTime: string; // YYYY-MM-DDTHH:mm
  startKm: number;
  outConditionNotes?: string;
  outPhotoDataUrl?: string;
  outPhotoName?: string;
  returnDateTime?: string; // YYYY-MM-DDTHH:mm
  endKm?: number;
  distanceKm?: number;
  returnCondition?: 'Baik' | 'Ada Kendala Ringan' | 'Rusak / Perlu Servis';
  returnNotes?: string;
  returnPhotoDataUrl?: string;
  returnPhotoName?: string;
  status: LoanStatus;
  createdBy: string;
  returnedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SpareKeyAuditLog {
  id: string;
  date: string; // YYYY-MM-DD
  vehicleId: string;
  status: SpareKeyState;
  storageLocation: string;
  checkedBy: string;
  notes: string;
  createdAt: string;
}

export type PhysicalConditionStatus = 'Baik' | 'Perlu Perhatian' | 'Rusak';

export interface FieldAuditChecklist {
  body: PhysicalConditionStatus;
  tires: PhysicalConditionStatus;
  brakes: PhysicalConditionStatus;
  lights: PhysicalConditionStatus;
  interior: PhysicalConditionStatus;
  engine: PhysicalConditionStatus;
}

export interface FieldAuditPhoto {
  id: string;
  url: string;
  name?: string;
  caption?: string;
  storagePath?: string;
}

export interface FieldAuditRecord {
  id: string;
  auditCode: string;
  date: string; // YYYY-MM-DD
  vehicleId: string;
  unitCode: string;
  plateNumber: string;
  inspectorName: string;
  odometerKm: number;
  checklist: FieldAuditChecklist;
  overallCondition: PhysicalConditionStatus;
  spareKeyState: SpareKeyState;
  spareKeyLocation: string;
  findings: string;
  /** Up to 3 photo evidence items (with optional captions) */
  photos?: FieldAuditPhoto[];
  /** Legacy single-photo fields kept for backward compatibility */
  photoDataUrl?: string;
  photoName?: string;
  createdBy: string;
  createdAt: string; // ISO
}

export type BuildingConditionStatus = 'Baik' | 'Perlu Perhatian' | 'Perbaikan' | 'Nonaktif';

export interface BuildingLocation {
  id: string;
  name: string;
  address: string;
  areas: string[];
  categoryId?: string;
  conditionStatus?: BuildingConditionStatus;
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface AssetCategory {
  id: string;
  name: string;
  description: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface BuildingTicket {
  id: string;
  ticketCode: string;
  date: string; // YYYY-MM-DD
  locationId: string;
  area: string;
  categoryId: string;
  title: string;
  description: string;
  priority: 'Rendah' | 'Sedang' | 'Tinggi';
  status: TicketStatus;
  vendorName?: string;
  cost: number; // IDR integer
  beforePhotoDataUrl?: string;
  beforePhotoName?: string;
  afterPhotoDataUrl?: string;
  afterPhotoName?: string;
  reportedBy: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  updatedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  resolutionNotes?: string;
}

export interface AppSettings {
  appName?: string;
  organizationName: string;
  logoUrl?: string;
  logoPath?: string;
  reminderDaysStnk: number;
  reminderDaysSpareKey: number;
  activeAdapter: 'local' | 'rest';
  apiEndpointUrl: string;
  apiAuthToken: string;
  lastConnectionTest?: {
    ok: boolean;
    message: string;
    testedAt: string;
  };
}

export interface ImportAuditLog {
  id: string;
  timestamp: string; // ISO
  datasetType: string;
  datasetLabel: string;
  fileName: string;
  inserted: number;
  updated: number;
  skipped: number;
  errors: number;
  unmappedColumns: string[];
  importedBy: string;
}

export interface VehicleAuditLog {
  id: string;
  vehicleId: string;
  plateNumber: string;
  brandModel: string;
  action:
    | 'Nonaktifkan'
    | 'Aktifkan Kembali'
    | 'Hapus Permanen'
    | 'Edit Data'
    | 'Edit Pajak / KIR'
    | 'Edit Bangunan';
  reason: string;
  performedBy: string;
  timestamp: string; // ISO
}

export interface SystemAuditLog {
  id: string;
  action:
    | 'KONFIGURASI_API'
    | 'GANTI_MODE'
    | 'PING_KONEKSI'
    | 'AUTO_SETUP_DB'
    | 'PUSH_SINKRONISASI'
    | 'PULL_SINKRONISASI'
    | 'RESET_SANDBOX'
    | 'MANAJEMEN_USER_DEV';
  details: string;
  status: 'success' | 'error';
  performedBy: string;
  performedRole: 'DEVELOPER';
  timestamp: string; // ISO
}

export interface HrgaDatabase {
  version: number;
  vehicles: Vehicle[];
  taxRecords: VehicleTaxRecord[];
  fleetLogs: FleetLog[];
  vehicleLoans: VehicleLoan[];
  spareKeyLogs: SpareKeyAuditLog[];
  fieldAudits: FieldAuditRecord[];
  locations: BuildingLocation[];
  categories: AssetCategory[];
  buildingTickets: BuildingTicket[];
  placementLocations: PlacementLocation[];
  placementMutations: VehiclePlacementMutation[];
  importLogs: ImportAuditLog[];
  vehicleAuditLogs: VehicleAuditLog[];
  systemAuditLogs: SystemAuditLog[];
  settings: AppSettings;
}

export interface DueAlertItem {
  id: string;
  vehicleId: string;
  plateNumber: string;
  brandModel: string;
  alertType: 'STNK / Pajak Tahunan' | 'Ganti Plat 5 Tahunan' | 'Uji KIR';
  dueDate: string;
  daysLeft: number;
  severity: 'overdue' | 'warning' | 'upcoming';
}

export interface SpareKeyAlertItem {
  id: string;
  vehicleId: string;
  plateNumber: string;
  brandModel: string;
  spareKeyState: SpareKeyState;
  spareKeyLocation: string;
  lastChecked?: string;
  daysSinceCheck: number | null;
  reason: 'missing' | 'overdue';
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  latencyMs?: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}
