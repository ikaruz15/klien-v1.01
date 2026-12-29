import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  AppSettings,
  AssetCategory,
  BuildingLocation,
  BuildingTicket,
  FieldAuditChecklist,
  FieldAuditPhoto,
  FieldAuditRecord,
  FleetLog,
  HrgaDatabase,
  ImportAuditLog,
  PhysicalConditionStatus,
  PlacementLocation,
  PlacementMutationStatus,
  PlacementStatus,
  ServiceDocumentStatus,
  SpareKeyAuditLog,
  SpareKeyState,
  SpareKeyStatus,
  SystemAuditLog,
  TicketStatus,
  Vehicle,
  VehicleAuditLog,
  VehicleAvailabilityStatus,
  VehicleLoan,
  VehiclePlacementMutation,
  VehicleTaxRecord,
  VehicleType,
} from '../types/hrga';
import { createEmptyDatabase, SEED_VERSION } from '../data/seedData';
import { formatSupabaseError, requireSupabase } from '../lib/supabaseClient';
import {
  clearSignedUrlCache,
  getSignedMediaUrls,
  uploadMediaAttachment,
} from './supabaseMediaService';
import {
  DEFAULT_APP_NAME,
  DEFAULT_ORG_NAME,
  getSafeLogoSrc,
  isExpiringSignedUrl,
  loadCachedBranding,
  saveCachedBranding,
  type BrandingConfig,
} from '../utils/branding';
import {
  deleteFleetLogItemsEntry,
  deleteKirCacheEntry,
  deleteMasterExtrasEntry,
  loadFieldAuditsCache,
  loadFleetLogItemsCache,
  loadKirCache,
  loadMasterExtrasCache,
  saveAuditMetaCache,
  saveBuildingLocationExtras,
  saveFieldAuditsCache,
  saveFleetLogItemsEntry,
  saveKirTaxEntry,
  saveKirVehicleEntry,
  saveVehicleExtrasCache,
  type AuditMetaCached,
  type BuildingLocationCachedExtras,
  type CachedFieldAudit,
  type CachedFieldAuditPhoto,
  type FleetLogItemsCached,
  type KirCachedFields,
  type VehicleExtrasCached,
} from '../utils/fleetExtrasCache';
import { getFieldAuditPhotos, MAX_FIELD_AUDIT_PHOTOS } from '../utils/fieldAuditPhotos';
import { normalizeServiceItems } from '../utils/serviceItems';

type DbRow = Record<string, unknown>;

const mediaPathMemory = new Map<string, string>(); // key: `${table}:${id}:${field}` -> storage path

function optStr(val: unknown): string | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  return String(val);
}

function nullStr(val: unknown): string | null {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  return String(val).trim();
}

function optNum(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function dateOrNull(val: unknown): string | null {
  const s = nullStr(val);
  return s ? s.slice(0, 10) : null;
}

function isoOrNull(val: unknown): string | null {
  const s = nullStr(val);
  return s || null;
}

function mediaKey(table: string, id: string, field: string): string {
  return `${table}:${id}:${field}`;
}

async function resolveOrUploadPhoto(params: {
  table:
    | 'fleet_logs'
    | 'vehicle_loans'
    | 'building_tickets'
    | 'vehicles'
    | 'vehicle_tax_records'
    | 'field_audits';
  folder: 'fleet-logs' | 'loans' | 'building-tickets';
  recordId: string;
  field: string;
  value?: string;
  fileName?: string;
}): Promise<string | null> {
  const raw = params.value?.trim() ?? '';
  if (!raw) {
    mediaPathMemory.delete(mediaKey(params.table, params.recordId, params.field));
    return null;
  }

  if (raw.startsWith('data:')) {
    const uploaded = await uploadMediaAttachment({
      folder: params.folder,
      recordId: params.recordId,
      fileName: params.fileName || `${params.field}.jpg`,
      dataUrl: raw,
    });
    mediaPathMemory.set(mediaKey(params.table, params.recordId, params.field), uploaded.path);
    return uploaded.path;
  }

  // If this value is an active signed URL returned by Supabase Storage, keep its canonical storage path
  const knownPath = mediaPathMemory.get(mediaKey(params.table, params.recordId, params.field));
  if (knownPath && /^https?:\/\//i.test(raw)) {
    return knownPath;
  }

  // If already a raw storage path (e.g. fleet-logs/...), keep it
  if (!/^https?:\/\//i.test(raw)) {
    mediaPathMemory.set(mediaKey(params.table, params.recordId, params.field), raw);
    return raw;
  }

  return raw;
}

// =====================================================================
// MAPPERS: snake_case (Supabase) <-> camelCase (Frontend)
// =====================================================================

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|could not find the table/i.test(String(error.message ?? ''))
  );
}

function isMissingOptionalColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /kir_|updated_by|category_id|condition_status|planned_location|placement_remarks|'photos'|column .*photos|service_items|additional_cost|use_manual_total/i.test(
      String(error.message ?? '')
    )
  );
}

const OPTIONAL_ROW_KEYS_BY_TABLE: Record<string, readonly string[]> = {
  vehicles: [
    'kir_required',
    'kir_number',
    'kir_last_test_date',
    'kir_expiry_date',
    'kir_cost',
    'kir_photo_path',
    'kir_photo_name',
    'planned_location',
    'placement_remarks',
    'updated_by',
  ],
  vehicle_tax_records: [
    'kir_required',
    'kir_number',
    'kir_last_test_date',
    'kir_expiry_date',
    'kir_cost',
    'kir_photo_path',
    'kir_photo_name',
    'updated_by',
  ],
  building_locations: ['category_id', 'condition_status', 'notes', 'updated_by', 'updated_at'],
  asset_categories: ['updated_by', 'updated_at'],
  field_audits: ['photos'],
  fleet_logs: ['service_items', 'additional_cost', 'use_manual_total'],
};

function stripOptionalKeys(table: string, rows: DbRow[]): DbRow[] {
  const keys = OPTIONAL_ROW_KEYS_BY_TABLE[table] ?? [];
  if (keys.length === 0) return rows;
  return rows.map((row) => {
    const copy: DbRow = { ...row };
    for (const k of keys) delete copy[k];
    return copy;
  });
}

function vehicleFromRow(
  r: DbRow,
  signedMap: Map<string, string>,
  cachedKir?: KirCachedFields,
  cachedMeta?: VehicleExtrasCached
): Vehicle {
  const id = String(r.id);
  const hasKirCol = Object.prototype.hasOwnProperty.call(r, 'kir_required');
  const hasUpdatedByCol = Object.prototype.hasOwnProperty.call(r, 'updated_by');
  const hasPlannedCol = Object.prototype.hasOwnProperty.call(r, 'planned_location');
  const hasRemarksCol = Object.prototype.hasOwnProperty.call(r, 'placement_remarks');
  const dbKirPhotoPath = optStr(r.kir_photo_path);
  const effectiveKirPhotoPath = hasKirCol ? dbKirPhotoPath : cachedKir?.kirPhotoPath;
  if (effectiveKirPhotoPath) {
    mediaPathMemory.set(mediaKey('vehicles', id, 'kirPhotoDataUrl'), effectiveKirPhotoPath);
  }
  const resolvedKirPhoto = effectiveKirPhotoPath
    ? signedMap.get(effectiveKirPhotoPath) ?? effectiveKirPhotoPath
    : hasKirCol
      ? undefined
      : cachedKir?.kirPhotoDataUrl;

  return {
    id,
    unitCode: String(r.unit_code ?? ''),
    plateNumber: String(r.plate_number ?? '-'),
    oldPlateNumber: optStr(r.old_plate_number),
    brandModel: String(r.brand_model ?? '-'),
    type: (String(r.type ?? 'MPV') as VehicleType),
    bodyType: optStr(r.body_type),
    year: num(r.year, new Date().getFullYear()),
    color: optStr(r.color),
    chassisNumber: optStr(r.chassis_number),
    engineNumber: optStr(r.engine_number),
    ownerEntity: optStr(r.owner_entity),
    assetHolder: optStr(r.asset_holder),
    bpkbNumber: optStr(r.bpkb_number),
    bpkbLocation: optStr(r.bpkb_location),
    karoseriNotes: optStr(r.karoseri_notes),
    stnkDueDate: String(r.stnk_due_date ?? '').slice(0, 10),
    plate5YearDueDate: String(r.plate_5year_due_date ?? '').slice(0, 10),
    lastOdometerKm: num(r.last_odometer_km, 0),
    availabilityStatus: (String(r.availability_status ?? 'Tersedia di Garasi') as VehicleAvailabilityStatus),
    spareKeyStatus: (String(r.spare_key_status ?? 'Tersedia di Lemari HRGA') as SpareKeyStatus),
    spareKeyState: (String(r.spare_key_state ?? 'Ada') as SpareKeyState),
    spareKeyLocation: String(r.spare_key_location ?? 'Brankas HRGA'),
    spareKeyLastChecked: optStr(r.spare_key_last_checked)?.slice(0, 10),
    spareKeyCheckedBy: optStr(r.spare_key_checked_by),
    assignedUnit: String(r.assigned_unit ?? 'Belum Ditempatkan'),
    plannedLocation: hasPlannedCol
      ? optStr(r.planned_location)
      : cachedMeta?.plannedLocation,
    placementRemarks: hasRemarksCol
      ? optStr(r.placement_remarks)
      : cachedMeta?.placementRemarks,
    placementStartDate: optStr(r.placement_start_date)?.slice(0, 10),
    placementStatus: optStr(r.placement_status) as PlacementStatus | undefined,
    locationNeedsVerification: Boolean(r.location_needs_verification),
    rawImportedLocation: optStr(r.raw_imported_location),
    notes: optStr(r.notes),
    deactivatedAt: optStr(r.deactivated_at),
    deactivatedBy: optStr(r.deactivated_by),
    deactivationReason: optStr(r.deactivation_reason),
    kirRequired: hasKirCol ? Boolean(r.kir_required) : cachedKir?.kirRequired,
    kirNumber: hasKirCol ? optStr(r.kir_number) : cachedKir?.kirNumber,
    kirLastTestDate: hasKirCol
      ? optStr(r.kir_last_test_date)?.slice(0, 10)
      : cachedKir?.kirLastTestDate,
    kirExpiryDate: hasKirCol
      ? optStr(r.kir_expiry_date)?.slice(0, 10)
      : cachedKir?.kirExpiryDate,
    kirCost: hasKirCol ? optNum(r.kir_cost) : cachedKir?.kirCost,
    kirPhotoDataUrl: resolvedKirPhoto,
    kirPhotoName: hasKirCol ? optStr(r.kir_photo_name) : cachedKir?.kirPhotoName,
    updatedBy: hasUpdatedByCol ? optStr(r.updated_by) ?? cachedMeta?.updatedBy : cachedMeta?.updatedBy,
    updatedAt: optStr(r.updated_at) ?? cachedMeta?.updatedAt,
  };
}

