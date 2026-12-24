/**
 * Utility formatters for Indonesian locale (IDR Rupiah, dates, export helpers).
 */

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return 'Rp ' + safe.toLocaleString('id-ID');
}

export function formatNumberId(num: number): string {
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  return safe.toLocaleString('id-ID');
}

/**
 * Parses numeric digits from a formatted Rupiah string (e.g., "Rp 1.250.000" -> 1250000).
 */
export function parseDigits(value: string): number {
  const digitsOnly = value.replace(/[^\d]/g, '');
  if (!digitsOnly) return 0;
  const parsed = Number.parseInt(digitsOnly, 10);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

export function formatInputThousands(value: number): string {
  if (!value) return '';
  return value.toLocaleString('id-ID');
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRelativeIsoDate(offsetDays: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Days from today (midnight local) until target YYYY-MM-DD date.
 * Negative means overdue.
 */
export function daysUntil(dateStr: string): number {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return 9999;
  const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function formatDueLabel(days: number): string {
  if (days < 0) return `Lewat ${Math.abs(days)} hari`;
  if (days === 0) return 'Jatuh tempo hari ini';
  return `${days} hari lagi`;
}

export function generateId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}${random}`;
}

export function getCurrentMonthPrefix(): string {
  return getTodayIsoDate().slice(0, 7); // YYYY-MM
}

export function getCurrentYearPrefix(): string {
  return getTodayIsoDate().slice(0, 4); // YYYY
}

export function getCurrentDateTimeLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function formatDateTimeId(dateTimeStr?: string): string {
  if (!dateTimeStr) return '-';
  const [datePart, timePart] = dateTimeStr.split('T');
  const formattedDate = formatDateId(datePart);
  if (!timePart) return formattedDate;
  return `${formattedDate}, ${timePart.slice(0, 5)} WIB`;
}

export function formatMonthYearId(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-');
  if (!y || !m) return yyyyMm;
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function isRecordLocked(status: string): boolean {
  return status === 'Selesai / Disetujui';
}

export function isValidHttpUrl(urlString: string): boolean {
  if (!urlString.trim()) return false;
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
