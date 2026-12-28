import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Image as ImageIcon,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { hrgaService } from '../../services/hrgaService';
import { uploadMediaAttachment, MAX_MEDIA_BYTES } from '../../services/supabaseMediaService';
import type {
  AssetCategory,
  BuildingLocation,
  SpareKeyState,
  Vehicle,
  VehicleAvailabilityStatus,
  VehicleType,
} from '../../types/hrga';
import {
  DEFAULT_APP_NAME,
  getSafeLogoSrc,
  resolveAppName,
  resolveOrgName,
} from '../../utils/branding';
import { formatDateId, formatNumberId, getRelativeIsoDate } from '../../utils/format';
import { isAdminOrDev, isDeveloper } from '../../utils/permissions';
import { loadPersistedUiState, savePersistedUiState } from '../../utils/sessionState';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CurrencyInput } from '../ui/CurrencyInput';
import { ExportDatabaseButton } from '../ui/ExportDatabaseButton';
import { AvailabilityBadge } from '../ui/UnitBadges';
import { ImportDataPanel } from '../settings/ImportDataPanel';
import { UserManagementPanel } from '../settings/UserManagementPanel';
import { DeveloperConsolePanel } from '../settings/DeveloperConsolePanel';
import { VehicleEditModal } from '../fleet/VehicleEditModal';
import { BuildingLocationEditModal } from '../building/BuildingLocationEditModal';

type SettingsTab =
  | 'general'
  | 'import'
  | 'users'
  | 'vehicles'
  | 'locations'
  | 'categories'
  | 'developer';
type VehicleStatusFilter = 'all' | 'active' | 'inactive';

const QUICK_REASONS_ARCHIVE = ['Dijual', 'Ditarik vendor', 'Rusak berat', 'Salah input'];
const QUICK_REASONS_DELETE = ['Salah input', 'Data duplikat', 'Unit uji coba'];

const VEHICLE_TYPES: VehicleType[] = [
  'MPV',
  'SUV',
  'Pickup / Box',
  'Minibus',
  'Sedan',
  'Motor Operasional',
];

const AVAILABILITY_STATUSES: VehicleAvailabilityStatus[] = [
  'Tersedia di Garasi',
  'Sedang Dipinjam',
  'Servis/Bengkel',
  'Nonaktif',
];

const KEY_STATES: SpareKeyState[] = ['Ada', 'Tidak Ada', 'Hilang'];

