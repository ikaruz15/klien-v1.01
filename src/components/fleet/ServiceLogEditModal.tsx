import { useEffect, useMemo, useState } from 'react';
import { Save, Wrench, X } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type {
  FleetLog,
  FleetRecordType,
  ServiceDocumentStatus,
  ServiceLineItem,
  TicketStatus,
} from '../../types/hrga';
import { isDeveloper } from '../../utils/permissions';
import {
  buildBrandSummaryFromItems,
  buildWorkDescriptionFromItems,
  calcLineSubtotal,
  createServiceItemId,
  sumServiceItemQty,
  sumServiceItems,
} from '../../utils/serviceItems';
import { ImageUploadField } from '../ui/ImageUploadField';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ServiceItemsEditor } from './ServiceItemsEditor';

const SERVICE_RECORD_TYPES: FleetRecordType[] = [
  'Servis Berkala',
  'Perbaikan',
  'Ganti Suku Cadang',
  'Pajak / STNK',
];

interface ServiceLogEditModalProps {
  log: FleetLog | null;
  onClose: () => void;
  onSaved?: (updated: FleetLog) => void;
}

/**
 * Developer-only modal to edit an existing service transaction in public.fleet_logs,
 * including multi-item sparepart/jasa rows (service_items), additional_cost, and use_manual_total.
 */