async function vehicleToRow(v: Vehicle): Promise<DbRow> {
  const kirPhotoPath = await resolveOrUploadPhoto({
    table: 'vehicles',
    folder: 'fleet-logs',
    recordId: v.id,
    field: 'kirPhotoDataUrl',
    value: v.kirPhotoDataUrl,
    fileName: v.kirPhotoName ?? `kir-${v.unitCode || v.id}.jpg`,
  });
  saveKirVehicleEntry(v.id, {
    kirRequired: v.kirRequired,
    kirNumber: v.kirNumber,
    kirLastTestDate: v.kirLastTestDate,
    kirExpiryDate: v.kirExpiryDate,
    kirCost: v.kirCost,
    kirPhotoPath: kirPhotoPath ?? undefined,
    kirPhotoDataUrl: !kirPhotoPath ? v.kirPhotoDataUrl : undefined,
    kirPhotoName: v.kirPhotoName,
  });
  saveVehicleExtrasCache(v.id, {
    updatedBy: v.updatedBy,
    updatedAt: v.updatedAt,
    plannedLocation: v.plannedLocation?.trim() || undefined,
    placementRemarks: v.placementRemarks?.trim() || undefined,
  });
  return {
    id: v.id,
    unit_code: v.unitCode,
    plate_number: v.plateNumber,
    old_plate_number: nullStr(v.oldPlateNumber),
    brand_model: v.brandModel,
    type: v.type,
    body_type: nullStr(v.bodyType),
    year: v.year,
    color: nullStr(v.color),
    chassis_number: nullStr(v.chassisNumber),
    engine_number: nullStr(v.engineNumber),
    owner_entity: nullStr(v.ownerEntity),
    asset_holder: nullStr(v.assetHolder),
    bpkb_number: nullStr(v.bpkbNumber),
    bpkb_location: nullStr(v.bpkbLocation),
    karoseri_notes: nullStr(v.karoseriNotes),
    stnk_due_date: v.stnkDueDate,
    plate_5year_due_date: v.plate5YearDueDate,
    last_odometer_km: num(v.lastOdometerKm, 0),
    availability_status: v.availabilityStatus,
    spare_key_status: v.spareKeyStatus,
    spare_key_state: v.spareKeyState,
    spare_key_location: v.spareKeyLocation || 'Brankas HRGA',
    spare_key_last_checked: dateOrNull(v.spareKeyLastChecked),
    spare_key_checked_by: nullStr(v.spareKeyCheckedBy),
    assigned_unit: v.assignedUnit || 'Belum Ditempatkan',
    planned_location: nullStr(v.plannedLocation),
    placement_remarks: nullStr(v.placementRemarks),
    placement_start_date: dateOrNull(v.placementStartDate),
    placement_status: v.placementStatus ?? 'Aktif',
    location_needs_verification: Boolean(v.locationNeedsVerification),
    raw_imported_location: nullStr(v.rawImportedLocation),
    notes: nullStr(v.notes),
    deactivated_at: isoOrNull(v.deactivatedAt),
    deactivated_by: nullStr(v.deactivatedBy),
    deactivation_reason: nullStr(v.deactivationReason),
    kir_required: Boolean(v.kirRequired),
    kir_number: nullStr(v.kirNumber),
    kir_last_test_date: dateOrNull(v.kirLastTestDate),
    kir_expiry_date: dateOrNull(v.kirExpiryDate),
    kir_cost: v.kirCost !== undefined ? Math.round(num(v.kirCost, 0)) : null,
    kir_photo_path: kirPhotoPath,
    kir_photo_name: nullStr(v.kirPhotoName),
    updated_by: nullStr(v.updatedBy),
    updated_at: v.updatedAt || new Date().toISOString(),
  };
}

function taxFromRow(
  r: DbRow,
  signedMap: Map<string, string>,
  cachedKir?: KirCachedFields,
  cachedMeta?: AuditMetaCached
): VehicleTaxRecord {
  const id = String(r.id);
  const hasKirCol = Object.prototype.hasOwnProperty.call(r, 'kir_required');
  const hasUpdatedByCol = Object.prototype.hasOwnProperty.call(r, 'updated_by');
  const dbKirPhotoPath = optStr(r.kir_photo_path);
  const effectiveKirPhotoPath = hasKirCol ? dbKirPhotoPath : cachedKir?.kirPhotoPath;
  if (effectiveKirPhotoPath) {
    mediaPathMemory.set(mediaKey('vehicle_tax_records', id, 'kirPhotoDataUrl'), effectiveKirPhotoPath);
  }
  const resolvedKirPhoto = effectiveKirPhotoPath
    ? signedMap.get(effectiveKirPhotoPath) ?? effectiveKirPhotoPath
    : hasKirCol
      ? undefined
      : cachedKir?.kirPhotoDataUrl;

  return {
    id,
    vehicleId: String(r.vehicle_id),
    unitCode: String(r.unit_code ?? ''),
    plateNumber: String(r.plate_number ?? ''),
    oldPlateNumber: optStr(r.old_plate_number),
    stnk5YearExpiry: String(r.stnk_5year_expiry ?? '').slice(0, 10),
    annualTaxDueDate: String(r.annual_tax_due_date ?? '').slice(0, 10),
    taxBudgetAmount: num(r.tax_budget_amount, 0),
    requestMonth: String(r.request_month ?? ''),
    budgetYear: num(r.budget_year, new Date().getFullYear()),
    kitchenLocation: String(r.kitchen_location ?? '-'),
    notes: optStr(r.notes),
    createdBy: optStr(r.created_by),
    updatedBy: hasUpdatedByCol ? optStr(r.updated_by) ?? cachedMeta?.updatedBy : cachedMeta?.updatedBy,
    updatedAt: optStr(r.updated_at) ?? cachedMeta?.updatedAt,
    kirRequired: hasKirCol ? Boolean(r.kir_required) : cachedKir?.kirRequired,
    kirNumber: hasKirCol ? optStr(r.kir_number) : cachedKir?.kirNumber,
    kirLastTestDate: hasKirCol
      ? optStr(r.kir_last_test_date)?.slice(0, 10)
      : cachedKir?.kirLastTestDate,
    kirExpiryDate: hasKirCol
      ? optStr(r.kir_expiry_date)?.slice(0, 10)
      : cachedKir?.kirExpiryDate,
    kirCost: hasKirCol ? optNum(r.kir_cost) : cachedKir?.kirCost,
    kirPhotoDataUrl: resolvedKirPhoto,
    kirPhotoName: hasKirCol ? optStr(r.kir_photo_name) : cachedKir?.kirPhotoName,
  };
}

async function taxToRow(t: VehicleTaxRecord): Promise<DbRow> {
  const kirPhotoPath = await resolveOrUploadPhoto({
    table: 'vehicle_tax_records',
    folder: 'fleet-logs',
    recordId: t.id,
    field: 'kirPhotoDataUrl',
    value: t.kirPhotoDataUrl,
    fileName: t.kirPhotoName ?? `kir-${t.unitCode || t.id}.jpg`,
  });
  saveKirTaxEntry(t.id, {
    kirRequired: t.kirRequired,
    kirNumber: t.kirNumber,
    kirLastTestDate: t.kirLastTestDate,
    kirExpiryDate: t.kirExpiryDate,
    kirCost: t.kirCost,
    kirPhotoPath: kirPhotoPath ?? undefined,
    kirPhotoDataUrl: !kirPhotoPath ? t.kirPhotoDataUrl : undefined,
    kirPhotoName: t.kirPhotoName,
  });
  saveAuditMetaCache('taxes', t.id, { updatedBy: t.updatedBy, updatedAt: t.updatedAt });
  return {
    id: t.id,
    vehicle_id: t.vehicleId,
    unit_code: t.unitCode,
    plate_number: t.plateNumber,
    old_plate_number: nullStr(t.oldPlateNumber),
    stnk_5year_expiry: t.stnk5YearExpiry,
    annual_tax_due_date: t.annualTaxDueDate,
    tax_budget_amount: Math.round(num(t.taxBudgetAmount, 0)),
    request_month: t.requestMonth,
    budget_year: num(t.budgetYear, new Date().getFullYear()),
    kitchen_location: t.kitchenLocation || '-',
    notes: nullStr(t.notes),
    created_by: nullStr(t.createdBy),
    kir_required: Boolean(t.kirRequired),
    kir_number: nullStr(t.kirNumber),
    kir_last_test_date: dateOrNull(t.kirLastTestDate),
    kir_expiry_date: dateOrNull(t.kirExpiryDate),
    kir_cost: t.kirCost !== undefined ? Math.round(num(t.kirCost, 0)) : null,
    kir_photo_path: kirPhotoPath,
    kir_photo_name: nullStr(t.kirPhotoName),
    updated_by: nullStr(t.updatedBy),
    updated_at: t.updatedAt || new Date().toISOString(),
  };
}

