import type { Vehicle, VehicleLoan } from '../types/hrga';
import { formatDateId } from './format';
import { UNASSIGNED_LOCATION_LABEL } from './placement';

export interface ParsedLegacyLoanLocation {
  isLegacyLoanText: boolean;
  target?: string;
}

export interface VehicleLoanDisplayInfo {
  /** Clean physical / permanent placement location without "Dipinjam ..." text */
  permanentLocation: string;
  /** True when vehicle has an active loan record, status 'Sedang Dipinjam', or legacy loan text in assignedUnit */
  isLoaned: boolean;
  /** Matching active VehicleLoan record (status === 'Aktif'), if any */
  activeLoan?: VehicleLoan;
  /** Cleaned destination unit / department / borrower label */
  loanTarget?: string;
  /** Human-readable badge text, e.g. "Dipinjamkan ke Dapur Bekasi (Arif)" or "Sedang Dipinjam" */
  loanBadgeLabel: string;
  /** Date summary for the loan, e.g. "Keluar: 12 Mar 2026" or "Kembali: 15 Mar 2026" */
  loanDateLabel?: string;
  /** True if vehicle.assignedUnit itself contained legacy "Dipinjam ..." text */
  isLegacyLoanInLocation: boolean;
}

const LEGACY_LOAN_PREFIX_RE = /^(?:sedang\s+)?dipinjam(?:kan)?\b[\s:–—-]*/i;

/**
 * Detects legacy/imported strings accidentally stored in assignedUnit such as:
 * - "Dipinjam (Dapur Bekasi)"
 * - "Dipinjam ke SPPG Candi"
 * - "Sedang Dipinjam - Budi"
 * - "Dipinjamkan ke Dapur Timur"
 */
export function parseLegacyLoanLocation(rawLocation?: string | null): ParsedLegacyLoanLocation {
  const trimmed = rawLocation?.trim() ?? '';
  if (!trimmed || !LEGACY_LOAN_PREFIX_RE.test(trimmed)) {
    return { isLegacyLoanText: false };
  }

  let remainder = trimmed.replace(LEGACY_LOAN_PREFIX_RE, '').trim();
  // Strip leading "ke " / "oleh "
  remainder = remainder.replace(/^(?:ke|oleh)\b[\s:–—-]*/i, '').trim();
  // Strip wrapping parentheses
  if (remainder.startsWith('(') && remainder.endsWith(')')) {
    remainder = remainder.slice(1, -1).trim();
  }
  // Remove dangling trailing punctuation
  remainder = remainder.replace(/^[\s:–—-]+|[\s:–—-]+$/g, '').trim();

  return {
    isLegacyLoanText: true,
    target: remainder || undefined,
  };
}

/**
 * Finds the most recent active loan record for a given vehicle.
 */
export function getActiveLoanForVehicle(
  vehicleId: string,
  vehicleLoans: VehicleLoan[] = []
): VehicleLoan | undefined {
  let latest: VehicleLoan | undefined;
  for (const loan of vehicleLoans) {
    if (loan.vehicleId !== vehicleId || loan.status !== 'Aktif') continue;
    if (!latest || (loan.outDateTime || '').localeCompare(latest.outDateTime || '') > 0) {
      latest = loan;
    }
  }
  return latest;
}

function buildLoanTargetFromRecord(loan: VehicleLoan): string | undefined {
  const dept = loan.department?.trim();
  const borrower = loan.borrowerName?.trim();
  const hasSpecificDept = Boolean(dept && dept.toLowerCase() !== 'umum' && dept !== '-');

  if (hasSpecificDept && borrower) {
    return `${dept} (${borrower})`;
  }
  if (hasSpecificDept) return dept;
  if (borrower) return borrower;
  return undefined;
}

function formatLoanDateLabel(loan?: VehicleLoan): string | undefined {
  if (!loan) return undefined;
  if (loan.returnDateTime?.trim()) {
    const datePart = loan.returnDateTime.trim().slice(0, 10);
    return `Kembali: ${formatDateId(datePart)}`;
  }
  if (loan.outDateTime?.trim()) {
    const datePart = loan.outDateTime.trim().slice(0, 10);
    return `Keluar: ${formatDateId(datePart)}`;
  }
  return undefined;
}

/**
 * Separates a unit's permanent physical location from any active loan status/info.
 * Use this consistently across Master Armada, Penempatan Unit, Control Card, and Exports.
 */
export function getLoanDisplayInfo(
  vehicle: Pick<Vehicle, 'id' | 'assignedUnit' | 'plannedLocation' | 'availabilityStatus'>,
  vehicleLoans: VehicleLoan[] = []
): VehicleLoanDisplayInfo {
  const rawLoc = vehicle.assignedUnit?.trim() ?? '';
  const legacy = parseLegacyLoanLocation(rawLoc);
  const activeLoan = getActiveLoanForVehicle(vehicle.id, vehicleLoans);

  // Determine clean permanent location (never "Dipinjam ...")
  let permanentLocation: string;
  if (legacy.isLegacyLoanText) {
    const planned = vehicle.plannedLocation?.trim();
    permanentLocation = planned || 'Pool / Garasi';
  } else {
    permanentLocation = rawLoc || UNASSIGNED_LOCATION_LABEL;
  }

  const isLoaned =
    Boolean(activeLoan) ||
    vehicle.availabilityStatus === 'Sedang Dipinjam' ||
    legacy.isLegacyLoanText;

  const loanTarget = activeLoan
    ? buildLoanTargetFromRecord(activeLoan)
    : legacy.target;

  const loanBadgeLabel = loanTarget
    ? `Dipinjamkan ke ${loanTarget}`
    : 'Sedang Dipinjam';

  const loanDateLabel = formatLoanDateLabel(activeLoan);

  return {
    permanentLocation,
    isLoaned,
    activeLoan,
    loanTarget,
    loanBadgeLabel,
    loanDateLabel,
    isLegacyLoanInLocation: legacy.isLegacyLoanText,
  };
}