export function SettingsPage() {
  const {
    db,
    role,
    isCloudMode,
    updateSettings,
    addVehicle,
    updateVehicle,
    deactivateVehicle,
    reactivateVehicle,
    deleteVehicle,
    addLocation,
    updateLocation,
    deleteLocation,
    addCategory,
    updateCategory,
    deleteCategory,
    notify,
  } = useHrga();

  const isAdmin = isAdminOrDev(role);
  const isDev = isDeveloper(role);

  const [tab, setTab] = useState<SettingsTab>(() => {
    const initial = loadPersistedUiState().settingsTab;
    return initial === 'developer' && !isDeveloper(role) ? 'general' : initial;
  });

  useEffect(() => {
    if (!isDev && tab === 'developer') {
      setTab('general');
      return;
    }
    savePersistedUiState({ settingsTab: tab });
  }, [tab, isDev]);

  // General operational rules & developer branding state
  const [appName, setAppName] = useState(resolveAppName(db.settings));
  const [orgName, setOrgName] = useState(resolveOrgName(db.settings));
  const [logoUrl, setLogoUrl] = useState(db.settings.logoUrl ?? '');
  const [logoPath, setLogoPath] = useState(db.settings.logoPath ?? '');
  const [logoUploading, setLogoUploading] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [reminderDays, setReminderDays] = useState(db.settings.reminderDaysStnk);
  const [reminderKeyDays, setReminderKeyDays] = useState(db.settings.reminderDaysSpareKey ?? 30);

  useEffect(() => {
    setAppName(resolveAppName(db.settings));
    setOrgName(resolveOrgName(db.settings));
    setLogoUrl(db.settings.logoUrl ?? '');
    setLogoPath(db.settings.logoPath ?? '');
    setReminderDays(db.settings.reminderDaysStnk);
    setReminderKeyDays(db.settings.reminderDaysSpareKey ?? 30);
  }, [
    db.settings.appName,
    db.settings.organizationName,
    db.settings.logoUrl,
    db.settings.logoPath,
    db.settings.reminderDaysStnk,
    db.settings.reminderDaysSpareKey,
  ]);

  // Add Vehicle form state
  const [vUnitCode, setVUnitCode] = useState('');
  const [vPlate, setVPlate] = useState('');
  const [vOldPlate, setVOldPlate] = useState('');
  const [vModel, setVModel] = useState('');
  const [vType, setVType] = useState<VehicleType>('MPV');
  const [vBodyType, setVBodyType] = useState('');
  const [vYear, setVYear] = useState(new Date().getFullYear());
  const [vColor, setVColor] = useState('');
  const [vChassis, setVChassis] = useState('');
  const [vEngine, setVEngine] = useState('');
  const [vOwnerEntity, setVOwnerEntity] = useState('');
  const [vAssetHolder, setVAssetHolder] = useState('');
  const [vBpkbNumber, setVBpkbNumber] = useState('');
  const [vBpkbLocation, setVBpkbLocation] = useState('');
  const [vKaroseri, setVKaroseri] = useState('');
  const [vStnkDue, setVStnkDue] = useState(getRelativeIsoDate(90));
  const [vPlateDue, setVPlateDue] = useState(getRelativeIsoDate(730));
  const [vKm, setVKm] = useState(0);
  const [vAvail, setVAvail] = useState<VehicleAvailabilityStatus>('Tersedia di Garasi');
  const [vKeyState, setVKeyState] = useState<SpareKeyState>('Ada');
  const [vKeyLocation, setVKeyLocation] = useState('Brankas HRGA');
  const [vUnit, setVUnit] = useState('');
  const [vKirRequired, setVKirRequired] = useState(false);
  const [vKirNumber, setVKirNumber] = useState('');
  const [vKirLastDate, setVKirLastDate] = useState('');
  const [vKirExpiryDate, setVKirExpiryDate] = useState('');
  const [vKirCost, setVKirCost] = useState(0);

  // Add Location form state
  const [lName, setLName] = useState('');
  const [lAddress, setLAddress] = useState('');
  const [lAreas, setLAreas] = useState('');

  // Add Category form state
  const [cName, setCName] = useState('');
  const [cDesc, setCDesc] = useState('');

  const [deleteMasterTarget, setDeleteMasterTarget] = useState<{
    kind: 'location' | 'category';
    id: string;
    label: string;
  } | null>(null);

  const [vehicleStatusFilter, setVehicleStatusFilter] = useState<VehicleStatusFilter>('all');
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [editingLocation, setEditingLocation] = useState<BuildingLocation | null>(null);
  const [editingCategory, setEditingCategory] = useState<AssetCategory | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');
  const [vehicleActionModal, setVehicleActionModal] = useState<{
    kind: 'deactivate' | 'reactivate' | 'delete';
    vehicle: Vehicle;
  } | null>(null);
  const [vehicleActionReason, setVehicleActionReason] = useState('');

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isDev) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      notify('error', 'Format logo tidak didukung', 'Gunakan gambar JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      notify('error', 'Ukuran logo terlalu besar', 'Maksimal ukuran file logo adalah 5 MB.');
      return;
    }

    setLogoUploading(true);
    try {
      if (isCloudMode) {
        const uploaded = await uploadMediaAttachment({
          folder: 'branding',
          recordId: 'app-logo',
          fileName: file.name,
          file,
        });
        setLogoPath(uploaded.path);
        setLogoUrl(uploaded.signedUrl);
        notify('success', 'Logo berhasil diunggah', 'Klik "Simpan Pengaturan" untuk menerapkan ke seluruh aplikasi.');
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
          reader.readAsDataURL(file);
        });
        setLogoPath('');
        setLogoUrl(dataUrl);
        notify('success', 'Logo siap disimpan', 'Klik "Simpan Pengaturan" untuk menerapkan perubahan.');
      }
    } catch (err) {
      notify(
        'error',
        'Upload logo gagal',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah logo.'
      );
    } finally {
      setLogoUploading(false);
    }
  }

  function handleSaveGeneral(e: React.FormEvent) {
    e.preventDefault();
    if (isDev && !orgName.trim()) {
      notify('error', 'Validasi gagal', 'Subjudul / nama perusahaan klien wajib diisi.');
      return;
    }
    const trimmedLogoUrl = logoUrl.trim();
    if (isDev && trimmedLogoUrl && !getSafeLogoSrc(trimmedLogoUrl)) {
      notify(
        'error',
        'URL logo tidak valid',
        'Gunakan URL diawali https:// atau http://, atau upload file gambar.'
      );
      return;
    }
    updateSettings({
      ...db.settings,
      appName: isDev ? appName.trim() || DEFAULT_APP_NAME : db.settings.appName,
      organizationName: isDev ? orgName.trim() : db.settings.organizationName,
      logoUrl: isDev ? trimmedLogoUrl || undefined : db.settings.logoUrl,
      logoPath: isDev ? logoPath.trim() || undefined : db.settings.logoPath,
      reminderDaysStnk: Math.max(1, Math.min(365, Number(reminderDays) || 30)),
      reminderDaysSpareKey: Math.max(1, Math.min(365, Number(reminderKeyDays) || 30)),
    });
  }

  function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) {
      notify('warning', 'Akses terbatas', 'Hanya akun Admin HRGA yang dapat menambah master kendaraan.');
      return;
    }
    if (!vPlate.trim() || !vModel.trim()) {
      notify('error', 'Validasi gagal', 'Plat nomor dan merk/tipe kendaraan wajib diisi.');
      return;
    }
    addVehicle({
      unitCode: vUnitCode.trim().toUpperCase() || undefined,
      plateNumber: vPlate.trim().toUpperCase(),
      oldPlateNumber: vOldPlate.trim().toUpperCase() || undefined,
      brandModel: vModel.trim(),
      type: vType,
      bodyType: vBodyType.trim() || undefined,
      year: Number(vYear) || new Date().getFullYear(),
      color: vColor.trim() || undefined,
      chassisNumber: vChassis.trim() || undefined,
      engineNumber: vEngine.trim() || undefined,
      ownerEntity: vOwnerEntity.trim() || undefined,
      assetHolder: vAssetHolder.trim() || undefined,
      bpkbNumber: vBpkbNumber.trim() || undefined,
      bpkbLocation: vBpkbLocation.trim() || undefined,
      karoseriNotes: vKaroseri.trim() || undefined,
      stnkDueDate: vStnkDue,
      plate5YearDueDate: vPlateDue,
      lastOdometerKm: Math.max(0, Number(vKm) || 0),
      availabilityStatus: vAvail,
      spareKeyStatus:
        vKeyState === 'Ada'
          ? 'Tersedia di Lemari HRGA'
          : vKeyState === 'Tidak Ada'
            ? 'Dipinjam'
            : 'Tidak Ada',
      spareKeyState: vKeyState,
      spareKeyLocation: vKeyLocation.trim() || 'Brankas HRGA',
      assignedUnit: vUnit.trim() || 'Operasional Umum',
      kirRequired: vKirRequired,
      kirNumber: vKirRequired ? vKirNumber.trim() || undefined : undefined,
      kirLastTestDate: vKirRequired ? vKirLastDate || undefined : undefined,
      kirExpiryDate: vKirRequired ? vKirExpiryDate || undefined : undefined,
      kirCost: vKirRequired ? vKirCost : undefined,
    });
    setVUnitCode('');
    setVPlate('');
    setVOldPlate('');
    setVModel('');
    setVBodyType('');
    setVColor('');
    setVChassis('');
    setVEngine('');
    setVOwnerEntity('');
    setVAssetHolder('');
    setVBpkbNumber('');
    setVBpkbLocation('');
    setVKaroseri('');
    setVUnit('');
    setVKm(0);
    setVKirRequired(false);
    setVKirNumber('');
    setVKirLastDate('');
    setVKirExpiryDate('');
    setVKirCost(0);
  }

  function handleAddLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) {
      notify('warning', 'Akses terbatas', 'Hanya akun Admin HRGA yang dapat menambah master lokasi.');
      return;
    }
    if (!lName.trim()) {
      notify('error', 'Validasi gagal', 'Nama gedung / lokasi wajib diisi.');
      return;
    }
    const parsedAreas = lAreas
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    addLocation({
      name: lName.trim(),
      address: lAddress.trim() || '-',
      areas: parsedAreas.length > 0 ? parsedAreas : ['Area Umum'],
    });
    setLName('');
    setLAddress('');
    setLAreas('');
  }

  function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) {
      notify('warning', 'Akses terbatas', 'Hanya akun Admin HRGA yang dapat menambah kategori.');
      return;
    }
    if (!cName.trim()) {
      notify('error', 'Validasi gagal', 'Nama kategori perbaikan wajib diisi.');
      return;
    }
    addCategory({
      name: cName.trim(),
      description: cDesc.trim() || '-',
    });
    setCName('');
    setCDesc('');
  }

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="overflow-x-auto">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-md">
          {(
            [
              { id: 'general', label: 'Umum' },
              ...(isAdmin ? [{ id: 'users', label: 'Manajemen User' } as const] : []),
              ...(isAdmin ? [{ id: 'import', label: 'Import Data (Excel/CSV)' } as const] : []),
              { id: 'vehicles', label: `Master Armada (${db.vehicles.length})` },
              { id: 'locations', label: `Lokasi Gedung (${db.locations.length})` },
              { id: 'categories', label: `Kategori (${db.categories.length})` },
              ...(isDev ? [{ id: 'developer', label: 'Konsol Developer' } as const] : []),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.id
                  ? item.id === 'developer'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {!isAdmin &&
        tab !== 'general' &&
        tab !== 'import' &&
        tab !== 'users' &&
        tab !== 'developer' && (
          <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-900">
            Anda login sebagai <strong>Staf Lapangan / GA</strong>. Hanya akun <strong>Admin HRGA</strong> yang dapat menambah atau menghapus master data.
          </div>
        )}

      {/* TAB: Developer Console (Strictly DEVELOPER role only) */}
      {tab === 'developer' && isDev && <DeveloperConsolePanel />}

      {/* TAB: User Management (Admin / Developer Only) */}
      {tab === 'users' && <UserManagementPanel />}

      {/* TAB: Import Data (Excel/CSV) */}
      {tab === 'import' && <ImportDataPanel />}

      {/* TAB: General Operational Rules (No GAS/API or Reset Sandbox exposed to clients) */}
      {tab === 'general' && (
        <form
          onSubmit={handleSaveGeneral}
          className="max-w-3xl bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {isDev
                ? 'Branding Aplikasi, Identitas Klien & Aturan Pengingat'
                : 'Identitas Organisasi & Aturan Pengingat'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isDev
                ? 'Atur nama aplikasi, subjudul perusahaan klien, logo, serta batas hari pengingat operasional.'
                : 'Lihat identitas perusahaan serta kelola batas hari peringatan jatuh tempo STNK dan audit kunci cadangan.'}
            </p>
          </div>

          <div className="p-5 space-y-5">
            {isDev ? (
              <div className="rounded-md border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Branding Aplikasi (Khusus Developer)
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Berlaku di Login, Sidebar, Judul Tab &amp; PDF Control Card
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="set-app-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Nama Aplikasi
                    </label>
                    <input
                      id="set-app-name"
                      type="text"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      placeholder={DEFAULT_APP_NAME}
                      className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="set-org" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Subjudul / Nama Perusahaan Klien
                    </label>
                    <input
                      id="set-org"
                      type="text"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Operasional HRGA"
                      className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-2">
                    <label htmlFor="set-logo-url" className="block text-xs font-medium text-slate-700">
                      Logo (opsional URL atau upload)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="set-logo-url"
                        type="text"
                        value={logoPath ? '' : logoUrl}
                        onChange={(e) => {
                          setLogoPath('');
                          setLogoUrl(e.target.value);
                        }}
                        placeholder={
                          logoPath
                            ? `File terunggah: ${logoPath.split('/').pop()}`
                            : 'https://contoh.com/logo.png (atau upload file)'
                        }
                        className="flex-1 h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400"
                      />
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleLogoFileChange(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={logoUploading}
                        onClick={() => logoInputRef.current?.click()}
                        className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                      >
                        {logoUploading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        {logoUploading ? 'Mengunggah...' : 'Upload Logo'}
                      </button>
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <div className="w-12 h-12 rounded-md border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                        {getSafeLogoSrc(logoUrl) ? (
                          <img
                            src={getSafeLogoSrc(logoUrl)}
                            alt="Pratinjau logo"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-slate-300" />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex-1 min-w-0">
                        {logoUrl ? (
                          <p className="text-slate-700 font-medium truncate">
                            {logoPath
                              ? 'Logo tersimpan di Supabase Storage (hrga-media)'
                              : 'Logo menggunakan URL eksternal / gambar lokal'}
                          </p>
                        ) : (
                          <p>Belum ada logo. Format JPG, PNG, atau WebP (maks. 5 MB).</p>
                        )}
                        {isCloudMode && logoPath && (
                          <p className="text-amber-700 mt-0.5">
                            Agar logo file tampil sebelum login di HP baru, gunakan URL publik HTTPS atau aktifkan izin baca publik prefix <code>branding/</code> di bucket <code>hrga-media</code>.
                          </p>
                        )}
                      </div>
                      {(logoUrl || logoPath) && (
                        <button
                          type="button"
                          onClick={() => {
                            setLogoUrl('');
                            setLogoPath('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-xs font-medium text-red-700 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{resolveAppName(db.settings)}</p>
                  <p className="text-slate-500 mt-0.5">{resolveOrgName(db.settings)}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="w-3.5 h-3.5" />
                  Branding dikelola Developer
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-days" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pengingat Jatuh Tempo STNK
                </label>
                <div className="relative flex items-center">
                  <input
                    id="set-days"
                    type="number"
                    min={1}
                    max={365}
                    value={reminderDays}
                    onChange={(e) => setReminderDays(Number(e.target.value) || 30)}
                    className="w-full h-10 pl-3 pr-12 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
                  />
                  <span className="absolute right-3 text-xs text-slate-500">hari</span>
                </div>
              </div>

              <div>
                <label htmlFor="set-key-days" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Batas Audit Kunci Cadangan
                </label>
                <div className="relative flex items-center">
                  <input
                    id="set-key-days"
                    type="number"
                    min={1}
                    max={365}
                    value={reminderKeyDays}
                    onChange={(e) => setReminderKeyDays(Number(e.target.value) || 30)}
                    className="w-full h-10 pl-3 pr-12 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
                  />
                  <span className="absolute right-3 text-xs text-slate-500">hari</span>
                </div>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                Status Layanan Data:{' '}
                <strong className="text-slate-800">
                  {isCloudMode
                    ? 'Terhubung ke Supabase Cloud'
                    : db.settings.activeAdapter === 'rest'
                      ? 'Terkoneksi ke Database Cloud (Managed)'
                      : 'Mode Sandbox Lokal'}
                </strong>
              </span>
              <span className="text-slate-500">
                Konfigurasi server dikelola oleh tim Developer.
              </span>
            </div>
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
            <button
              type="submit"
              disabled={logoUploading}
              className="px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white disabled:opacity-60 cursor-pointer"
            >
              Simpan Pengaturan
            </button>
          </div>
        </form>
      )}

      {tab === 'general' && isAdmin && (
        <section className="max-w-2xl bg-white border border-slate-200 rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Export Database (.xlsx)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Unduh seluruh data aktif (armada, pajak &amp; KIR, audit lapangan, riwayat servis, peminjaman, kunci cadangan, dan bangunan) dalam satu file Excel multi-sheet.
            </p>
          </div>
          <ExportDatabaseButton variant="primary" className="shrink-0" />
        </section>
      )}

      {/* TAB: Master Vehicles */}
      {tab === 'vehicles' && (
        <div className="space-y-5">
          {isAdmin && (
            <form
              onSubmit={handleAddVehicle}
              className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">Tambah Unit Armada Baru</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={vUnitCode}
                  onChange={(e) => setVUnitCode(e.target.value)}
                  placeholder="ID Unit (auto jika kosong, mis. GA-008)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono uppercase text-slate-900"
                />
                <input
                  type="text"
                  required
                  value={vPlate}
                  onChange={(e) => setVPlate(e.target.value)}
                  placeholder="Nopol Aktif * (mis. B 1234 XYZ)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono uppercase text-slate-900"
                />
                <input
                  type="text"
                  value={vOldPlate}
                  onChange={(e) => setVOldPlate(e.target.value)}
                  placeholder="Nopol Lama (opsional)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono uppercase text-slate-900"
                />
                <input
                  type="text"
                  required
                  value={vModel}
                  onChange={(e) => setVModel(e.target.value)}
                  placeholder="Jenis / Merk Kendaraan *"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value as VehicleType)}
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                >
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={vBodyType}
                  onChange={(e) => setVBodyType(e.target.value)}
                  placeholder="Tipe Bodi (mis. Box Pendingin)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={vColor}
                  onChange={(e) => setVColor(e.target.value)}
                  placeholder="Warna (mis. Putih)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={vUnit}
                  onChange={(e) => setVUnit(e.target.value)}
                  placeholder="Lokasi / Dapur Terkini"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={vOwnerEntity}
                  onChange={(e) => setVOwnerEntity(e.target.value)}
                  placeholder="Pemilik / PT"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={vAssetHolder}
                  onChange={(e) => setVAssetHolder(e.target.value)}
                  placeholder="Pemegang Asset"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={vBpkbNumber}
                  onChange={(e) => setVBpkbNumber(e.target.value)}
                  placeholder="No. BPKB"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  value={vBpkbLocation}
                  onChange={(e) => setVBpkbLocation(e.target.value)}
                  placeholder="Posisi BPKB (mis. Brankas HO)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={vChassis}
                  onChange={(e) => setVChassis(e.target.value)}
                  placeholder="No. Rangka"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  value={vEngine}
                  onChange={(e) => setVEngine(e.target.value)}
                  placeholder="No. Mesin"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  value={vKaroseri}
                  onChange={(e) => setVKaroseri(e.target.value)}
                  placeholder="Karoseri / Keterangan Spesifikasi"
                  className="sm:col-span-2 h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                />
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">STNK Tahunan</label>
                  <input
                    type="date"
                    value={vStnkDue}
                    onChange={(e) => setVStnkDue(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Plat 5 Tahunan</label>
                  <input
                    type="date"
                    value={vPlateDue}
                    onChange={(e) => setVPlateDue(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">KM Terakhir &amp; Tahun</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={vKm}
                      onChange={(e) => setVKm(Number(e.target.value) || 0)}
                      placeholder="KM"
                      className="flex-1 min-w-0 h-10 px-2 rounded-md border border-slate-300 bg-white text-xs font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min={1990}
                      max={2030}
                      value={vYear}
                      onChange={(e) => setVYear(Number(e.target.value) || 2024)}
                      className="w-20 h-10 px-2 rounded-md border border-slate-300 bg-white text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Status Ketersediaan</label>
                  <select
                    value={vAvail}
                    onChange={(e) => setVAvail(e.target.value as VehicleAvailabilityStatus)}
                    className="w-full h-10 px-2 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                  >
                    {AVAILABILITY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Status Kunci Cadangan</label>
                  <select
                    value={vKeyState}
                    onChange={(e) => setVKeyState(e.target.value as SpareKeyState)}
                    className="w-full h-10 px-2 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                  >
                    {KEY_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-1">Lokasi Penyimpanan Kunci Cadangan</label>
                  <input
                    type="text"
                    value={vKeyLocation}
                    onChange={(e) => setVKeyLocation(e.target.value)}
                    placeholder="Contoh: Brankas HRGA · Rak A-04"
                    className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700">Data Uji KIR</p>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={vKirRequired}
                        onChange={(e) => setVKirRequired(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Wajib Uji KIR
                    </label>
                  </div>
                  {vKirRequired && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">No. Uji KIR</label>
                        <input
                          type="text"
                          value={vKirNumber}
                          onChange={(e) => setVKirNumber(e.target.value)}
                          placeholder="JKT-123456"
                          className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Tgl Uji Terakhir</label>
                        <input
                          type="date"
                          value={vKirLastDate}
                          onChange={(e) => setVKirLastDate(e.target.value)}
                          className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Masa Aktif KIR Berikutnya</label>
                        <input
                          type="date"
                          value={vKirExpiryDate}
                          onChange={(e) => setVKirExpiryDate(e.target.value)}
                          className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Biaya Uji KIR (Rp)</label>
                        <CurrencyInput
                          value={vKirCost}
                          onChange={setVKirCost}
                          placeholder="0"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Kendaraan
              </button>
            </form>
          )}

          {/* Filter Status Master Armada */}
          {(() => {
            const activeCount = db.vehicles.filter((v) => v.availabilityStatus !== 'Nonaktif').length;
            const inactiveCount = db.vehicles.length - activeCount;
            const filteredMasterVehicles = db.vehicles.filter((v) => {
              if (vehicleStatusFilter === 'active') return v.availabilityStatus !== 'Nonaktif';
              if (vehicleStatusFilter === 'inactive') return v.availabilityStatus === 'Nonaktif';
              return true;
            });

            return (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex p-1 bg-slate-200/70 rounded-md self-start">
                    {(
                      [
                        { id: 'all', label: `Semua (${db.vehicles.length})` },
                        { id: 'active', label: `Aktif (${activeCount})` },
                        { id: 'inactive', label: `Nonaktif (${inactiveCount})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVehicleStatusFilter(opt.id)}
                        className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          vehicleStatusFilter === opt.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">
                    {isAdmin
                      ? 'Unit yang memiliki riwayat dikunci dari hapus permanen — gunakan Nonaktifkan / Arsipkan.'
                      : 'Tampilan baca-saja untuk Staf Lapangan.'}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-200">
                  {filteredMasterVehicles.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Tidak ada unit armada pada filter status ini.
                    </div>
                  ) : (
                    filteredMasterVehicles.map((v) => {
                      const isInactive = v.availabilityStatus === 'Nonaktif';
                      const counts = hrgaService.getVehicleHistoryCounts(db, v.id);
                      const hasHistory = counts.totalCount > 0;
                      const historyBreakdown = [
                        counts.serviceCount > 0 ? `${counts.serviceCount} servis` : '',
                        counts.inspectionCount > 0 ? `${counts.inspectionCount} inspeksi` : '',
                        counts.loanCount > 0 ? `${counts.loanCount} pinjam` : '',
                        counts.keyAuditCount > 0 ? `${counts.keyAuditCount} cek kunci` : '',
                      ]
                        .filter(Boolean)
                        .join(', ');

                      return (
                        <div
                          key={v.id}
                          className={`px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                            isInactive ? 'bg-slate-50/70' : 'bg-white'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold">
                                {v.unitCode}
                              </span>
                              <p className="text-sm font-semibold text-slate-900">
                                <span className="font-mono">{v.plateNumber}</span> — {v.brandModel} ({v.year})
                              </p>
                              <AvailabilityBadge status={v.availabilityStatus} />
                            </div>
                            <p className="text-xs text-slate-500">
                              {v.oldPlateNumber ? `Nopol Lama: ${v.oldPlateNumber} · ` : ''}
                              {v.assignedUnit}
                              {v.ownerEntity ? ` · ${v.ownerEntity}` : ''}
                              {v.bpkbLocation ? ` · BPKB: ${v.bpkbLocation}` : ''} · STNK{' '}
                              {formatDateId(v.stnkDueDate)} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatNumberId(v.lastOdometerKm)} km
                              </span>{' '}
                              · Kunci: {v.spareKeyState} ({v.spareKeyLocation})
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {hasHistory
                                ? `Riwayat tercatat: ${historyBreakdown}`
                                : 'Belum memiliki riwayat transaksi (aman dihapus permanen jika salah input).'}
                            </p>
                            {isInactive && (v.deactivationReason || v.deactivatedBy) && (
                              <p className="text-[11px] text-amber-800">
                                Arsip: {v.deactivationReason ?? '-'}
                                {v.deactivatedBy ? ` · Oleh ${v.deactivatedBy}` : ''}
                                {v.deactivatedAt
                                  ? ` (${new Date(v.deactivatedAt).toLocaleString('id-ID')})`
                                  : ''}
                              </p>
                            )}
                          </div>

                          {isAdmin ? (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingVehicle(v)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 shrink-0" />
                                Edit
                              </button>
                              {isInactive ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVehicleActionReason('');
                                    setVehicleActionModal({ kind: 'reactivate', vehicle: v });
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-50 text-xs font-medium text-emerald-800 whitespace-nowrap cursor-pointer"
                                >
                                  <ArchiveRestore className="w-3.5 h-3.5 shrink-0" />
                                  Aktifkan Kembali
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVehicleActionReason('');
                                    setVehicleActionModal({ kind: 'deactivate', vehicle: v });
                                  }}
                                  disabled={counts.hasActiveLoan}
                                  title={
                                    counts.hasActiveLoan
                                      ? 'Selesaikan peminjaman aktif terlebih dahulu sebelum menonaktifkan'
                                      : 'Arsipkan unit tanpa menghapus riwayat Control Card'
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-white hover:bg-amber-50 text-xs font-medium text-amber-900 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <Archive className="w-3.5 h-3.5 shrink-0" />
                                  Nonaktifkan / Arsipkan
                                </button>
                              )}

                              {hasHistory ? (
                                <button
                                  type="button"
                                  disabled
                                  title={`Hapus permanen dikunci karena sudah memiliki riwayat (${historyBreakdown}). Gunakan Nonaktifkan / Arsipkan.`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-slate-100 text-xs font-medium text-slate-400 whitespace-nowrap cursor-not-allowed"
                                >
                                  <Lock className="w-3.5 h-3.5 shrink-0" />
                                  Hapus Permanen
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVehicleActionReason('');
                                    setVehicleActionModal({ kind: 'delete', vehicle: v });
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-xs font-medium text-red-700 whitespace-nowrap cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                  Hapus Permanen
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-400 shrink-0">
                              <Lock className="w-3.5 h-3.5" />
                              Khusus Admin
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Vehicle Lifecycle Audit Log */}
                {db.vehicleAuditLogs && db.vehicleAuditLogs.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Audit Log Perubahan Status Armada ({db.vehicleAuditLogs.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-slate-200 text-xs">
                      {db.vehicleAuditLogs.slice(0, 20).map((log) => (
                        <div
                          key={log.id}
                          className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              <span className="font-mono">{log.plateNumber}</span> — {log.brandModel}{' '}
                              <span
                                className={`ml-1 inline-flex items-center px-1.5 py-0.5 rounded border text-[11px] font-medium leading-none ${
                                  log.action === 'Hapus Permanen'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : log.action === 'Nonaktifkan'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : log.action === 'Edit Data' ||
                                          log.action === 'Edit Pajak / KIR' ||
                                          log.action === 'Edit Bangunan'
                                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                }`}
                              >
                                {log.action}
                              </span>
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              Alasan: {log.reason} · Oleh:{' '}
                              <strong className="font-medium">{log.performedBy}</strong>
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {new Date(log.timestamp).toLocaleString('id-ID')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* TAB: Master Locations */}
      {tab === 'locations' && (
        <div className="space-y-5">
          {isAdmin && (
            <form
              onSubmit={handleAddLocation}
              className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">Tambah Lokasi / Gedung</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={lName}
                  onChange={(e) => setLName(e.target.value)}
                  placeholder="Nama Gedung / Cabang"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
                <input
                  type="text"
                  value={lAddress}
                  onChange={(e) => setLAddress(e.target.value)}
                  placeholder="Alamat Lengkap"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
                <textarea
                  rows={2}
                  value={lAreas}
                  onChange={(e) => setLAreas(e.target.value)}
                  placeholder="Daftar area/ruangan (pisahkan dengan koma, mis: Lobi, Ruang Rapat, Pantry, Parkir)"
                  className="sm:col-span-2 p-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Lokasi
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-200">
            {db.locations.map((loc) => (
              <div
                key={loc.id}
                className="px-5 py-4 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{loc.name}</p>
                    {loc.conditionStatus && (
                      <span
                        className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                          loc.conditionStatus === 'Baik'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : loc.conditionStatus === 'Perlu Perhatian'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : loc.conditionStatus === 'Perbaikan'
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {loc.conditionStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{loc.address}</p>
                  <p className="text-xs text-slate-600 mt-2">
                    <span className="font-medium text-slate-700">Area/Ruangan:</span>{' '}
                    {loc.areas.join(' · ')}
                  </p>
                  {loc.notes && (
                    <p className="text-xs text-slate-500 mt-1">Catatan: {loc.notes}</p>
                  )}
                  {loc.updatedBy && (
                    <p className="text-[11px] text-slate-400 mt-1">
                      Terakhir diubah oleh {loc.updatedBy}
                    </p>
                  )}
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingLocation(loc)}
                      className="p-2 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                      aria-label={`Edit ${loc.name}`}
                      title={`Edit ${loc.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteMasterTarget({
                          kind: 'location',
                          id: loc.id,
                          label: loc.name,
                        })
                      }
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      aria-label={`Hapus ${loc.name}`}
                      title={`Hapus ${loc.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: Categories */}
      {tab === 'categories' && (
        <div className="space-y-5">
          {isAdmin && (
            <form
              onSubmit={handleAddCategory}
              className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">Tambah Kategori Perbaikan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Nama Kategori (mis. Jaringan & IT)"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
                <input
                  type="text"
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  placeholder="Keterangan singkat"
                  className="h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Kategori
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-200">
            {db.categories.map((cat) => (
              <div
                key={cat.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{cat.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{cat.description}</p>
                  {cat.updatedBy && (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Terakhir diubah oleh {cat.updatedBy}
                    </p>
                  )}
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(cat);
                        setEditCatName(cat.name);
                        setEditCatDesc(cat.description ?? '');
                      }}
                      className="p-2 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                      aria-label={`Edit ${cat.name}`}
                      title={`Edit ${cat.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteMasterTarget({
                          kind: 'category',
                          id: cat.id,
                          label: cat.name,
                        })
                      }
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      aria-label={`Hapus ${cat.name}`}
                      title={`Hapus ${cat.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteMasterTarget)}
        title="Hapus Data Master?"
        description={`"${deleteMasterTarget?.label ?? ''}" akan dihapus dari daftar master. Riwayat transaksi lama tetap tersimpan.`}
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteMasterTarget(null)}
        onConfirm={() => {
          if (deleteMasterTarget) {
            if (deleteMasterTarget.kind === 'location') deleteLocation(deleteMasterTarget.id);
            else deleteCategory(deleteMasterTarget.id);
          }
          setDeleteMasterTarget(null);
        }}
      />

      {/* Vehicle Deactivate / Reactivate / Delete Modal with Reason & Audit */}
      {vehicleActionModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setVehicleActionModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = vehicleActionReason.trim();
              if (
                (vehicleActionModal.kind === 'deactivate' ||
                  vehicleActionModal.kind === 'delete') &&
                !trimmed
              ) {
                notify('error', 'Alasan wajib diisi', 'Cantumkan alasan untuk tercatat di audit log.');
                return;
              }
              let ok = false;
              if (vehicleActionModal.kind === 'deactivate') {
                ok = deactivateVehicle(vehicleActionModal.vehicle.id, trimmed);
              } else if (vehicleActionModal.kind === 'reactivate') {
                ok = reactivateVehicle(
                  vehicleActionModal.vehicle.id,
                  trimmed || 'Diaktifkan kembali untuk operasional.'
                );
              } else {
                ok = deleteVehicle(vehicleActionModal.vehicle.id, trimmed);
              }
              if (ok) {
                setVehicleActionModal(null);
                setVehicleActionReason('');
              }
            }}
            className="w-full max-w-md bg-white border border-slate-200 rounded-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {vehicleActionModal.kind === 'deactivate'
                  ? 'Nonaktifkan / Arsipkan Unit Armada'
                  : vehicleActionModal.kind === 'reactivate'
                    ? 'Aktifkan Kembali Unit Armada'
                    : 'Hapus Permanen Unit Armada'}
              </h3>
              <button
                type="button"
                onClick={() => setVehicleActionModal(null)}
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-md bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-slate-900">
                  <span className="font-mono">{vehicleActionModal.vehicle.plateNumber}</span> —{' '}
                  {vehicleActionModal.vehicle.brandModel} ({vehicleActionModal.vehicle.year})
                </p>
                <p className="text-slate-600 mt-1">
                  {vehicleActionModal.kind === 'deactivate'
                    ? 'Unit akan disembunyikan dari form peminjaman dan inspeksi baru. Seluruh riwayat servis, peminjaman, dan Control Card tetap tersimpan utuh.'
                    : vehicleActionModal.kind === 'reactivate'
                      ? 'Status unit akan kembali menjadi "Tersedia di Garasi" dan kembali muncul di form operasional.'
                      : 'Tindakan ini menghapus data master unit secara permanen karena belum memiliki riwayat transaksi. Audit log penghapusan tetap dicatat.'}
                </p>
              </div>

              {(vehicleActionModal.kind === 'deactivate' ||
                vehicleActionModal.kind === 'delete') && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-600">Pilih alasan cepat:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(vehicleActionModal.kind === 'deactivate'
                      ? QUICK_REASONS_ARCHIVE
                      : QUICK_REASONS_DELETE
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setVehicleActionReason(preset)}
                        className={`px-2.5 py-1 rounded border text-xs cursor-pointer transition-colors ${
                          vehicleActionReason === preset
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="veh-action-reason"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Catatan Alasan{' '}
                  {vehicleActionModal.kind === 'reactivate' ? '(Opsional)' : '*'}
                </label>
                <textarea
                  id="veh-action-reason"
                  rows={2}
                  required={vehicleActionModal.kind !== 'reactivate'}
                  value={vehicleActionReason}
                  onChange={(e) => setVehicleActionReason(e.target.value)}
                  placeholder={
                    vehicleActionModal.kind === 'deactivate'
                      ? 'Contoh: Unit dijual per Desember 2026 / ditarik vendor sewa'
                      : vehicleActionModal.kind === 'reactivate'
                        ? 'Contoh: Selesai masa istirahat / kembali operasional cabang'
                        : 'Contoh: Salah input plat nomor saat pendaftaran awal'
                  }
                  className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setVehicleActionModal(null)}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-md text-xs font-medium text-white cursor-pointer ${
                  vehicleActionModal.kind === 'delete'
                    ? 'bg-red-700 hover:bg-red-800'
                    : vehicleActionModal.kind === 'deactivate'
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {vehicleActionModal.kind === 'deactivate'
                  ? 'Ya, Nonaktifkan'
                  : vehicleActionModal.kind === 'reactivate'
                    ? 'Aktifkan Kembali'
                    : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </form>
        </div>
      )}

      {isAdmin && (
        <VehicleEditModal
          vehicle={editingVehicle}
          onClose={() => setEditingVehicle(null)}
          onSave={updateVehicle}
        />
      )}

      {isAdmin && (
        <BuildingLocationEditModal
          location={editingLocation}
          categories={db.categories}
          onClose={() => setEditingLocation(null)}
          onSave={updateLocation}
        />
      )}

      {isAdmin && editingCategory && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingCategory(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const ok = updateCategory({
                ...editingCategory,
                name: editCatName.trim(),
                description: editCatDesc.trim(),
              });
              if (ok) setEditingCategory(null);
            }}
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-sm font-bold text-slate-900">Edit Kategori Fasilitas</h3>
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup modal edit kategori"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Kategori <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  value={editCatDesc}
                  onChange={(e) => setEditCatDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-y"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="h-9 px-3.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