function fieldAuditFromRow(
  r: DbRow,
  signedMap: Map<string, string>,
  cachedEntry?: CachedFieldAudit
): FieldAuditRecord {
  const id = String(r.id);
  const photoPath = optStr(r.photo_path);
  if (photoPath) mediaPathMemory.set(mediaKey('field_audits', id, 'photoDataUrl'), photoPath);

  // Hydrate up to 3 photos from DB jsonb column `photos`, else local cache fallback, else legacy photo_path
  let hydratedPhotos: FieldAuditPhoto[] = [];
  const rawPhotos = Array.isArray(r.photos) ? (r.photos as Array<Record<string, unknown>>) : null;
  if (rawPhotos && rawPhotos.length > 0) {
    hydratedPhotos = rawPhotos
      .slice(0, MAX_FIELD_AUDIT_PHOTOS)
      .map((item, idx) => {
        const pId = String(item.id ?? `${id}-p${idx + 1}`);
        const pPath = optStr(item.path ?? item.storagePath);
        if (pPath) mediaPathMemory.set(mediaKey('field_audits', id, `photo_${idx}`), pPath);
        const resolvedUrl =
          (pPath ? signedMap.get(pPath) : undefined) ?? optStr(item.url) ?? '';
        return {
          id: pId,
          url: resolvedUrl,
          name: optStr(item.name),
          caption: optStr(item.caption) ?? `Foto ${idx + 1}`,
          storagePath: pPath,
        };
      })
      .filter((p) => Boolean(p.url));
  } else if (cachedEntry?.cachedPhotos && cachedEntry.cachedPhotos.length > 0) {
    hydratedPhotos = cachedEntry.cachedPhotos
      .slice(0, MAX_FIELD_AUDIT_PHOTOS)
      .map((item, idx) => {
        if (item.storagePath) {
          mediaPathMemory.set(mediaKey('field_audits', id, `photo_${idx}`), item.storagePath);
        }
        const resolvedUrl =
          (item.storagePath ? signedMap.get(item.storagePath) : undefined) ?? item.url ?? '';
        return {
          id: item.id || `${id}-p${idx + 1}`,
          url: resolvedUrl,
          name: item.name,
          caption: item.caption ?? `Foto ${idx + 1}`,
          storagePath: item.storagePath,
        };
      })
      .filter((p) => Boolean(p.url));
  } else if (photoPath) {
    const legacyUrl = signedMap.get(photoPath);
    if (legacyUrl) {
      hydratedPhotos = [
        {
          id: `${id}-p1`,
          url: legacyUrl,
          name: optStr(r.photo_name),
          caption: 'Foto 1',
          storagePath: photoPath,
        },
      ];
    }
  }

  const rawChecklist = (r.checklist ?? {}) as Partial<FieldAuditChecklist>;
  const safeCond = (v: unknown): PhysicalConditionStatus =>
    v === 'Perlu Perhatian' || v === 'Rusak' ? v : 'Baik';
  return {
    id,
    auditCode: String(r.audit_code ?? id),
    date: String(r.date ?? '').slice(0, 10),
    vehicleId: String(r.vehicle_id),
    unitCode: String(r.unit_code ?? ''),
    plateNumber: String(r.plate_number ?? ''),
    inspectorName: String(r.inspector_name ?? '-'),
    odometerKm: num(r.odometer_km, 0),
    checklist: {
      body: safeCond(rawChecklist.body),
      tires: safeCond(rawChecklist.tires),
      brakes: safeCond(rawChecklist.brakes),
      lights: safeCond(rawChecklist.lights),
      interior: safeCond(rawChecklist.interior),
      engine: safeCond(rawChecklist.engine),
    },
    overallCondition: safeCond(r.overall_condition),
    spareKeyState: (String(r.spare_key_state ?? 'Ada') as SpareKeyState),
    spareKeyLocation: String(r.spare_key_location ?? 'Brankas HRGA'),
    findings: String(r.findings ?? ''),
    photos: hydratedPhotos.length > 0 ? hydratedPhotos : undefined,
    photoDataUrl: hydratedPhotos[0]?.url ?? (photoPath ? signedMap.get(photoPath) : undefined),
    photoName: hydratedPhotos[0]?.name ?? optStr(r.photo_name),
    createdBy: String(r.created_by ?? '-'),
    createdAt: String(r.created_at ?? new Date().toISOString()),
  };
}

async function fieldAuditToRow(
  a: FieldAuditRecord
): Promise<{ row: DbRow; photoPath: string | null; cachedPhotos: CachedFieldAuditPhoto[] }> {
  const photos = getFieldAuditPhotos(a).slice(0, MAX_FIELD_AUDIT_PHOTOS);
  const uploadedPhotos: Array<{ id: string; path: string; name?: string; caption?: string }> = [];
  const cachedPhotos: CachedFieldAuditPhoto[] = [];

  for (let idx = 0; idx < photos.length; idx++) {
    const p = photos[idx];
    const sourceVal = p.storagePath && !p.url.startsWith('data:') ? p.storagePath : p.url;
    const path = await resolveOrUploadPhoto({
      table: 'field_audits',
      folder: 'fleet-logs',
      recordId: a.id,
      field: `photo_${idx}`,
      value: sourceVal,
      fileName: p.name ?? `audit-${a.auditCode || a.id}-${idx + 1}.jpg`,
    });
    if (path) {
      uploadedPhotos.push({
        id: p.id,
        path,
        name: p.name,
        caption: p.caption?.trim() || `Foto ${idx + 1}`,
      });
      cachedPhotos.push({
        id: p.id,
        storagePath: path,
        name: p.name,
        caption: p.caption?.trim() || `Foto ${idx + 1}`,
      });
    } else if (p.url) {
      cachedPhotos.push({
        id: p.id,
        url: p.url,
        name: p.name,
        caption: p.caption?.trim() || `Foto ${idx + 1}`,
      });
    }
  }

  const firstPath = uploadedPhotos[0]?.path ?? null;
  if (firstPath) {
    mediaPathMemory.set(mediaKey('field_audits', a.id, 'photoDataUrl'), firstPath);
  }
  const firstName = uploadedPhotos[0]?.name ?? a.photoName;

  return {
    photoPath: firstPath,
    cachedPhotos,
    row: {
      id: a.id,
      audit_code: a.auditCode,
      date: a.date,
      vehicle_id: a.vehicleId,
      unit_code: a.unitCode,
      plate_number: a.plateNumber,
      inspector_name: a.inspectorName,
      odometer_km: num(a.odometerKm, 0),
      checklist: a.checklist,
      overall_condition: a.overallCondition,
      spare_key_state: a.spareKeyState,
      spare_key_location: a.spareKeyLocation || 'Brankas HRGA',
      findings: a.findings || '',
      photo_path: firstPath,
      photo_name: nullStr(firstName),
      photos: uploadedPhotos,
      created_by: a.createdBy,
      created_at: a.createdAt || new Date().toISOString(),
    },
  };
}

function fleetLogFromRow(
  r: DbRow,
  signedMap: Map<string, string>,
  cachedItems?: FleetLogItemsCached
): FleetLog {
  const id = String(r.id);
  const photoPath = optStr(r.photo_path);
  if (photoPath) mediaPathMemory.set(mediaKey('fleet_logs', id, 'photoDataUrl'), photoPath);
  const hasServiceItemsCol = Object.prototype.hasOwnProperty.call(r, 'service_items');
  const hasAddCostCol = Object.prototype.hasOwnProperty.call(r, 'additional_cost');
  const hasManualCol = Object.prototype.hasOwnProperty.call(r, 'use_manual_total');
  const dbItems = hasServiceItemsCol ? normalizeServiceItems(r.service_items) : [];
  const effectiveItems = hasServiceItemsCol
    ? dbItems.length > 0
      ? dbItems
      : cachedItems?.serviceItems
    : cachedItems?.serviceItems;
  const effectiveAddCost = hasAddCostCol
    ? optNum(r.additional_cost)
    : cachedItems?.additionalCost;
  const effectiveManual = hasManualCol
    ? Boolean(r.use_manual_total)
    : cachedItems?.useManualTotal;

  return {
    id,
    vehicleId: String(r.vehicle_id),
    unitCode: optStr(r.unit_code),
    plateNumber: optStr(r.plate_number),
    date: String(r.date ?? '').slice(0, 10),
    recordType: r.record_type as FleetLog['recordType'],
    workshop: String(r.workshop ?? ''),
    odometerKm: num(r.odometer_km, 0),
    workDescription: optStr(r.work_description),
    qty: optNum(r.qty),
    partBrandType: optStr(r.part_brand_type),
    serviceItems: effectiveItems && effectiveItems.length > 0 ? effectiveItems : undefined,
    additionalCost: effectiveAddCost && effectiveAddCost !== 0 ? Math.round(effectiveAddCost) : undefined,
    useManualTotal: effectiveManual || undefined,
    documentStatus: optStr(r.document_status) as ServiceDocumentStatus | undefined,
    cost: num(r.cost, 0),
    status: String(r.status ?? 'Baru') as TicketStatus,
    notes: String(r.notes ?? ''),
    photoDataUrl: photoPath ? signedMap.get(photoPath) ?? photoPath : undefined,
    photoName: optStr(r.photo_name),
    checklist: (r.checklist as FleetLog['checklist']) ?? undefined,
    createdBy: String(r.created_by ?? ''),
    createdAt: String(r.created_at ?? new Date().toISOString()),
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
    updatedBy: optStr(r.updated_by),
    approvedBy: optStr(r.approved_by),
    approvedAt: optStr(r.approved_at),
  };
}

