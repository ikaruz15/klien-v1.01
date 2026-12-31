import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Plus, Trash2, Wrench } from 'lucide-react';
import type { ServiceItemUnit, ServiceLineItem } from '../../types/hrga';
import { formatRupiah } from '../../utils/format';
import {
  SERVICE_ITEM_UNITS,
  SERVICE_ITEM_UNIT_LABELS,
  calcLineSubtotal,
  createEmptyServiceItem,
  sumServiceItems,
} from '../../utils/serviceItems';
import { CurrencyInput } from '../ui/CurrencyInput';

interface ServiceItemsEditorProps {
  items: ServiceLineItem[];
  onChange: (items: ServiceLineItem[]) => void;
  additionalCost: number;
  onAdditionalCostChange: (val: number) => void;
  useManualTotal: boolean;
  onUseManualTotalChange: (val: boolean) => void;
  manualTotal: number;
  onManualTotalChange: (val: number) => void;
}

export function ServiceItemsEditor({
  items,
  onChange,
  additionalCost,
  onAdditionalCostChange,
  useManualTotal,
  onUseManualTotalChange,
  manualTotal,
  onManualTotalChange,
}: ServiceItemsEditorProps) {
  const [viewOrder, setViewOrder] = useState<'newest_first' | 'nota_order'>('newest_first');
  const [latestAddedId, setLatestAddedId] = useState<string | null>(null);
  const pendingFocusIdRef = useRef<string | null>(null);
  const desktopNameRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const mobileNameRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());

  const itemsSubtotal = sumServiceItems(items);
  const autoGrandTotal = Math.max(0, itemsSubtotal + (Number(additionalCost) || 0));
  const displayedGrandTotal = useManualTotal ? Math.max(0, manualTotal) : autoGrandTotal;

  const displayedItems = useMemo(
    () => (viewOrder === 'nota_order' ? [...items].reverse() : items),
    [items, viewOrder]
  );

  // Clear latestAddedId highlight if that row is deleted
  useEffect(() => {
    if (latestAddedId && !items.some((i) => i.id === latestAddedId)) {
      setLatestAddedId(null);
    }
  }, [items, latestAddedId]);

  // Auto-focus the newly added item's "Nama Sparepart / Pekerjaan" input on desktop or mobile
  useEffect(() => {
    const targetId = pendingFocusIdRef.current;
    if (!targetId) return;
    if (!items.some((row) => row.id === targetId)) return;

    const rafId = window.requestAnimationFrame(() => {
      const isDesktop =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(min-width: 1024px)').matches
          : window.innerWidth >= 1024;
      const inputEl = isDesktop
        ? desktopNameRefs.current.get(targetId)
        : mobileNameRefs.current.get(targetId);

      if (inputEl) {
        inputEl.focus({ preventScroll: true });
        inputEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      pendingFocusIdRef.current = null;
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [items, viewOrder]);

  function handleAddRow() {
    const newItem = createEmptyServiceItem();
    pendingFocusIdRef.current = newItem.id;
    setLatestAddedId(newItem.id);
    // Guarantee the newly added item appears right at the top under the header
    if (viewOrder !== 'newest_first') {
      setViewOrder('newest_first');
    }
    onChange([newItem, ...items]);
  }

  function handleRemoveRow(id: string) {
    desktopNameRefs.current.delete(id);
    mobileNameRefs.current.delete(id);
    if (latestAddedId === id) {
      setLatestAddedId(null);
    }
    onChange(items.filter((row) => row.id !== id));
  }

  function handleUpdateRow(id: string, patch: Partial<ServiceLineItem>) {
    onChange(
      items.map((row) => {
        if (row.id !== id) return row;
        const nextQty = patch.qty !== undefined ? patch.qty : row.qty;
        const nextPrice = patch.unitPrice !== undefined ? patch.unitPrice : row.unitPrice;
        return {
          ...row,
          ...patch,
          subtotal: calcLineSubtotal(nextQty, nextPrice),
        };
      })
    );
  }

  return (
    <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Wrench className="w-4 h-4 text-slate-600 shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Rincian Item Sparepart &amp; Jasa
            </h3>
            <p className="text-[11px] text-slate-500">
              Tambahkan beberapa item dalam satu transaksi servis untuk menghitung total otomatis.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {items.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setViewOrder((prev) => (prev === 'newest_first' ? 'nota_order' : 'newest_first'))
              }
              title="Ubah urutan tampilan daftar item (tidak mengubah data tersimpan atau total)"
              className="h-8 px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpDown className="w-3 h-3 shrink-0" />
              {viewOrder === 'newest_first'
                ? 'Urutan: Terbaru di atas'
                : 'Urutan: Urutan nota'}
            </button>
          )}
          <button
            type="button"
            onClick={handleAddRow}
            className="h-8 px-3 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Item Sparepart/Jasa
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="p-5 text-center space-y-2">
          <p className="text-xs text-slate-500">
            Belum ada rincian item. Anda bisa klik <strong>+ Tambah Item Sparepart/Jasa</strong>{' '}
            untuk input per item, atau gunakan input total manual bila nota bersifat gelondongan.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table view */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-slate-50/60 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2 px-3 text-left w-8">#</th>
                  <th className="py-2 px-2 text-left min-w-[180px]">Nama Sparepart / Pekerjaan</th>
                  <th className="py-2 px-2 text-left min-w-[125px]">Merk / Tipe</th>
                  <th className="py-2 px-2 text-right w-20">Qty</th>
                  <th className="py-2 px-2 text-left w-24">Satuan</th>
                  <th className="py-2 px-2 text-right min-w-[140px]">Harga Satuan (Rp)</th>
                  <th className="py-2 px-3 text-right min-w-[120px]">Subtotal</th>
                  <th className="py-2 px-2 text-center w-10" aria-label="Hapus baris" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedItems.map((item, idx) => {
                  const isNewest = item.id === latestAddedId;
                  return (
                  <tr
                    key={item.id}
                    className={`align-top transition-colors ${
                      isNewest ? 'bg-blue-50/40 hover:bg-blue-50/60' : 'hover:bg-slate-50/40'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-0.5">
                        <span>{idx + 1}</span>
                        {isNewest && (
                          <span className="inline-flex px-1 py-0.5 rounded bg-blue-100 text-blue-800 text-[9px] font-sans font-semibold leading-none">
                            Baru
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        ref={(el) => {
                          if (el) desktopNameRefs.current.set(item.id, el);
                          else desktopNameRefs.current.delete(item.id);
                        }}
                        type="text"
                        value={item.name}
                        onChange={(e) => handleUpdateRow(item.id, { name: e.target.value })}
                        placeholder="Mis. Oli Mesin / Jasa Servis"
                        className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={item.brandType ?? ''}
                        onChange={(e) => handleUpdateRow(item.id, { brandType: e.target.value })}
                        placeholder="Opsional"
                        className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={0.1}
                        step="any"
                        value={item.qty}
                        onChange={(e) =>
                          handleUpdateRow(item.id, {
                            qty: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs text-right font-mono tabular-nums text-slate-900"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={item.unit}
                        onChange={(e) =>
                          handleUpdateRow(item.id, {
                            unit: e.target.value as ServiceItemUnit,
                          })
                        }
                        className="w-full h-9 px-2 rounded border border-slate-300 bg-white text-xs text-slate-900"
                      >
                        {SERVICE_ITEM_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {SERVICE_ITEM_UNIT_LABELS[u]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <CurrencyInput
                        value={item.unitPrice}
                        onChange={(val) => handleUpdateRow(item.id, { unitPrice: val })}
                        placeholder="0"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatRupiah(item.subtotal)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(item.id)}
                        className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        title="Hapus item"
                        aria-label={`Hapus item ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile / Tablet card list */}
          <div className="lg:hidden divide-y divide-slate-200">
            {displayedItems.map((item, idx) => {
              const isNewest = item.id === latestAddedId;
              return (
              <div
                key={item.id}
                className={`p-3.5 space-y-2.5 transition-colors ${
                  isNewest ? 'bg-blue-50/40' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Item #{idx + 1}
                    </span>
                    {isNewest && (
                      <span className="inline-flex px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold leading-none">
                        Item Baru
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(item.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus
                  </button>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Nama Sparepart / Pekerjaan *
                  </label>
                  <input
                    ref={(el) => {
                      if (el) mobileNameRefs.current.set(item.id, el);
                      else mobileNameRefs.current.delete(item.id);
                    }}
                    type="text"
                    value={item.name}
                    onChange={(e) => handleUpdateRow(item.id, { name: e.target.value })}
                    placeholder="Mis. Oli Mesin / Filter Oli / Jasa Servis"
                    className="w-full h-10 px-3 rounded border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Merk / Tipe (Opsional)
                  </label>
                  <input
                    type="text"
                    value={item.brandType ?? ''}
                    onChange={(e) => handleUpdateRow(item.id, { brandType: e.target.value })}
                    placeholder="Mis. TMO 5W-30 / Akebono"
                    className="w-full h-10 px-3 rounded border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Qty</label>
                    <input
                      type="number"
                      min={0.1}
                      step="any"
                      value={item.qty}
                      onChange={(e) =>
                        handleUpdateRow(item.id, {
                          qty: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full h-10 px-3 rounded border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Satuan</label>
                    <select
                      value={item.unit}
                      onChange={(e) =>
                        handleUpdateRow(item.id, {
                          unit: e.target.value as ServiceItemUnit,
                        })
                      }
                      className="w-full h-10 px-2.5 rounded border border-slate-300 bg-white text-sm text-slate-900"
                    >
                      {SERVICE_ITEM_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {SERVICE_ITEM_UNIT_LABELS[u]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Harga Satuan (Rp)
                    </label>
                    <CurrencyInput
                      value={item.unitPrice}
                      onChange={(val) => handleUpdateRow(item.id, { unitPrice: val })}
                      placeholder="0"
                    />
                  </div>
                  <div className="text-right pb-2">
                    <p className="text-[11px] text-slate-500">Subtotal</p>
                    <p className="text-sm font-mono tabular-nums font-bold text-slate-900">
                      {formatRupiah(item.subtotal)}
                    </p>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </>
      )}

      {/* Summary & Adjustment Footer */}
      <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useManualTotal}
                onChange={(e) => {
                  const checked = e.target.checked;
                  onUseManualTotalChange(checked);
                  if (checked && manualTotal === 0 && autoGrandTotal > 0) {
                    onManualTotalChange(autoGrandTotal);
                  }
                }}
                className="w-4 h-4 accent-blue-800"
              />
              <span>Input total manual (nota gelondongan)</span>
            </label>

            {!useManualTotal ? (
              <div>
                <label
                  htmlFor="service-additional-cost"
                  className="block text-[11px] text-slate-600 mb-1"
                >
                  Biaya Tambahan (+) / Diskon (-) dalam Rupiah
                </label>
                <input
                  id="service-additional-cost"
                  type="number"
                  step={1000}
                  value={additionalCost}
                  onChange={(e) => onAdditionalCostChange(Math.round(Number(e.target.value) || 0))}
                  placeholder="0 (contoh: -50000 untuk diskon)"
                  className="w-full sm:max-w-[260px] h-9 px-3 rounded border border-slate-300 bg-white text-xs font-mono tabular-nums text-slate-900"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="service-manual-total"
                  className="block text-[11px] text-slate-600 mb-1"
                >
                  Total Biaya Manual (Rupiah)
                </label>
                <div className="w-full sm:max-w-[260px]">
                  <CurrencyInput
                    id="service-manual-total"
                    value={manualTotal}
                    onChange={onManualTotalChange}
                    placeholder="0"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1 text-xs sm:text-right">
            {items.length > 0 && (
              <div className="flex sm:justify-end items-center justify-between gap-4 text-slate-600">
                <span>Subtotal {items.length} item</span>
                <span className="font-mono tabular-nums">{formatRupiah(itemsSubtotal)}</span>
              </div>
            )}
            {!useManualTotal && additionalCost !== 0 && (
              <div className="flex sm:justify-end items-center justify-between gap-4 text-slate-600">
                <span>{additionalCost >= 0 ? 'Biaya tambahan' : 'Diskon'}</span>
                <span
                  className={`font-mono tabular-nums ${
                    additionalCost < 0 ? 'text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  {additionalCost >= 0 ? '+' : '-'}
                  {formatRupiah(Math.abs(additionalCost))}
                </span>
              </div>
            )}
            <div className="flex sm:justify-end items-center justify-between gap-4 pt-1.5 border-t border-slate-200/80">
              <span className="font-semibold text-slate-900">
                Total Biaya Servis
                {useManualTotal ? (
                  <span className="ml-1 text-[10px] font-normal text-amber-800">(Manual)</span>
                ) : null}
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-blue-900">
                {formatRupiah(displayedGrandTotal)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
