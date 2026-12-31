import type { ServiceItemUnit, ServiceLineItem } from '../types/hrga';
import { generateId } from './format';

let itemIdSeq = 0;

/**
 * Generates a collision-proof unique ID for service line items so React keys
 * stay stable when prepending or deleting rows rapidly.
 */
export function createServiceItemId(prefix = 'ITM'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  itemIdSeq += 1;
  return `${generateId(prefix)}-${itemIdSeq}`;
}

export const SERVICE_ITEM_UNITS: ServiceItemUnit[] = [
  'pcs',
  'liter',
  'set',
  'jasa',
  'paket',
  'unit',
];

export const SERVICE_ITEM_UNIT_LABELS: Record<ServiceItemUnit, string> = {
  pcs: 'pcs',
  liter: 'liter',
  set: 'set',
  jasa: 'jasa',
  paket: 'paket',
  unit: 'unit',
};

export function normalizeServiceItemUnit(raw: unknown): ServiceItemUnit {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'ltr' || s === 'l' || s === 'liter' || s === 'botol' || s === 'btl') return 'liter';
  if (s === 'set' || s === 'pasang' || s === 'psg') return 'set';
  if (s === 'jasa' || s === 'service' || s === 'servis' || s === 'ongkos' || s === 'labor') return 'jasa';
  if (s === 'paket' || s === 'pkt' || s === 'package') return 'paket';
  if (s === 'unit' || s === 'bh' || s === 'buah') return 'unit';
  return 'pcs';
}

export function calcLineSubtotal(qty: number, unitPrice: number): number {
  const q = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const p = Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : 0;
  return Math.round(q * p);
}

export function createEmptyServiceItem(
  partial?: Partial<Pick<ServiceLineItem, 'name' | 'brandType' | 'qty' | 'unit' | 'unitPrice'>>
): ServiceLineItem {
  const qty = partial?.qty ?? 1;
  const unitPrice = partial?.unitPrice ?? 0;
  return {
    id: createServiceItemId('ITM'),
    name: partial?.name ?? '',
    brandType: partial?.brandType,
    qty,
    unit: partial?.unit ?? 'pcs',
    unitPrice,
    subtotal: calcLineSubtotal(qty, unitPrice),
  };
}

export function normalizeServiceItem(raw: unknown, fallbackIdx = 0): ServiceLineItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = String(
    obj.name ?? obj.nama ?? obj.item ?? obj.uraian ?? obj.sparepart ?? ''
  ).trim();
  if (!name) return null;

  const qtyRaw = Number(obj.qty ?? obj.jumlah ?? obj.quantity ?? 1);
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;

  const priceRaw = Number(
    obj.unitPrice ?? obj.unit_price ?? obj.harga_satuan ?? obj.harga ?? obj.price ?? 0
  );
  const unitPrice = Number.isFinite(priceRaw) && priceRaw >= 0 ? Math.round(priceRaw) : 0;

  const rawSub = Number(obj.subtotal ?? obj.sub_total ?? obj.total);
  const subtotal =
    unitPrice > 0
      ? calcLineSubtotal(qty, unitPrice)
      : Number.isFinite(rawSub) && rawSub >= 0
        ? Math.round(rawSub)
        : 0;

  const brandRaw = String(obj.brandType ?? obj.brand_type ?? obj.merk ?? obj.tipe ?? '').trim();
  const idRaw = String(obj.id ?? '').trim();

  return {
    id: idRaw || createServiceItemId(`ITM${fallbackIdx + 1}`),
    name,
    brandType: brandRaw || undefined,
    qty,
    unit: normalizeServiceItemUnit(obj.unit ?? obj.satuan),
    unitPrice,
    subtotal,
  };
}

export function normalizeServiceItems(raw: unknown): ServiceLineItem[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return normalizeServiceItems(parsed);
      } catch {
        return parseServiceItemsFromExcel(trimmed);
      }
    }
    return parseServiceItemsFromExcel(trimmed);
  }
  if (!Array.isArray(raw)) return [];
  const result: ServiceLineItem[] = [];
  raw.forEach((entry, idx) => {
    const normalized = normalizeServiceItem(entry, idx);
    if (normalized) result.push(normalized);
  });
  return result;
}

export function sumServiceItems(items?: ServiceLineItem[]): number {
  if (!items || items.length === 0) return 0;
  return items.reduce((sum, item) => sum + (Number.isFinite(item.subtotal) ? item.subtotal : 0), 0);
}