async function fleetLogToRow(l: FleetLog, actorName?: string): Promise<DbRow> {
  const photoPath = await resolveOrUploadPhoto({
    table: 'fleet_logs',
    folder: 'fleet-logs',
    recordId: l.id,
    field: 'photoDataUrl',
    value: l.photoDataUrl,
    fileName: l.photoName,
  });
  return {
    id: l.id,
    vehicle_id: l.vehicleId,
    unit_code: nullStr(l.unitCode),
    plate_number: nullStr(l.plateNumber),
    date: l.date,
    record_type: l.recordType,
    workshop: l.workshop,
    odometer_km: num(l.odometerKm, 0),
    work_description: nullStr(l.workDescription),
    qty: l.qty ?? 1,
    part_brand_type: nullStr(l.partBrandType),
    service_items: l.serviceItems && l.serviceItems.length > 0 ? l.serviceItems : [],
    additional_cost: l.additionalCost ? Math.round(l.additionalCost) : 0,
    use_manual_total: Boolean(l.useManualTotal),
    document_status: l.documentStatus ?? 'PP Rencana',
    cost: Math.round(num(l.cost, 0)),
    status: l.status,
    notes: l.notes ?? '',
    photo_path: photoPath,
    photo_name: nullStr(l.photoName),
    checklist: l.checklist ?? null,
    created_by: l.createdBy,
    created_at: l.createdAt,
    updated_at: l.updatedAt || new Date().toISOString(),
    updated_by: nullStr(l.updatedBy ?? actorName ?? l.createdBy),
    approved_by: nullStr(l.approvedBy),
    approved_at: isoOrNull(l.approvedAt),
  };
}

function loanFromRow(r: DbRow, signedMap: Map<string, string>): VehicleLoan {
  const id = String(r.id);
  const outPath = optStr(r.out_photo_path);
  const retPath = optStr(r.return_photo_path);
  if (outPath) mediaPathMemory.set(mediaKey('vehicle_loans', id, 'outPhotoDataUrl'), outPath);
  if (retPath) mediaPathMemory.set(mediaKey('vehicle_loans', id, 'returnPhotoDataUrl'), retPath);
  return {
    id,
    loanCode: String(r.loan_code ?? ''),
    vehicleId: String(r.vehicle_id),
    borrowerName: String(r.borrower_name ?? ''),
    department: String(r.department ?? ''),
    purpose: String(r.purpose ?? ''),
    outDateTime: String(r.out_date_time ?? ''),
    startKm: num(r.start_km, 0),
    outConditionNotes: optStr(r.out_condition_notes),
    outPhotoDataUrl: outPath ? signedMap.get(outPath) ?? outPath : undefined,
    outPhotoName: optStr(r.out_photo_name),
    returnDateTime: optStr(r.return_date_time),
    endKm: optNum(r.end_km),
    distanceKm: optNum(r.distance_km),
    returnCondition: optStr(r.return_condition) as VehicleLoan['returnCondition'],
    returnNotes: optStr(r.return_notes),
    returnPhotoDataUrl: retPath ? signedMap.get(retPath) ?? retPath : undefined,
    returnPhotoName: optStr(r.return_photo_name),
    status: String(r.status ?? 'Aktif') as VehicleLoan['status'],
    createdBy: String(r.created_by ?? ''),
    returnedBy: optStr(r.returned_by),
    createdAt: String(r.created_at ?? new Date().toISOString()),
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
  };
}

async function loanToRow(l: VehicleLoan, actorName?: string): Promise<DbRow> {
  const outPath = await resolveOrUploadPhoto({
    table: 'vehicle_loans',
    folder: 'loans',
    recordId: l.id,
    field: 'outPhotoDataUrl',
    value: l.outPhotoDataUrl,
    fileName: l.outPhotoName,
  });
  const retPath = await resolveOrUploadPhoto({
    table: 'vehicle_loans',
    folder: 'loans',
    recordId: l.id,
    field: 'returnPhotoDataUrl',
    value: l.returnPhotoDataUrl,
    fileName: l.returnPhotoName,
  });
  return {
    id: l.id,
    loan_code: l.loanCode,
    vehicle_id: l.vehicleId,
    borrower_name: l.borrowerName,
    department: l.department,
    purpose: l.purpose,
    out_date_time: l.outDateTime,
    start_km: num(l.startKm, 0),
    out_condition_notes: nullStr(l.outConditionNotes),
    out_photo_path: outPath,
    out_photo_name: nullStr(l.outPhotoName),
    return_date_time: nullStr(l.returnDateTime),
    end_km: l.endKm ?? null,
    distance_km: l.distanceKm ?? null,
    return_condition: nullStr(l.returnCondition),
    return_notes: nullStr(l.returnNotes),
    return_photo_path: retPath,
    return_photo_name: nullStr(l.returnPhotoName),
    status: l.status,
    created_by: l.createdBy,
    returned_by: nullStr(l.returnedBy),
    updated_by: nullStr(actorName ?? l.returnedBy ?? l.createdBy),
    created_at: l.createdAt,
    updated_at: l.updatedAt || new Date().toISOString(),
  };
}

function spareKeyFromRow(r: DbRow): SpareKeyAuditLog {
  return {
    id: String(r.id),
    date: String(r.date ?? '').slice(0, 10),
    vehicleId: String(r.vehicle_id),
    status: String(r.status ?? 'Ada') as SpareKeyState,
    storageLocation: String(r.storage_location ?? ''),
    checkedBy: String(r.checked_by ?? ''),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at ?? new Date().toISOString()),
  };
}

function spareKeyToRow(k: SpareKeyAuditLog, actorName?: string): DbRow {
  return {
    id: k.id,
    date: k.date,
    vehicle_id: k.vehicleId,
    status: k.status,
    storage_location: k.storageLocation,
    checked_by: k.checkedBy,
    notes: k.notes ?? '',
    updated_by: nullStr(actorName ?? k.checkedBy),
    created_at: k.createdAt,
    updated_at: new Date().toISOString(),
  };
}

function placementLocFromRow(r: DbRow): PlacementLocation {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    group: String(r.group ?? 'Dapur / Cabang') as PlacementLocation['group'],
    aliases: Array.isArray(r.aliases) ? (r.aliases as string[]) : [],
    address: optStr(r.address),
    isActive: r.is_active !== false,
  };
}

function placementLocToRow(p: PlacementLocation): DbRow {
  return {
    id: p.id,
    name: p.name,
    group: p.group,
    aliases: p.aliases ?? [],
    address: nullStr(p.address),
    is_active: p.isActive,
  };
}

function mutationFromRow(r: DbRow): VehiclePlacementMutation {
  return {
    id: String(r.id),
    mutationCode: String(r.mutation_code ?? ''),
    vehicleId: String(r.vehicle_id),
    unitCode: String(r.unit_code ?? ''),
    plateNumber: String(r.plate_number ?? ''),
    fromLocation: String(r.from_location ?? ''),
    toLocation: String(r.to_location ?? ''),
    effectiveDate: String(r.effective_date ?? '').slice(0, 10),
    reason: String(r.reason ?? ''),
    targetStatus: String(r.target_status ?? 'Aktif') as PlacementStatus,
    picName: String(r.pic_name ?? ''),
    notes: optStr(r.notes),
    status: String(r.status ?? 'Menunggu Verifikasi') as PlacementMutationStatus,
    requestedBy: String(r.requested_by ?? ''),
    createdAt: String(r.created_at ?? new Date().toISOString()),
    approvedBy: optStr(r.approved_by),
    approvedAt: optStr(r.approved_at),
    rejectionReason: optStr(r.rejection_reason),
  };
}

function mutationToRow(m: VehiclePlacementMutation): DbRow {
  return {
    id: m.id,
    mutation_code: m.mutationCode,
    vehicle_id: m.vehicleId,
    unit_code: m.unitCode,
    plate_number: m.plateNumber,
    from_location: m.fromLocation,
    to_location: m.toLocation,
    effective_date: m.effectiveDate,
    reason: m.reason,
    target_status: m.targetStatus,
    pic_name: m.picName,
    notes: nullStr(m.notes),
    status: m.status,
    requested_by: m.requestedBy,
    created_at: m.createdAt,
    approved_by: nullStr(m.approvedBy),
    approved_at: isoOrNull(m.approvedAt),
    rejection_reason: nullStr(m.rejectionReason),
  };
}

function locationFromRow(r: DbRow, cached?: BuildingLocationCachedExtras): BuildingLocation {
  const hasCat = Object.prototype.hasOwnProperty.call(r, 'category_id');
  const hasCond = Object.prototype.hasOwnProperty.call(r, 'condition_status');
  const hasNotes = Object.prototype.hasOwnProperty.call(r, 'notes');
  const hasUpdatedBy = Object.prototype.hasOwnProperty.call(r, 'updated_by');
  const hasUpdatedAt = Object.prototype.hasOwnProperty.call(r, 'updated_at');
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    address: String(r.address ?? ''),
    areas: Array.isArray(r.areas) ? (r.areas as string[]) : [],
    categoryId: hasCat ? optStr(r.category_id) : cached?.categoryId,
    conditionStatus: (hasCond
      ? (optStr(r.condition_status) as BuildingLocation['conditionStatus']) ?? cached?.conditionStatus
      : cached?.conditionStatus) ?? 'Baik',
    notes: hasNotes ? optStr(r.notes) : cached?.notes,
    updatedBy: hasUpdatedBy ? optStr(r.updated_by) ?? cached?.updatedBy : cached?.updatedBy,
    updatedAt: hasUpdatedAt ? optStr(r.updated_at) ?? cached?.updatedAt : cached?.updatedAt,
  };
}

function locationToRow(l: BuildingLocation): DbRow {
  saveBuildingLocationExtras(l.id, {
    categoryId: l.categoryId,
    conditionStatus: l.conditionStatus,
    notes: l.notes,
    updatedBy: l.updatedBy,
    updatedAt: l.updatedAt,
  });
  return {
    id: l.id,
    name: l.name,
    address: l.address ?? '',
    areas: l.areas ?? [],
    category_id: nullStr(l.categoryId),
    condition_status: nullStr(l.conditionStatus) ?? 'Baik',
    notes: nullStr(l.notes),
    updated_by: nullStr(l.updatedBy),
    updated_at: l.updatedAt || new Date().toISOString(),
  };
}

function categoryFromRow(r: DbRow, cachedMeta?: AuditMetaCached): AssetCategory {
  const hasUpdatedBy = Object.prototype.hasOwnProperty.call(r, 'updated_by');
  const hasUpdatedAt = Object.prototype.hasOwnProperty.call(r, 'updated_at');
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    description: String(r.description ?? ''),
    updatedBy: hasUpdatedBy ? optStr(r.updated_by) ?? cachedMeta?.updatedBy : cachedMeta?.updatedBy,
    updatedAt: hasUpdatedAt ? optStr(r.updated_at) ?? cachedMeta?.updatedAt : cachedMeta?.updatedAt,
  };
}

