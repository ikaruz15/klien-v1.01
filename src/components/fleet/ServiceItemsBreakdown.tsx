import { useState } from 'react';
import { ChevronDown, ChevronUp, Package } from 'lucide-react';
import type { ServiceLineItem } from '../../types/hrga';
import { formatNumberId, formatRupiah } from '../../utils/format';
import { sumServiceItems } from '../../utils/serviceItems';

interface ServiceItemsBreakdownProps {
  items: ServiceLineItem[];
  additionalCost?: number;
  useManualTotal?: boolean;
  totalCost?: number;
  defaultExpanded?: boolean;
  /** Keep breakdown visible in Print / Export PDF mode even when collapsed on screen */
  printAlwaysVisible?: boolean;
}

export function ServiceItemsBreakdown({
  items,
  additionalCost = 0,
  useManualTotal = false,
  totalCost,
  defaultExpanded = false,
  printAlwaysVisible = false,
}: ServiceItemsBreakdownProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (!items || items.length === 0) return null;

  const subtotal = sumServiceItems(items);
  const effectiveTotal = totalCost ?? Math.max(0, subtotal + additionalCost);

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-blue-200 bg-blue-50/70 hover:bg-blue-50 text-blue-900 text-[11px] font-medium cursor-pointer transition-colors print-hidden"
        aria-expanded={expanded}
      >
        <Package className="w-3.5 h-3.5 shrink-0" />
        <span>{items.length} item sparepart/jasa</span>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>

      <div
        className={
          expanded
            ? 'block'
            : printAlwaysVisible
              ? 'hidden print:block'
              : 'hidden'
        }
      >
        <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-50/40">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-1.5 px-2.5 text-left w-7">#</th>
                  <th className="py-1.5 px-2.5 text-left">Sparepart / Pekerjaan</th>
                  <th className="py-1.5 px-2.5 text-left">Merk / Tipe</th>
                  <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Qty</th>
                  <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Harga Satuan</th>
                  <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {items.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="py-1.5 px-2.5 font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-1.5 px-2.5 font-medium text-slate-900">{item.name}</td>
                    <td className="py-1.5 px-2.5 text-slate-600">{item.brandType || '-'}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatNumberId(item.qty)} {item.unit}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {item.unitPrice > 0 ? formatRupiah(item.unitPrice) : '-'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {item.subtotal > 0 ? formatRupiah(item.subtotal) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200">
                <tr>
                  <td colSpan={5} className="py-1.5 px-2.5 text-right text-slate-600">
                    Subtotal Item ({items.length} item)
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                    {formatRupiah(subtotal)}
                  </td>
                </tr>
                {!useManualTotal && additionalCost !== 0 && (
                  <tr>
                    <td colSpan={5} className="py-1 px-2.5 text-right text-slate-600">
                      {additionalCost >= 0 ? 'Biaya Tambahan' : 'Diskon'}
                    </td>
                    <td
                      className={`py-1 px-2.5 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        additionalCost < 0 ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      {additionalCost >= 0 ? '+' : '-'}
                      {formatRupiah(Math.abs(additionalCost))}
                    </td>
                  </tr>
                )}
                <tr className="border-t border-slate-200">
                  <td colSpan={5} className="py-1.5 px-2.5 text-right font-semibold text-slate-900">
                    Total Transaksi Servis
                    {useManualTotal ? (
                      <span className="ml-1 text-[10px] font-normal text-amber-800">(Manual)</span>
                    ) : null}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-blue-900 whitespace-nowrap">
                    {formatRupiah(effectiveTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
