import type {
  PlacementGroup,
  PlacementLocation,
  PlacementStatus,
  Vehicle,
  VehicleType,
} from '../types/hrga';

export const UNASSIGNED_LOCATION_LABEL = 'Belum Ditempatkan';

export function normalizeLocationToken(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/[/\\|,;._-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function isEmptyLocationValue(val: string | undefined | null): boolean {
  const norm = normalizeLocationToken(val ?? '');
  return (
    !norm ||
    norm === '-' ||
    norm === 'n a' ||
    norm === 'kosong' ||
    norm === 'belum ada' ||
    norm === 'belum ditempatkan' ||
    norm === 'tanpa lokasi'
  );
}

export interface LocationMatchResult {
  canonical: string | null;
  matchedLocation?: PlacementLocation;
  confidence: 'exact' | 'alias' | 'fuzzy' | 'empty' | 'unmapped';
}

/**
 * Matches an arbitrary location string (e.g. from Excel) against master PlacementLocation entries.
 * Supports exact canonical match, alias match (e.g. "Bekasi" -> "Dapur Bekasi"), and safe substring matching.
 */
export function resolveCanonicalLocation(
  rawValue: string | undefined | null,
  locations: PlacementLocation[]
): LocationMatchResult {
  if (isEmptyLocationValue(rawValue)) {
    return { canonical: null, confidence: 'empty' };
  }
  const rawToken = normalizeLocationToken(rawValue ?? '');
  const activeLocs = locations.filter((l) => l.isActive);

  // 1. Exact canonical match
  for (const loc of activeLocs) {
    if (normalizeLocationToken(loc.name) === rawToken) {
      return { canonical: loc.name, matchedLocation: loc, confidence: 'exact' };
    }
  }

  // 2. Exact alias match
  for (const loc of activeLocs) {
    if (loc.aliases.some((a) => normalizeLocationToken(a) === rawToken)) {
      return { canonical: loc.name, matchedLocation: loc, confidence: 'alias' };
    }
  }

  // 3. Unique partial/fuzzy match (only when unambiguous)
  if (rawToken.length >= 3) {
    const candidates = activeLocs.filter((loc) => {
      const nameTok = normalizeLocationToken(loc.name);
      if (nameTok.includes(rawToken) || rawToken.includes(nameTok)) return true;
      return loc.aliases.some((a) => {
        const at = normalizeLocationToken(a);
        return at.length >= 3 && (at.includes(rawToken) || rawToken.includes(at));
      });
    });
    if (candidates.length === 1) {
      return {
        canonical: candidates[0].name,
        matchedLocation: candidates[0],
        confidence: 'fuzzy',
      };
    }
  }

  return { canonical: null, confidence: 'unmapped' };
}

export function classifyPlacementGroup(
  locationName: string | undefined | null,
  locations: PlacementLocation[]
): PlacementGroup {
  if (isEmptyLocationValue(locationName)) return 'Belum Ditempatkan';
  const match = resolveCanonicalLocation(locationName, locations);
  if (match.matchedLocation) return match.matchedLocation.group;

  const low = normalizeLocationToken(locationName ?? '');
  if (low.includes('karoseri') || low.includes('pool') || low.includes('garasi') || low.includes('bengkel')) {
    return 'Pool / Karoseri';
  }
  if (low.includes('kantor') || low.includes('direksi') || low.includes('cadangan') || low.includes('ho')) {
    return 'Kantor / Cadangan';
  }
  if (low.includes('dapur') || low.includes('cabang') || low.includes('gudang')) {
    return 'Dapur / Cabang';
  }
  return 'Belum Ditempatkan';
}

export function getVehiclePlacementStatus(v: Vehicle): PlacementStatus {
  if (v.placementStatus) return v.placementStatus;
  if (v.availabilityStatus === 'Servis/Bengkel') return 'Karoseri';
  if (isEmptyLocationValue(v.assignedUnit)) return 'Cadangan';
  return 'Aktif';
}

export function doesVehicleNeedLocationVerification(
  v: Vehicle,
  locations: PlacementLocation[]
): boolean {
  if (v.locationNeedsVerification) return true;
  if (isEmptyLocationValue(v.assignedUnit)) return true;
  const match = resolveCanonicalLocation(v.assignedUnit, locations);
  return match.confidence === 'unmapped';
}

export function getVehicleWheelClass(type: VehicleType): 'R4' | 'R2' {
  return type === 'Motor Operasional' ? 'R2' : 'R4';
}

/**
 * Mengembalikan true jika lokasi saat ini adalah Pool / Garasi / Karoseri / Bengkel
 * sehingga label "Rencana/Milik: [Cabang]" perlu ditonjolkan.
 */
export function isPoolOrKaroseriLocation(locationName: string | undefined | null): boolean {
  const low = normalizeLocationToken(locationName ?? '');
  if (!low) return false;
  return (
    low.includes('pool') ||
    low.includes('garasi') ||
    low.includes('karoseri') ||
    low.includes('bengkel')
  );
}

/**
 * Menyusun opsi unik untuk dropdown "Alokasi / Rencana Penempatan (Home Branch)"
 * dari Master Lokasi Penempatan aktif, Master Gedung (opsional), dan nilai eksisting.
 */
export function buildPlannedLocationOptions(
  placementLocations: PlacementLocation[],
  buildingLocations: Array<{ name: string }> = [],
  currentValue?: string
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw?: string) => {
    const clean = raw?.trim();
    if (!clean) return;
    const key = normalizeLocationToken(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  for (const loc of placementLocations) {
    if (loc.isActive) push(loc.name);
  }
  for (const b of buildingLocations) push(b.name);
  push(currentValue);
  return out.sort((a, b) => a.localeCompare(b));
}

export const PLACEMENT_GROUPS: PlacementGroup[] = [
  'Dapur / Cabang',
  'Pool / Karoseri',
  'Kantor / Cadangan',
  'Belum Ditempatkan',
];

export const PLACEMENT_STATUS_OPTIONS: PlacementStatus[] = [
  'Aktif',
  'Mutasi',
  'Cadangan',
  'Karoseri',
];

export const MUTATION_REASON_PRESETS = [
  'Relokasi Dapur',
  'Penarikan ke Pool',
  'Kirim ke Karoseri',
  'Unit Cadangan',
  'Pergantian Pemegang Asset',
  'Koreksi Lokasi Data Awal',
];