function categoryToRow(c: AssetCategory): DbRow {
  saveAuditMetaCache('categories', c.id, { updatedBy: c.updatedBy, updatedAt: c.updatedAt });
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? '',
    updated_by: nullStr(c.updatedBy),
    updated_at: c.updatedAt || new Date().toISOString(),
  };
}

function ticketFromRow(r: DbRow, signedMap: Map<string, string>): BuildingTicket {
  const id = String(r.id);
  const beforePath = optStr(r.before_photo_path);
  const afterPath = optStr(r.after_photo_path);
  if (beforePath) mediaPathMemory.set(mediaKey('building_tickets', id, 'beforePhotoDataUrl'), beforePath);
  if (afterPath) mediaPathMemory.set(mediaKey('building_tickets', id, 'afterPhotoDataUrl'), afterPath);
  return {
    id,
    ticketCode: String(r.ticket_code ?? ''),
    date: String(r.date ?? '').slice(0, 10),
    locationId: String(r.location_id),
    area: String(r.area ?? ''),
    categoryId: String(r.category_id),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    priority: String(r.priority ?? 'Sedang') as BuildingTicket['priority'],
    status: String(r.status ?? 'Baru') as TicketStatus,
    vendorName: optStr(r.vendor_name),
    cost: num(r.cost, 0),
    beforePhotoDataUrl: beforePath ? signedMap.get(beforePath) ?? beforePath : undefined,
    beforePhotoName: optStr(r.before_photo_name),
    afterPhotoDataUrl: afterPath ? signedMap.get(afterPath) ?? afterPath : undefined,
    afterPhotoName: optStr(r.after_photo_name),
    reportedBy: String(r.reported_by ?? ''),
    createdAt: String(r.created_at ?? new Date().toISOString()),
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
    updatedBy: optStr(r.updated_by),
    approvedBy: optStr(r.approved_by),
    approvedAt: optStr(r.approved_at),
    resolutionNotes: optStr(r.resolution_notes),
  };
}

async function ticketToRow(t: BuildingTicket, actorName?: string): Promise<DbRow> {
  const beforePath = await resolveOrUploadPhoto({
    table: 'building_tickets',
    folder: 'building-tickets',
    recordId: t.id,
    field: 'beforePhotoDataUrl',
    value: t.beforePhotoDataUrl,
    fileName: t.beforePhotoName,
  });
  const afterPath = await resolveOrUploadPhoto({
    table: 'building_tickets',
    folder: 'building-tickets',
    recordId: t.id,
    field: 'afterPhotoDataUrl',
    value: t.afterPhotoDataUrl,
    fileName: t.afterPhotoName,
  });
  return {
    id: t.id,
    ticket_code: t.ticketCode,
    date: t.date,
    location_id: t.locationId,
    area: t.area,
    category_id: t.categoryId,
    title: t.title,
    description: t.description ?? '',
    priority: t.priority,
    status: t.status,
    vendor_name: nullStr(t.vendorName),
    cost: Math.round(num(t.cost, 0)),
    before_photo_path: beforePath,
    before_photo_name: nullStr(t.beforePhotoName),
    after_photo_path: afterPath,
    after_photo_name: nullStr(t.afterPhotoName),
    reported_by: t.reportedBy,
    created_at: t.createdAt,
    updated_at: t.updatedAt || new Date().toISOString(),
    updated_by: nullStr(t.updatedBy ?? actorName ?? t.reportedBy),
    approved_by: nullStr(t.approvedBy),
    approved_at: isoOrNull(t.approvedAt),
    resolution_notes: nullStr(t.resolutionNotes),
  };
}

function importAuditFromRow(r: DbRow): ImportAuditLog {
  return {
    id: String(r.id),
    timestamp: String(r.timestamp ?? new Date().toISOString()),
    datasetType: String(r.dataset_type ?? ''),
    datasetLabel: String(r.dataset_label ?? ''),
    fileName: String(r.file_name ?? ''),
    inserted: num(r.inserted, 0),
    updated: num(r.updated, 0),
    skipped: num(r.skipped, 0),
    errors: num(r.errors, 0),
    unmappedColumns: Array.isArray(r.unmapped_columns) ? (r.unmapped_columns as string[]) : [],
    importedBy: String(r.imported_by ?? ''),
  };
}

function importAuditToRow(i: ImportAuditLog): DbRow {
  return {
    id: i.id,
    timestamp: i.timestamp,
    dataset_type: i.datasetType,
    dataset_label: i.datasetLabel,
    file_name: i.fileName,
    inserted: num(i.inserted, 0),
    updated: num(i.updated, 0),
    skipped: num(i.skipped, 0),
    errors: num(i.errors, 0),
    unmapped_columns: i.unmappedColumns ?? [],
    imported_by: i.importedBy,
  };
}

function vehicleAuditFromRow(r: DbRow): VehicleAuditLog {
  return {
    id: String(r.id),
    vehicleId: String(r.vehicle_id ?? ''),
    plateNumber: String(r.plate_number ?? ''),
    brandModel: String(r.brand_model ?? ''),
    action: String(r.action ?? 'Nonaktifkan') as VehicleAuditLog['action'],
    reason: String(r.reason ?? ''),
    performedBy: String(r.performed_by ?? ''),
    timestamp: String(r.timestamp ?? new Date().toISOString()),
  };
}

function vehicleAuditToRow(a: VehicleAuditLog): DbRow {
  return {
    id: a.id,
    vehicle_id: a.vehicleId,
    plate_number: a.plateNumber,
    brand_model: a.brandModel,
    action: a.action,
    reason: a.reason,
    performed_by: a.performedBy,
    timestamp: a.timestamp,
  };
}

function systemAuditFromRow(r: DbRow): SystemAuditLog {
  return {
    id: String(r.id),
    action: String(r.action) as SystemAuditLog['action'],
    details: String(r.details ?? ''),
    status: String(r.status ?? 'success') as SystemAuditLog['status'],
    performedBy: String(r.performed_by ?? ''),
    performedRole: 'DEVELOPER',
    timestamp: String(r.timestamp ?? new Date().toISOString()),
  };
}

function systemAuditToRow(s: SystemAuditLog): DbRow {
  return {
    id: s.id,
    action: s.action,
    details: s.details,
    status: s.status,
    performed_by: s.performedBy,
    performed_role: 'DEVELOPER',
    timestamp: s.timestamp,
  };
}

function diffById<T extends { id: string }>(
  prevItems: T[],
  nextItems: T[]
): { changed: T[]; deletedIds: string[] } {
  const prevMap = new Map(prevItems.map((item) => [item.id, JSON.stringify(item)]));
  const nextIds = new Set(nextItems.map((item) => item.id));
  const changed: T[] = [];
  for (const item of nextItems) {
    if (prevMap.get(item.id) !== JSON.stringify(item)) {
      changed.push(item);
    }
  }
  const deletedIds = prevItems.filter((item) => !nextIds.has(item.id)).map((item) => item.id);
  return { changed, deletedIds };
}

async function upsertRows(table: string, rows: DbRow[]): Promise<void> {
  if (rows.length === 0) return;
  const client = requireSupabase();
  const { error } = await client.from(table).upsert(rows, { onConflict: 'id' });
  if (error) {
    if (table in OPTIONAL_ROW_KEYS_BY_TABLE && isMissingOptionalColumnError(error)) {
      const stripped = stripOptionalKeys(table, rows);
      const { error: fallbackErr } = await client.from(table).upsert(stripped, { onConflict: 'id' });
      if (fallbackErr) {
        throw new Error(formatSupabaseError(fallbackErr, `Gagal menyimpan ke tabel ${table}.`).message);
      }
      return;
    }
    if (table === 'field_audits' && isMissingTableError(error)) {
      return;
    }
    throw new Error(formatSupabaseError(error, `Gagal menyimpan ke tabel ${table}.`).message);
  }
}

async function deleteRows(table: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const client = requireSupabase();
  const { error } = await client.from(table).delete().in('id', ids);
  if (error) {
    if (table === 'field_audits' && isMissingTableError(error)) {
      return;
    }
    throw new Error(formatSupabaseError(error, `Gagal menghapus dari tabel ${table}.`).message);
  }
}

async function safeSelect(table: string, orderBy?: string, ascending = true): Promise<DbRow[]> {
  const client = requireSupabase();
  let query = client.from(table).select('*');
  if (orderBy) {
    query = query.order(orderBy, { ascending });
  }
  const { data, error } = await query;
  if (error) {
    // Non-admin/non-dev users will cleanly receive [] on restricted audit tables (RLS)
    if (
      error.code === '42501' &&
      (table === 'import_audit_logs' ||
        table === 'vehicle_audit_logs' ||
        table === 'system_audit_logs')
    ) {
      return [];
    }
    throw new Error(formatSupabaseError(error, `Gagal memuat tabel ${table}.`).message);
  }
  return (data as DbRow[]) ?? [];
}

async function safeSelectOptional(
  table: string,
  orderBy?: string,
  ascending = false
): Promise<DbRow[] | null> {
  const client = requireSupabase();
  let query = client.from(table).select('*');
  if (orderBy) {
    query = query.order(orderBy, { ascending });
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error) || error.code === '42501') {
      return null;
    }
    throw new Error(formatSupabaseError(error, `Gagal memuat tabel ${table}.`).message);
  }
  return (data as DbRow[]) ?? [];
}

/**
 * Supabase Cloud Adapter (single-tenant PostgreSQL + private Storage + Realtime).
 */