export function ServiceLogEditModal({ log, onClose, onSaved }: ServiceLogEditModalProps) {
  const { db, role, updateFleetLog, notify } = useHrga();
  const isDev = isDeveloper(role);

  const [vehicleId, setVehicleId] = useState('');
  const [date, setDate] = useState('');
  const [recordType, setRecordType] = useState<FleetRecordType>('Servis Berkala');
  const [workshop, setWorkshop] = useState('');
  const [odometerKm, setOdometerKm] = useState(0);
  const [workDescription, setWorkDescription] = useState('');
  const [partBrandType, setPartBrandType] = useState('');
  const [qty, setQty] = useState(1);
  const [documentStatus, setDocumentStatus] = useState<ServiceDocumentStatus>('PP Rencana');
  const [notes, setNotes] = useState('');
  const [serviceItems, setServiceItems] = useState<ServiceLineItem[]>([]);
  const [additionalCost, setAdditionalCost] = useState(0);
  const [useManualTotal, setUseManualTotal] = useState(false);
  const [manualTotal, setManualTotal] = useState(0);
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [photoName, setPhotoName] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!log) return;
    setVehicleId(log.vehicleId);
    setDate(log.date);
    setRecordType(log.recordType === 'Inspeksi Rutin' ? 'Servis Berkala' : log.recordType);
    setWorkshop(log.workshop || '');
    setOdometerKm(Number(log.odometerKm) || 0);
    setWorkDescription(log.workDescription || '');
    setPartBrandType(log.partBrandType || '');
    setQty(Number(log.qty) || 1);
    setDocumentStatus(
      log.documentStatus ??
        (log.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana')
    );
    setNotes(log.notes || '');
    const clonedItems: ServiceLineItem[] = (log.serviceItems ?? []).map((item) => {
      const q = Number(item.qty) > 0 ? Number(item.qty) : 1;
      const p = Number(item.unitPrice) >= 0 ? Math.round(Number(item.unitPrice)) : 0;
      return {
        ...item,
        id: item.id?.trim() || createServiceItemId('ITM'),
        qty: q,
        unitPrice: p,
        subtotal: calcLineSubtotal(q, p),
      };
    });
    setServiceItems(clonedItems);
    setAdditionalCost(Number(log.additionalCost) || 0);
    const shouldUseManual =
      Boolean(log.useManualTotal) || (clonedItems.length === 0 && Number(log.cost) > 0);
    setUseManualTotal(shouldUseManual);
    setManualTotal(Math.max(0, Math.round(Number(log.cost) || 0)));
    setPhotoUrl(log.photoDataUrl);
    setPhotoName(log.photoName);
  }, [log]);

  useEffect(() => {
    if (!log) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [log, onClose]);

  const vehicleOptions = useMemo(
    () =>
      db.vehicles.map((v) => ({
        value: v.id,
        label: `${v.unitCode} · ${v.plateNumber}`,
        subtitle: v.brandModel,
        keywords: `${v.oldPlateNumber ?? ''} ${v.type} ${v.assignedUnit}`,
      })),
    [db.vehicles]
  );

  // Strict Developer-only guard
  if (!log || !isDev) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isDeveloper(role)) {
      notify('error', 'Akses ditolak', 'Hanya role Developer yang dapat mengedit transaksi servis.');
      return;
    }
    if (!vehicleId) {
      notify('error', 'Validasi gagal', 'Pilih unit kendaraan terlebih dahulu.');
      return;
    }
    if (!date) {
      notify('error', 'Validasi gagal', 'Tanggal transaksi servis wajib diisi.');
      return;
    }

    const targetVeh = db.vehicles.find((v) => v.id === vehicleId);
    const cleanItems = serviceItems
      .filter((it) => it.name.trim().length > 0)
      .map((it) => {
        const q = Number(it.qty) > 0 ? Number(it.qty) : 1;
        const p = Number(it.unitPrice) >= 0 ? Math.round(Number(it.unitPrice)) : 0;
        return {
          ...it,
          name: it.name.trim(),
          brandType: it.brandType?.trim() || undefined,
          qty: q,
          unitPrice: p,
          subtotal: calcLineSubtotal(q, p),
        };
      });
    const hasItems = cleanItems.length > 0;
    const itemsSubtotal = sumServiceItems(cleanItems);
    const autoGrandTotal = Math.max(0, itemsSubtotal + (Number(additionalCost) || 0));
    const effectiveCost = useManualTotal
      ? Math.max(0, Math.round(Number(manualTotal) || 0))
      : hasItems
        ? autoGrandTotal
        : Math.max(0, Math.round(Number(manualTotal) || 0));

    const effectiveWorkDesc =
      workDescription.trim() ||
      (hasItems ? buildWorkDescriptionFromItems(cleanItems) : '') ||
      notes.trim() ||
      '-';
    const effectiveQty = hasItems
      ? sumServiceItemQty(cleanItems) || cleanItems.length
      : Math.max(1, Number(qty) || 1);
    const effectiveBrand =
      partBrandType.trim() || (hasItems ? buildBrandSummaryFromItems(cleanItems) : undefined);

    const nextStatus: TicketStatus =
      documentStatus === 'Selesai (PP & History)' ? 'Selesai / Disetujui' : 'Menunggu Verifikasi';

    const updated: FleetLog = {
      ...log!,
      vehicleId,
      unitCode: targetVeh?.unitCode ?? log!.unitCode,
      plateNumber: targetVeh?.plateNumber ?? log!.plateNumber,
      date,
      recordType,
      workshop: workshop.trim() || 'Internal Pool HRGA',
      odometerKm: Math.max(0, Number(odometerKm) || 0),
      workDescription: effectiveWorkDesc,
      qty: effectiveQty,
      partBrandType: effectiveBrand,
      serviceItems: hasItems ? cleanItems : undefined,
      additionalCost: additionalCost !== 0 ? Math.round(additionalCost) : undefined,
      useManualTotal: useManualTotal || undefined,
      documentStatus,
      status: nextStatus,
      cost: effectiveCost,
      notes: notes.trim() || effectiveWorkDesc,
      photoDataUrl: photoUrl,
      photoName: photoName,
    };

    const ok = updateFleetLog(updated);
    if (ok) {
      onSaved?.(updated);
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit Transaksi Servis ${log.id}`}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[94vh] bg-white border border-slate-200 rounded-md flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-white shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-800 shrink-0">
              <Wrench className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Edit Transaksi Servis{' '}
                <span className="font-mono text-xs font-semibold text-slate-500">({log.id})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Khusus role Developer · Perubahan akan memperbarui data{' '}
                <span className="font-mono">public.fleet_logs</span> dan rekap biaya unit.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
            aria-label="Tutup form edit servis"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Unit Kendaraan *
              </label>
              <SearchableSelect
                value={vehicleId}
                onChange={setVehicleId}
                options={vehicleOptions}
                placeholder="Pilih unit..."
                searchPlaceholder="Cari ID unit, nopol, merk..."
                ariaLabel="Unit Kendaraan"
              />
            </div>

            <div>
              <label
                htmlFor="edit-srv-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Tanggal Servis *
              </label>
              <input
                id="edit-srv-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="edit-srv-type"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Jenis Transaksi
              </label>
              <select
                id="edit-srv-type"
                value={recordType}
                onChange={(e) => setRecordType(e.target.value as FleetRecordType)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              >
                {SERVICE_RECORD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-srv-workshop"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Bengkel / Vendor
              </label>
              <input
                id="edit-srv-workshop"
                type="text"
                value={workshop}
                onChange={(e) => setWorkshop(e.target.value)}
                placeholder="Nama bengkel / vendor"
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="edit-srv-km"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Odometer (KM)
              </label>
              <input
                id="edit-srv-km"
                type="number"
                min={0}
                value={odometerKm}
                onChange={(e) => setOdometerKm(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="edit-srv-doc-status"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Status Dokumen PP
              </label>
              <select
                id="edit-srv-doc-status"
                value={documentStatus}
                onChange={(e) => setDocumentStatus(e.target.value as ServiceDocumentStatus)}
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              >
                <option value="PP Rencana">PP Rencana (Estimasi)</option>
                <option value="Selesai (PP & History)">
                  Selesai (PP &amp; History) — Final / Terverifikasi
                </option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="edit-srv-work"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Uraian Pekerjaan / Ringkasan
              </label>
              <input
                id="edit-srv-work"
                type="text"
                value={workDescription}
                onChange={(e) => setWorkDescription(e.target.value)}
                placeholder="Kosongkan untuk otomatis dari daftar item sparepart/jasa"
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="edit-srv-brand"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Merk / Tipe (Ringkasan)
              </label>
              <input
                id="edit-srv-brand"
                type="text"
                value={partBrandType}
                onChange={(e) => setPartBrandType(e.target.value)}
                placeholder="Opsional"
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>
          </div>

          <ServiceItemsEditor
            items={serviceItems}
            onChange={setServiceItems}
            additionalCost={additionalCost}
            onAdditionalCostChange={setAdditionalCost}
            useManualTotal={useManualTotal}
            onUseManualTotalChange={setUseManualTotal}
            manualTotal={manualTotal}
            onManualTotalChange={setManualTotal}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-srv-notes"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Catatan Tambahan
              </label>
              <textarea
                id="edit-srv-notes"
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan pengerjaan, garansi, atau koreksi audit..."
                className="w-full px-3 py-2.5 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
              />
            </div>
            <ImageUploadField
              label="Foto Nota / Bukti Servis"
              value={photoUrl}
              fileName={photoName}
              onChange={(url, name) => {
                setPhotoUrl(url);
                setPhotoName(name);
              }}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Simpan Perubahan
          </button>
        </div>
      </form>
    </div>
  );
}