export function sumServiceItemQty(items?: ServiceLineItem[]): number {
  if (!items || items.length === 0) return 0;
  return items.reduce((sum, item) => sum + (Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 0), 0);
}

export function summarizeServiceItemsCount(items?: ServiceLineItem[]): string {
  const count = items?.length ?? 0;
  if (count <= 0) return '';
  return `${count} item sparepart/jasa`;
}

export function buildWorkDescriptionFromItems(items?: ServiceLineItem[]): string {
  if (!items || items.length === 0) return '';
  return items
    .filter((i) => i.name.trim())
    .map((i) => `${i.name.trim()} (${i.qty} ${i.unit})`)
    .join(', ');
}

export function buildBrandSummaryFromItems(items?: ServiceLineItem[]): string | undefined {
  if (!items || items.length === 0) return undefined;
  const brands = Array.from(
    new Set(items.map((i) => i.brandType?.trim()).filter((b): b is string => Boolean(b)))
  );
  return brands.length > 0 ? brands.join(', ') : undefined;
}

export function getServiceItemsSearchText(items?: ServiceLineItem[]): string {
  if (!items || items.length === 0) return '';
  return items
    .map((i) => `${i.name} ${i.brandType ?? ''} ${i.unit}`)
    .join(' ')
    .toLowerCase();
}

/**
 * Formats multi-item details in a human-readable, re-importable string:
 * "Oli Mesin [TMO 5W-30] x4 liter @150000; Filter Oli [Toyota Genuine] x1 pcs @85000"
 */
export function formatServiceItemsForExcel(items?: ServiceLineItem[]): string {
  if (!items || items.length === 0) return '';
  return items
    .map((item) => {
      const brandPart = item.brandType?.trim() ? ` [${item.brandType.trim()}]` : '';
      return `${item.name.trim()}${brandPart} x${item.qty} ${item.unit} @${Math.round(item.unitPrice)}`;
    })
    .join('; ');
}

function parseCleanPrice(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

/**
 * Parses multi-item details from Excel/CSV cell.
 * Supports:
 * 1) JSON array: [{"name":"Oli","brandType":"TMO","qty":4,"unit":"liter","unitPrice":150000}]
 * 2) Delimited shorthand separated by `;` or newline:
 *    "Oli Mesin [TMO 5W-30] x4 liter @150000; Filter Oli x1 pcs @85000"
 */
export function parseServiceItemsFromExcel(raw: string): ServiceLineItem[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];

  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item, idx) => normalizeServiceItem(item, idx))
          .filter((i): i is ServiceLineItem => i !== null);
      }
    } catch {
      // fall through to text parsing
    }
  }

  const segments = text
    .split(/[;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: ServiceLineItem[] = [];
  segments.forEach((seg, idx) => {
    // Pattern: Nama [Merk/Tipe] xQty Satuan @Harga (=Subtotal optional)
    const cleanSeg = seg.replace(/\s*=\s*(?:rp\.?\s*)?[\d.,]+\s*$/i, '').trim();
    const priceMatch = cleanSeg.match(/@\s*(?:rp\.?\s*)?([\d.,]+)/i);
    const unitPrice = priceMatch ? parseCleanPrice(priceMatch[1]) : 0;
    const withoutPrice = priceMatch
      ? cleanSeg.slice(0, priceMatch.index).trim()
      : cleanSeg;

    const qtyMatch = withoutPrice.match(/\bx\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)?\s*$/i);
    const qty = qtyMatch ? Number(qtyMatch[1].replace(',', '.')) || 1 : 1;
    const unit = normalizeServiceItemUnit(qtyMatch?.[2]);
    const withoutQty = qtyMatch
      ? withoutPrice.slice(0, qtyMatch.index).trim()
      : withoutPrice;

    const brandMatch = withoutQty.match(/\[([^\]]+)\]/);
    const brandType = brandMatch ? brandMatch[1].trim() : undefined;
    const name = withoutQty.replace(/\[[^\]]*\]/g, '').trim();

    if (!name) return;
    items.push({
      id: createServiceItemId(`IMPITM${idx + 1}`),
      name,
      brandType: brandType || undefined,
      qty: qty > 0 ? qty : 1,
      unit,
      unitPrice,
      subtotal: calcLineSubtotal(qty > 0 ? qty : 1, unitPrice),
    });
  });

  return items;
}