export const supabaseAdapter = {
  async loadAll(forceRefreshMedia = false): Promise<HrgaDatabase> {
    if (forceRefreshMedia) clearSignedUrlCache();

    const [
      settingsRows,
      vehicleRows,
      taxRows,
      fleetLogRows,
      loanRows,
      spareKeyRows,
      fieldAuditRows,
      placementLocRows,
      mutationRows,
      buildingLocRows,
      categoryRows,
      ticketRows,
      importAuditRows,
      vehicleAuditRows,
      systemAuditRows,
    ] = await Promise.all([
      safeSelect('app_settings'),
      safeSelect('vehicles', 'unit_code', true),
      safeSelect('vehicle_tax_records', 'annual_tax_due_date', true),
      safeSelect('fleet_logs', 'date', false),
      safeSelect('vehicle_loans', 'created_at', false),
      safeSelect('spare_key_logs', 'date', false),
      safeSelectOptional('field_audits', 'date', false),
      safeSelect('placement_locations', 'name', true),
      safeSelect('placement_mutations', 'created_at', false),
      safeSelect('building_locations', 'name', true),
      safeSelect('asset_categories', 'name', true),
      safeSelect('building_tickets', 'date', false),
      safeSelect('import_audit_logs', 'timestamp', false),
      safeSelect('vehicle_audit_logs', 'timestamp', false),
      safeSelect('system_audit_logs', 'timestamp', false),
    ]);

    const kirCache = loadKirCache();
    const masterExtras = loadMasterExtrasCache();
    const fleetLogItemsCache = loadFleetLogItemsCache();
    const cachedFieldAuditsAll = loadFieldAuditsCache();
    const cachedFieldAuditMap = new Map(cachedFieldAuditsAll.map((a) => [a.id, a]));
    const cachedFieldAudits = fieldAuditRows === null ? cachedFieldAuditsAll : [];

    // Batch generate / refresh signed URLs for all private hrga-media paths in one round trip
    const sRow = settingsRows[0];
    const allMediaPaths: Array<string | undefined> = [];
    if (sRow) allMediaPaths.push(optStr(sRow.logo_path));
    for (const r of vehicleRows) {
      allMediaPaths.push(optStr(r.kir_photo_path) ?? kirCache.vehicles[String(r.id)]?.kirPhotoPath);
    }
    for (const r of taxRows) {
      allMediaPaths.push(optStr(r.kir_photo_path) ?? kirCache.taxes[String(r.id)]?.kirPhotoPath);
    }
    for (const r of fleetLogRows) allMediaPaths.push(optStr(r.photo_path));
    for (const r of loanRows) {
      allMediaPaths.push(optStr(r.out_photo_path));
      allMediaPaths.push(optStr(r.return_photo_path));
    }
    for (const r of ticketRows) {
      allMediaPaths.push(optStr(r.before_photo_path));
      allMediaPaths.push(optStr(r.after_photo_path));
    }
    if (fieldAuditRows) {
      for (const r of fieldAuditRows) {
        allMediaPaths.push(optStr(r.photo_path));
        if (Array.isArray(r.photos)) {
          for (const p of r.photos as Array<Record<string, unknown>>) {
            allMediaPaths.push(optStr(p?.path ?? p?.storagePath));
          }
        }
        const cached = cachedFieldAuditMap.get(String(r.id));
        if (cached?.cachedPhotos) {
          for (const p of cached.cachedPhotos) allMediaPaths.push(p.storagePath);
        }
      }
    } else {
      for (const a of cachedFieldAudits) {
        allMediaPaths.push(a.photoPath);
        if (a.cachedPhotos) {
          for (const p of a.cachedPhotos) allMediaPaths.push(p.storagePath);
        }
      }
    }
    const signedMap = await getSignedMediaUrls(allMediaPaths, forceRefreshMedia);

    const base = createEmptyDatabase();
    const cachedBranding = loadCachedBranding();
    const hasAppNameCol = Boolean(sRow && Object.prototype.hasOwnProperty.call(sRow, 'app_name'));
    const hasLogoUrlCol = Boolean(sRow && Object.prototype.hasOwnProperty.call(sRow, 'logo_url'));
    const hasLogoPathCol = Boolean(sRow && Object.prototype.hasOwnProperty.call(sRow, 'logo_path'));

    const resolvedAppName = hasAppNameCol
      ? optStr(sRow?.app_name)?.trim() || DEFAULT_APP_NAME
      : cachedBranding.appName || DEFAULT_APP_NAME;
    const resolvedOrgName = sRow
      ? optStr(sRow.organization_name)?.trim() || DEFAULT_ORG_NAME
      : cachedBranding.organizationName || DEFAULT_ORG_NAME;
    const resolvedLogoPath = hasLogoPathCol
      ? optStr(sRow?.logo_path)
      : cachedBranding.logoPath;
    const signedLogo = resolvedLogoPath ? signedMap.get(resolvedLogoPath) : undefined;
    const resolvedLogoUrl = hasLogoUrlCol || hasLogoPathCol
      ? getSafeLogoSrc(signedLogo ?? optStr(sRow?.logo_url))
      : cachedBranding.logoUrl;

    saveCachedBranding({
      appName: resolvedAppName,
      organizationName: resolvedOrgName,
      logoUrl: resolvedLogoUrl,
      logoPath: resolvedLogoPath,
    });

    const settings: AppSettings = {
      ...base.settings,
      appName: resolvedAppName,
      organizationName: resolvedOrgName,
      logoUrl: resolvedLogoUrl,
      logoPath: resolvedLogoPath,
      reminderDaysStnk: sRow ? num(sRow.reminder_days_stnk, 30) : 30,
      reminderDaysSpareKey: sRow ? num(sRow.reminder_days_spare_key, 30) : 30,
      activeAdapter: 'local',
    };

    const hydratedFieldAudits: FieldAuditRecord[] = fieldAuditRows
      ? fieldAuditRows.map((r) => fieldAuditFromRow(r, signedMap, cachedFieldAuditMap.get(String(r.id))))
      : cachedFieldAudits.map((a) => {
          if (a.photoPath) {
            mediaPathMemory.set(mediaKey('field_audits', a.id, 'photoDataUrl'), a.photoPath);
          }
          const hydratedPhotos: FieldAuditPhoto[] =
            a.cachedPhotos && a.cachedPhotos.length > 0
              ? a.cachedPhotos
                  .slice(0, MAX_FIELD_AUDIT_PHOTOS)
                  .map((p, idx) => {
                    if (p.storagePath) {
                      mediaPathMemory.set(mediaKey('field_audits', a.id, `photo_${idx}`), p.storagePath);
                    }
                    return {
                      id: p.id || `${a.id}-p${idx + 1}`,
                      url: (p.storagePath ? signedMap.get(p.storagePath) : undefined) ?? p.url ?? '',
                      name: p.name,
                      caption: p.caption ?? `Foto ${idx + 1}`,
                      storagePath: p.storagePath,
                    };
                  })
                  .filter((p) => Boolean(p.url))
              : a.photoPath && signedMap.get(a.photoPath)
                ? [
                    {
                      id: `${a.id}-p1`,
                      url: signedMap.get(a.photoPath)!,
                      name: a.photoName,
                      caption: 'Foto 1',
                      storagePath: a.photoPath,
                    },
                  ]
                : [];
          return {
            id: a.id,
            auditCode: a.auditCode,
            date: a.date,
            vehicleId: a.vehicleId,
            unitCode: a.unitCode,
            plateNumber: a.plateNumber,
            inspectorName: a.inspectorName,
            odometerKm: a.odometerKm,
            checklist: a.checklist,
            overallCondition: a.overallCondition,
            spareKeyState: a.spareKeyState,
            spareKeyLocation: a.spareKeyLocation,
            findings: a.findings,
            photos: hydratedPhotos.length > 0 ? hydratedPhotos : undefined,
            photoDataUrl:
              hydratedPhotos[0]?.url ?? (a.photoPath ? signedMap.get(a.photoPath) : a.photoDataUrl),
            photoName: hydratedPhotos[0]?.name ?? a.photoName,
            createdBy: a.createdBy,
            createdAt: a.createdAt,
          };
        });

    return {
      version: SEED_VERSION,
      vehicles: vehicleRows.map((r) =>
        vehicleFromRow(r, signedMap, kirCache.vehicles[String(r.id)], masterExtras.vehicles[String(r.id)])
      ),
      taxRecords: taxRows.map((r) =>
        taxFromRow(r, signedMap, kirCache.taxes[String(r.id)], masterExtras.taxes[String(r.id)])
      ),
      fleetLogs: fleetLogRows.map((r) =>
        fleetLogFromRow(r, signedMap, fleetLogItemsCache[String(r.id)])
      ),
      vehicleLoans: loanRows.map((r) => loanFromRow(r, signedMap)),
      spareKeyLogs: spareKeyRows.map(spareKeyFromRow),
      fieldAudits: hydratedFieldAudits,
      placementLocations: placementLocRows.map(placementLocFromRow),
      placementMutations: mutationRows.map(mutationFromRow),
      locations: buildingLocRows.map((r) => locationFromRow(r, masterExtras.locations[String(r.id)])),
      categories: categoryRows.map((r) => categoryFromRow(r, masterExtras.categories[String(r.id)])),
      buildingTickets: ticketRows.map((r) => ticketFromRow(r, signedMap)),
      importLogs: importAuditRows.map(importAuditFromRow),
      vehicleAuditLogs: vehicleAuditRows.map(vehicleAuditFromRow),
      systemAuditLogs: systemAuditRows.map(systemAuditFromRow),
      settings,
    };
  },

  /**
   * Computes exact changed/deleted rows between previous & next database snapshot
   * and persists them in FK-safe order. Throws clear Indonesian error on RLS/network failure
   * so caller can cleanly roll back optimistic UI state.
   */
  async syncDiff(prev: HrgaDatabase, next: HrgaDatabase, actorName?: string): Promise<void> {
    const client = requireSupabase();

    // 1. Settings
    if (
      (prev.settings.appName ?? DEFAULT_APP_NAME) !== (next.settings.appName ?? DEFAULT_APP_NAME) ||
      prev.settings.organizationName !== next.settings.organizationName ||
      (prev.settings.logoUrl ?? '') !== (next.settings.logoUrl ?? '') ||
      (prev.settings.logoPath ?? '') !== (next.settings.logoPath ?? '') ||
      prev.settings.reminderDaysStnk !== next.settings.reminderDaysStnk ||
      prev.settings.reminderDaysSpareKey !== next.settings.reminderDaysSpareKey
    ) {
      const nextAppName = next.settings.appName?.trim() || DEFAULT_APP_NAME;
      const nextOrgName = next.settings.organizationName?.trim() || DEFAULT_ORG_NAME;
      const nextLogoPath = nullStr(next.settings.logoPath);
      const nextLogoUrl = nextLogoPath
        ? null
        : isExpiringSignedUrl(next.settings.logoUrl)
          ? null
          : nullStr(getSafeLogoSrc(next.settings.logoUrl));

      const basePayload = {
        id: 'default',
        organization_name: nextOrgName,
        reminder_days_stnk: next.settings.reminderDaysStnk,
        reminder_days_spare_key: next.settings.reminderDaysSpareKey,
        updated_at: new Date().toISOString(),
        updated_by: nullStr(actorName),
      };

      const { error } = await client.from('app_settings').upsert({
        ...basePayload,
        app_name: nextAppName,
        logo_url: nextLogoUrl,
        logo_path: nextLogoPath,
      });

      if (error) {
        const missingBrandingCol =
          error.code === '42703' ||
          error.code === 'PGRST204' ||
          /app_name|logo_url|logo_path/i.test(String(error.message ?? ''));
        if (missingBrandingCol) {
          // Schema belum menjalankan ALTER TABLE branding — tetap simpan kolom lama agar tidak error
          const { error: fallbackErr } = await client.from('app_settings').upsert(basePayload);
          if (fallbackErr) {
            throw new Error(
              formatSupabaseError(fallbackErr, 'Gagal menyimpan pengaturan aplikasi.').message
            );
          }
        } else {
          throw new Error(
            formatSupabaseError(error, 'Gagal menyimpan pengaturan aplikasi.').message
          );
        }
      }

      saveCachedBranding({
        appName: nextAppName,
        organizationName: nextOrgName,
        logoUrl: getSafeLogoSrc(next.settings.logoUrl),
        logoPath: nextLogoPath ?? undefined,
      });
    }

    const dPlacementLoc = diffById(prev.placementLocations, next.placementLocations);
    const dBuildingLoc = diffById(prev.locations, next.locations);
    const dCategories = diffById(prev.categories, next.categories);
    const dVehicles = diffById(prev.vehicles, next.vehicles);
    const dTax = diffById(prev.taxRecords, next.taxRecords);
    const dFleetLogs = diffById(prev.fleetLogs, next.fleetLogs);
    const dLoans = diffById(prev.vehicleLoans, next.vehicleLoans);
    const dKeys = diffById(prev.spareKeyLogs, next.spareKeyLogs);
    const dFieldAudits = diffById(prev.fieldAudits ?? [], next.fieldAudits ?? []);
    const dMutations = diffById(prev.placementMutations, next.placementMutations);
    const dTickets = diffById(prev.buildingTickets, next.buildingTickets);
    const dImpAudit = diffById(prev.importLogs, next.importLogs);
    const dVehAudit = diffById(prev.vehicleAuditLogs, next.vehicleAuditLogs);
    const dSysAudit = diffById(prev.systemAuditLogs, next.systemAuditLogs);

    // 2. Deletes first (children before parents to respect ON DELETE RESTRICT)
    await deleteRows('fleet_logs', dFleetLogs.deletedIds);
    await deleteRows('vehicle_loans', dLoans.deletedIds);
    await deleteRows('spare_key_logs', dKeys.deletedIds);
    await deleteRows('field_audits', dFieldAudits.deletedIds);
    await deleteRows('placement_mutations', dMutations.deletedIds);
    await deleteRows('vehicle_tax_records', dTax.deletedIds);
    await deleteRows('building_tickets', dTickets.deletedIds);
    await deleteRows('vehicles', dVehicles.deletedIds);
    await deleteRows('placement_locations', dPlacementLoc.deletedIds);
    await deleteRows('building_locations', dBuildingLoc.deletedIds);
    await deleteRows('asset_categories', dCategories.deletedIds);

    for (const id of dTax.deletedIds) {
      deleteKirCacheEntry('taxes', id);
      deleteMasterExtrasEntry('taxes', id);
    }
    for (const id of dVehicles.deletedIds) {
      deleteKirCacheEntry('vehicles', id);
      deleteMasterExtrasEntry('vehicles', id);
    }
    for (const id of dFleetLogs.deletedIds) deleteFleetLogItemsEntry(id);
    for (const id of dBuildingLoc.deletedIds) deleteMasterExtrasEntry('locations', id);
    for (const id of dCategories.deletedIds) deleteMasterExtrasEntry('categories', id);

    // 3. Upserts (parents before children)
    await upsertRows('placement_locations', dPlacementLoc.changed.map(placementLocToRow));
    await upsertRows('building_locations', dBuildingLoc.changed.map(locationToRow));
    await upsertRows('asset_categories', dCategories.changed.map(categoryToRow));

    if (dVehicles.changed.length > 0) {
      const rows = await Promise.all(dVehicles.changed.map((v) => vehicleToRow(v)));
      await upsertRows('vehicles', rows);
    }
    if (dTax.changed.length > 0) {
      const rows = await Promise.all(dTax.changed.map((t) => taxToRow(t)));
      await upsertRows('vehicle_tax_records', rows);
    }

    if (dFleetLogs.changed.length > 0) {
      for (const l of dFleetLogs.changed) {
        saveFleetLogItemsEntry(l.id, {
          serviceItems: l.serviceItems,
          additionalCost: l.additionalCost,
          useManualTotal: l.useManualTotal,
        });
      }
      const rows = await Promise.all(dFleetLogs.changed.map((l) => fleetLogToRow(l, actorName)));
      await upsertRows('fleet_logs', rows);
    }
    if (dLoans.changed.length > 0) {
      const rows = await Promise.all(dLoans.changed.map((l) => loanToRow(l, actorName)));
      await upsertRows('vehicle_loans', rows);
    }
    if (dKeys.changed.length > 0) {
      await upsertRows('spare_key_logs', dKeys.changed.map((k) => spareKeyToRow(k, actorName)));
    }
    if (dFieldAudits.changed.length > 0 || dFieldAudits.deletedIds.length > 0) {
      const mapped = await Promise.all(dFieldAudits.changed.map((a) => fieldAuditToRow(a)));
      const pathById = new Map(mapped.map((m) => [String(m.row.id), m.photoPath]));
      const photosById = new Map(mapped.map((m) => [String(m.row.id), m.cachedPhotos]));
      const prevCacheMap = new Map(loadFieldAuditsCache().map((c) => [c.id, c]));
      const cacheEntries: CachedFieldAudit[] = (next.fieldAudits ?? []).map((a) => {
        const uploadedPath =
          pathById.get(a.id) ?? mediaPathMemory.get(mediaKey('field_audits', a.id, 'photoDataUrl'));
        const cachedPhotos =
          photosById.get(a.id) ??
          prevCacheMap.get(a.id)?.cachedPhotos ??
          getFieldAuditPhotos(a).map((p, idx) => ({
            id: p.id,
            storagePath:
              p.storagePath ?? mediaPathMemory.get(mediaKey('field_audits', a.id, `photo_${idx}`)),
            url: p.storagePath ? undefined : p.url,
            name: p.name,
            caption: p.caption,
          }));
        return {
          ...a,
          photos: undefined, // keep base64 out of duplicate field; cachedPhotos holds refs cleanly
          photoPath: uploadedPath || undefined,
          photoDataUrl: uploadedPath ? undefined : a.photoDataUrl,
          cachedPhotos: cachedPhotos.length > 0 ? cachedPhotos : undefined,
        };
      });
      saveFieldAuditsCache(cacheEntries);
      if (mapped.length > 0) {
        await upsertRows('field_audits', mapped.map((m) => m.row));
      }
    }
    if (dMutations.changed.length > 0) {
      await upsertRows('placement_mutations', dMutations.changed.map(mutationToRow));
    }
    if (dTickets.changed.length > 0) {
      const rows = await Promise.all(dTickets.changed.map((t) => ticketToRow(t, actorName)));
      await upsertRows('building_tickets', rows);
    }

    // 4. Audit logs
    await upsertRows('import_audit_logs', dImpAudit.changed.map(importAuditToRow));
    await upsertRows('vehicle_audit_logs', dVehAudit.changed.map(vehicleAuditToRow));
    await upsertRows('system_audit_logs', dSysAudit.changed.map(systemAuditToRow));
  },

  /**
   * Subscribes to Supabase Realtime changes across operational tables
   * and triggers a debounced callback so HP & laptop stay synchronized automatically.
   */
  subscribeRealtime(onRemoteChange: () => void): () => void {
    const client = requireSupabase();
    let timer: number | undefined;
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        onRemoteChange();
      }, 350);
    };

    const channel: RealtimeChannel = client
      .channel('hrga-ops-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public' },
        () => schedule()
      )
      .subscribe();

    return () => {
      if (timer) window.clearTimeout(timer);
      void client.removeChannel(channel);
    };
  },

  /**
   * Attempts to read public branding before login (succeeds when anon SELECT policy is enabled on app_settings).
   * Silently returns null if blocked by RLS or offline so login screen keeps cached branding.
   */
  async loadPublicBranding(): Promise<Partial<BrandingConfig> | null> {
    try {
      const client = requireSupabase();
      const { data, error } = await client
        .from('app_settings')
        .select('app_name, organization_name, logo_url, logo_path')
        .eq('id', 'default')
        .maybeSingle();

      if (error) {
        // Fallback if new branding columns do not exist yet
        if (error.code === '42703' || error.code === 'PGRST204') {
          const { data: legacyData, error: legacyErr } = await client
            .from('app_settings')
            .select('organization_name')
            .eq('id', 'default')
            .maybeSingle();
          if (legacyErr || !legacyData) return null;
          const cached = loadCachedBranding();
          const orgName = optStr(legacyData.organization_name)?.trim() || cached.organizationName;
          const next = { ...cached, organizationName: orgName };
          saveCachedBranding(next);
          return next;
        }
        return null;
      }

      if (!data) return null;
      const row = data as DbRow;
      const cached = loadCachedBranding();
      const appName = optStr(row.app_name)?.trim() || DEFAULT_APP_NAME;
      const organizationName = optStr(row.organization_name)?.trim() || DEFAULT_ORG_NAME;
      const logoPath = optStr(row.logo_path);
      const rawLogoUrl = getSafeLogoSrc(optStr(row.logo_url));
      const logoUrl = rawLogoUrl ?? (logoPath && logoPath === cached.logoPath ? cached.logoUrl : undefined);

      const resolved: BrandingConfig = {
        appName,
        organizationName,
        logoUrl,
        logoPath,
      };
      saveCachedBranding(resolved);
      return resolved;
    } catch {
      return null;
    }
  },

  /** Fetches latest vehicles directly from Supabase to avoid stale unit_code/id collisions during import. */
  async fetchVehiclesFresh(): Promise<Vehicle[]> {
    const vehicleRows = await safeSelect('vehicles', 'unit_code', true);
    const kirCache = loadKirCache();
    const masterExtras = loadMasterExtrasCache();
    const paths = vehicleRows
      .map((r) => optStr(r.kir_photo_path) ?? kirCache.vehicles[String(r.id)]?.kirPhotoPath)
      .filter((p): p is string => Boolean(p));
    const signedMap = paths.length > 0 ? await getSignedMediaUrls(paths, false) : new Map<string, string>();
    return vehicleRows.map((r) =>
      vehicleFromRow(r, signedMap, kirCache.vehicles[String(r.id)], masterExtras.vehicles[String(r.id)])
    );
  },

  /**
   * Commits Master Armada import rows one-by-one so a unique constraint conflict
   * on a single row (e.g. Nopol Aktif) never rolls back other valid rows.
   * Matches normalized unit_code / id to UPDATE existing rows (never INSERT).
   */
  async commitVehicleImport(
    items: Array<{
      rowNumber: number;
      raw: Record<string, unknown>;
      vehicle: Vehicle;
      action: 'insert' | 'update';
    }>,
    duplicatePolicy: 'skip' | 'update'
  ): Promise<{
    insertedVehicles: Vehicle[];
    updatedVehicles: Vehicle[];
    skippedRows: Array<{ rowNumber: number; raw: Record<string, unknown>; reason: string }>;
    failedRows: Array<{ rowNumber: number; raw: Record<string, unknown>; reason: string }>;
  }> {
    const client = requireSupabase();
    const insertedVehicles: Vehicle[] = [];
    const updatedVehicles: Vehicle[] = [];
    const skippedRows: Array<{ rowNumber: number; raw: Record<string, unknown>; reason: string }> = [];
    const failedRows: Array<{ rowNumber: number; raw: Record<string, unknown>; reason: string }> = [];

    const isUniqueErr = (err: { code?: string; message?: string; details?: string } | null): boolean => {
      if (!err) return false;
      if (err.code === '23505') return true;
      const hay = `${err.message ?? ''} ${err.details ?? ''}`.toLowerCase();
      return hay.includes('duplicate key') || hay.includes('unique constraint');
    };

    const isUnitCodeOrIdErr = (err: { code?: string; message?: string; details?: string } | null): boolean => {
      if (!err) return false;
      const hay = `${err.message ?? ''} ${err.details ?? ''}`.toLowerCase();
      return hay.includes('unit_code') || hay.includes('vehicles_pkey') || hay.includes('(id)=');
    };

    const isFatalConnectionOrAuthErr = (err: { code?: string; message?: string } | null): boolean => {
      if (!err) return false;
      if (err.code === '42501') return true;
      const msg = (err.message ?? '').toLowerCase();
      return msg.includes('failed to fetch') || msg.includes('jwt') || msg.includes('network');
    };

    const executeUpdateById = async (targetId: string, row: DbRow) => {
      const payload = { ...row };
      delete payload.id;
      let res = await client.from('vehicles').update(payload).eq('id', targetId).select('id');
      if (res.error && isMissingOptionalColumnError(res.error)) {
        const stripped = stripOptionalKeys('vehicles', [payload])[0];
        res = await client.from('vehicles').update(stripped).eq('id', targetId).select('id');
      }
      return res;
    };

    const executeInsert = async (row: DbRow) => {
      let res = await client.from('vehicles').insert(row).select('id');
      if (res.error && isMissingOptionalColumnError(res.error)) {
        const stripped = stripOptionalKeys('vehicles', [row])[0];
        res = await client.from('vehicles').insert(stripped).select('id');
      }
      return res;
    };

    for (const item of items) {
      const normalizedCode = String(item.vehicle.unitCode ?? '').trim().toUpperCase();
      const preparedVehicle: Vehicle = {
        ...item.vehicle,
        unitCode: normalizedCode,
      };
      const dbRow = await vehicleToRow(preparedVehicle);
      dbRow.unit_code = normalizedCode;

      if (item.action === 'update') {
        const upd = await executeUpdateById(preparedVehicle.id, dbRow);
        if (upd.error) {
          if (isFatalConnectionOrAuthErr(upd.error)) {
            throw new Error(formatSupabaseError(upd.error, 'Koneksi atau izin ditolak saat memperbarui armada.').message);
          }
          const detail = isUniqueErr(upd.error)
            ? `Bentrok unique constraint pada database (${upd.error.details || upd.error.message}) — baris diisolasi tanpa membatalkan baris lain.`
            : formatSupabaseError(upd.error, 'Gagal memperbarui baris kendaraan.').message;
          failedRows.push({ rowNumber: item.rowNumber, raw: item.raw, reason: detail });
          continue;
        }
        // If remote row was deleted right before import, safely insert
        if (!upd.data || upd.data.length === 0) {
          const ins = await executeInsert(dbRow);
          if (ins.error) {
            if (isFatalConnectionOrAuthErr(ins.error)) {
              throw new Error(formatSupabaseError(ins.error, 'Koneksi atau izin ditolak saat menyimpan armada.').message);
            }
            const detail = isUniqueErr(ins.error)
              ? `Bentrok unique constraint pada database (${ins.error.details || ins.error.message}) — baris diisolasi tanpa membatalkan baris lain.`
              : formatSupabaseError(ins.error, 'Gagal menyimpan baris kendaraan.').message;
            failedRows.push({ rowNumber: item.rowNumber, raw: item.raw, reason: detail });
            continue;
          }
          insertedVehicles.push(preparedVehicle);
        } else {
          updatedVehicles.push(preparedVehicle);
        }
        continue;
      }

      // action === 'insert'
      const ins = await executeInsert(dbRow);
      if (!ins.error) {
        insertedVehicles.push(preparedVehicle);
        continue;
      }
      if (isFatalConnectionOrAuthErr(ins.error)) {
        throw new Error(formatSupabaseError(ins.error, 'Koneksi atau izin ditolak saat menyimpan armada.').message);
      }

      if (isUniqueErr(ins.error) && isUnitCodeOrIdErr(ins.error)) {
        // Race-safe fallback: find existing row by normalized unit_code or id
        const byCode = normalizedCode
          ? await client.from('vehicles').select('id').ilike('unit_code', normalizedCode).limit(1)
          : { data: null, error: null };
        const existingId =
          (byCode.data?.[0]?.id as string | undefined) ||
          (
            await client.from('vehicles').select('id').eq('id', preparedVehicle.id).limit(1)
          ).data?.[0]?.id;

        if (existingId) {
          if (duplicatePolicy === 'skip') {
            skippedRows.push({
              rowNumber: item.rowNumber,
              raw: item.raw,
              reason: `ID Unit "${normalizedCode}" sudah ada di Supabase — dilewati sesuai pilihan Skip.`,
            });
            continue;
          }
          const matchedVehicle: Vehicle = { ...preparedVehicle, id: existingId };
          const matchedRow = await vehicleToRow(matchedVehicle);
          matchedRow.unit_code = normalizedCode;
          const upd = await executeUpdateById(existingId, matchedRow);
          if (upd.error) {
            if (isFatalConnectionOrAuthErr(upd.error)) {
              throw new Error(formatSupabaseError(upd.error, 'Koneksi atau izin ditolak saat memperbarui armada.').message);
            }
            const detail = isUniqueErr(upd.error)
              ? `Bentrok unique constraint kolom lain saat update "${normalizedCode}" (${upd.error.details || upd.error.message}) — baris diisolasi.`
              : formatSupabaseError(upd.error, `Gagal memperbarui unit ${normalizedCode}.`).message;
            failedRows.push({ rowNumber: item.rowNumber, raw: item.raw, reason: detail });
            continue;
          }
          updatedVehicles.push(matchedVehicle);
          continue;
        }
      }

      const detail = isUniqueErr(ins.error)
        ? `Bentrok unique constraint di Supabase (${ins.error.details || ins.error.message}) — baris diisolasi tanpa membatalkan baris valid lainnya.`
        : formatSupabaseError(ins.error, 'Gagal menyimpan baris kendaraan.').message;
      failedRows.push({ rowNumber: item.rowNumber, raw: item.raw, reason: detail });
    }

    return { insertedVehicles, updatedVehicles, skippedRows, failedRows };
  },

  /** Appends an import audit log entry ONLY after the Supabase commit succeeded. */
  async appendImportAuditLog(entry: ImportAuditLog): Promise<void> {
    await upsertRows('import_audit_logs', [importAuditToRow(entry)]);
  },

  /** Refreshes database check / counts for Developer Console. */
  async ping(): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    const started = performance.now();
    try {
      const client = requireSupabase();
      const { error } = await client.from('app_settings').select('id').limit(1);
      const latencyMs = Math.round(performance.now() - started);
      if (error) {
        return {
          ok: false,
          message: formatSupabaseError(error).message,
          latencyMs,
        };
      }
      return {
        ok: true,
        message: 'Terhubung ke Supabase Cloud dengan lancar.',
        latencyMs,
      };
    } catch (err) {
      return {
        ok: false,
        message: formatSupabaseError(err).message,
        latencyMs: Math.round(performance.now() - started),
      };
    }
  },
};
