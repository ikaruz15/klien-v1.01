import type { FieldAuditRecord, ServiceLineItem } from '../types/hrga';

const FIELD_AUDITS_CACHE_KEY = 'hrga_ops_field_audits_cache_v1';
const KIR_CACHE_KEY = 'hrga_ops_kir_cache_v1';

export interface KirCachedFields {
  kirRequired?: boolean;
  kirNumber?: string;
  kirLastTestDate?: string;
  kirExpiryDate?: string;
  kirCost?: number;
  kirPhotoPath?: string;
  kirPhotoDataUrl?: string;
  kirPhotoName?: string;
}

interface KirCacheStore {
  vehicles: Record<string, KirCachedFields>;
  taxes: Record<string, KirCachedFields>;
}

export interface CachedFieldAuditPhoto {
  id: string;
  storagePath?: string;
  url?: string;
  name?: string;
  caption?: string;
}

export interface CachedFieldAudit extends FieldAuditRecord {
  /** Storage path di bucket hrga-media jika foto utama sudah diunggah ke cloud */
  photoPath?: string;
  /** Daftar hingga 3 foto bukti beserta storage path & caption */
  cachedPhotos?: CachedFieldAuditPhoto[];
}

export function loadFieldAuditsCache(): CachedFieldAudit[] {
  try {
    const raw = window.localStorage.getItem(FIELD_AUDITS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedFieldAudit[]) : [];
  } catch {
    return [];
  }
}

export function saveFieldAuditsCache(records: CachedFieldAudit[]): void {
  try {
    window.localStorage.setItem(FIELD_AUDITS_CACHE_KEY, JSON.stringify(records));
  } catch {
    // Abaikan jika quota browser penuh
  }
}

function readKirStore(): KirCacheStore {
  try {
    const raw = window.localStorage.getItem(KIR_CACHE_KEY);
    if (!raw) return { vehicles: {}, taxes: {} };
    const parsed = JSON.parse(raw) as Partial<KirCacheStore>;
    return {
      vehicles: parsed && typeof parsed.vehicles === 'object' && parsed.vehicles ? parsed.vehicles : {},
      taxes: parsed && typeof parsed.taxes === 'object' && parsed.taxes ? parsed.taxes : {},
    };
  } catch {
    return { vehicles: {}, taxes: {} };
  }
}

function writeKirStore(store: KirCacheStore): void {
  try {
    window.localStorage.setItem(KIR_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Abaikan jika quota browser penuh
  }
}

export function loadKirCache(): KirCacheStore {
  return readKirStore();
}

export function saveKirVehicleEntry(vehicleId: string, entry: KirCachedFields): void {
  if (!vehicleId) return;
  const store = readKirStore();
  store.vehicles[vehicleId] = {
    kirRequired: entry.kirRequired,
    kirNumber: entry.kirNumber,
    kirLastTestDate: entry.kirLastTestDate,
    kirExpiryDate: entry.kirExpiryDate,
    kirCost: entry.kirCost,
    kirPhotoPath: entry.kirPhotoPath,
    kirPhotoDataUrl: entry.kirPhotoPath ? undefined : entry.kirPhotoDataUrl,
    kirPhotoName: entry.kirPhotoName,
  };
  writeKirStore(store);
}

export function saveKirTaxEntry(taxId: string, entry: KirCachedFields): void {
  if (!taxId) return;
  const store = readKirStore();
  store.taxes[taxId] = {
    kirRequired: entry.kirRequired,
    kirNumber: entry.kirNumber,
    kirLastTestDate: entry.kirLastTestDate,
    kirExpiryDate: entry.kirExpiryDate,
    kirCost: entry.kirCost,
    kirPhotoPath: entry.kirPhotoPath,
    kirPhotoDataUrl: entry.kirPhotoPath ? undefined : entry.kirPhotoDataUrl,
    kirPhotoName: entry.kirPhotoName,
  };
  writeKirStore(store);
}

export function deleteKirCacheEntry(kind: 'vehicles' | 'taxes', id: string): void {
  const store = readKirStore();
  if (id in store[kind]) {
    delete store[kind][id];
    writeKirStore(store);
  }
}

export function hasAnyKirData(entry: KirCachedFields): boolean {
  return (
    entry.kirRequired !== undefined ||
    Boolean(entry.kirNumber) ||
    Boolean(entry.kirLastTestDate) ||
    Boolean(entry.kirExpiryDate) ||
    (entry.kirCost !== undefined && entry.kirCost > 0) ||
    Boolean(entry.kirPhotoPath) ||
    Boolean(entry.kirPhotoDataUrl)
  );
}

const MASTER_EXTRAS_CACHE_KEY = 'hrga_ops_master_extras_cache_v1';

export interface BuildingLocationCachedExtras {
  categoryId?: string;
  conditionStatus?: 'Baik' | 'Perlu Perhatian' | 'Perbaikan' | 'Nonaktif';
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface AuditMetaCached {
  updatedBy?: string;
  updatedAt?: string;
}

export interface VehicleExtrasCached extends AuditMetaCached {
  plannedLocation?: string;
  placementRemarks?: string;
}

interface MasterExtrasCacheStore {
  locations: Record<string, BuildingLocationCachedExtras>;
  categories: Record<string, AuditMetaCached>;
  vehicles: Record<string, VehicleExtrasCached>;
  taxes: Record<string, AuditMetaCached>;
}

function readMasterExtrasStore(): MasterExtrasCacheStore {
  try {
    const raw = window.localStorage.getItem(MASTER_EXTRAS_CACHE_KEY);
    if (!raw) return { locations: {}, categories: {}, vehicles: {}, taxes: {} };
    const parsed = JSON.parse(raw) as Partial<MasterExtrasCacheStore>;
    return {
      locations: parsed && typeof parsed.locations === 'object' && parsed.locations ? parsed.locations : {},
      categories: parsed && typeof parsed.categories === 'object' && parsed.categories ? parsed.categories : {},
      vehicles: parsed && typeof parsed.vehicles === 'object' && parsed.vehicles ? parsed.vehicles : {},
      taxes: parsed && typeof parsed.taxes === 'object' && parsed.taxes ? parsed.taxes : {},
    };
  } catch {
    return { locations: {}, categories: {}, vehicles: {}, taxes: {} };
  }
}

function writeMasterExtrasStore(store: MasterExtrasCacheStore): void {
  try {
    window.localStorage.setItem(MASTER_EXTRAS_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Abaikan jika quota browser penuh
  }
}

export function loadMasterExtrasCache(): MasterExtrasCacheStore {
  return readMasterExtrasStore();
}

export function saveBuildingLocationExtras(id: string, entry: BuildingLocationCachedExtras): void {
  if (!id) return;
  const store = readMasterExtrasStore();
  store.locations[id] = { ...entry };
  writeMasterExtrasStore(store);
}

export function saveVehicleExtrasCache(id: string, entry: VehicleExtrasCached): void {
  if (!id) return;
  const store = readMasterExtrasStore();
  const prev = store.vehicles[id];
  store.vehicles[id] = {
    updatedBy: entry.updatedBy ?? prev?.updatedBy,
    updatedAt: entry.updatedAt ?? prev?.updatedAt,
    plannedLocation: entry.plannedLocation,
    placementRemarks: entry.placementRemarks,
  };
  writeMasterExtrasStore(store);
}

export function saveAuditMetaCache(
  kind: 'categories' | 'vehicles' | 'taxes',
  id: string,
  meta: AuditMetaCached
): void {
  if (!id || (!meta.updatedBy && !meta.updatedAt)) return;
  const store = readMasterExtrasStore();
  store[kind][id] = {
    ...store[kind][id],
    updatedBy: meta.updatedBy ?? store[kind][id]?.updatedBy,
    updatedAt: meta.updatedAt ?? store[kind][id]?.updatedAt,
  };
  writeMasterExtrasStore(store);
}

export function deleteMasterExtrasEntry(
  kind: 'locations' | 'categories' | 'vehicles' | 'taxes',
  id: string
): void {
  const store = readMasterExtrasStore();
  if (id in store[kind]) {
    delete store[kind][id];
    writeMasterExtrasStore(store);
  }
}

const FLEET_LOG_ITEMS_CACHE_KEY = 'hrga_ops_fleet_log_items_cache_v1';

export interface FleetLogItemsCached {
  serviceItems?: ServiceLineItem[];
  additionalCost?: number;
  useManualTotal?: boolean;
}

type FleetLogItemsCacheStore = Record<string, FleetLogItemsCached>;

function readFleetLogItemsStore(): FleetLogItemsCacheStore {
  try {
    const raw = window.localStorage.getItem(FLEET_LOG_ITEMS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as FleetLogItemsCacheStore) : {};
  } catch {
    return {};
  }
}

function writeFleetLogItemsStore(store: FleetLogItemsCacheStore): void {
  try {
    window.localStorage.setItem(FLEET_LOG_ITEMS_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Abaikan jika quota browser penuh
  }
}

export function loadFleetLogItemsCache(): FleetLogItemsCacheStore {
  return readFleetLogItemsStore();
}

export function saveFleetLogItemsEntry(logId: string, entry: FleetLogItemsCached): void {
  if (!logId) return;
  const store = readFleetLogItemsStore();
  if (
    (!entry.serviceItems || entry.serviceItems.length === 0) &&
    !entry.additionalCost &&
    !entry.useManualTotal
  ) {
    delete store[logId];
  } else {
    store[logId] = {
      serviceItems: entry.serviceItems && entry.serviceItems.length > 0 ? entry.serviceItems : undefined,
      additionalCost: entry.additionalCost ? Math.round(entry.additionalCost) : undefined,
      useManualTotal: entry.useManualTotal || undefined,
    };
  }
  writeFleetLogItemsStore(store);
}

export function deleteFleetLogItemsEntry(logId: string): void {
  if (!logId) return;
  const store = readFleetLogItemsStore();
  if (logId in store) {
    delete store[logId];
    writeFleetLogItemsStore(store);
  }
}
