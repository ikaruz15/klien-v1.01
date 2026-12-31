import { Fragment, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type { FleetLog, ServiceDocumentStatus } from '../../types/hrga';
import { formatDateId, formatNumberId, formatRupiah } from '../../utils/format';
import { isAdminOrDev, isDeveloper } from '../../utils/permissions';
import { getServiceItemsSearchText } from '../../utils/serviceItems';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ServiceItemsBreakdown } from './ServiceItemsBreakdown';
import { ServiceLogEditModal } from './ServiceLogEditModal';

interface ServiceHistoryPpPanelProps {
  onOpenControlCard: (vehicleId: string, mode: 'general' | 'service') => void;
  onOpenAddForm: () => void;
}

export function ServiceHistoryPpPanel({
  onOpenControlCard,
  onOpenAddForm,
}: ServiceHistoryPpPanelProps) {
  const { db, role, updateFleetLogDocumentStatus, deleteFleetLog } = useHrga();
  const canApprove = isAdminOrDev(role);
  const isDev = isDeveloper(role);

  const [searchQuery, setSearchQuery] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState<'all' | ServiceDocumentStatus>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(() => new Set());
  const [editingLog, setEditingLog] = useState<FleetLog | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    log: FleetLog;
    unitLabel: string;
    workLabel: string;
  } | null>(null);

  function handleOpenEdit(log: FleetLog) {
    if (!isDeveloper(role)) return;
    setEditingLog(log);
  }

  function handleOpenDelete(log: FleetLog, unitLabel: string, workLabel: string) {
    if (!isDeveloper(role)) return;
    setDeleteTarget({ log, unitLabel, workLabel });
  }

  function toggleRowExpand(id: string) {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const vehMap = useMemo(() => new Map(db.vehicles.map((v) => [v.id, v])), [db.vehicles]);

  const enrichedLogs = useMemo(
    () =>
      db.fleetLogs.map((l) => {
        const v = vehMap.get(l.vehicleId);
        const docStatus: ServiceDocumentStatus =
          l.documentStatus ??
          (l.status === 'Selesai / Disetujui' ? 'Selesai (PP & History)' : 'PP Rencana');
        return {
          ...l,
          resolvedUnitCode: l.unitCode || v?.unitCode || '-',
          resolvedPlate: l.plateNumber || v?.plateNumber || '-',
          resolvedWork: l.workDescription || l.notes || '-',
          resolvedDocStatus: docStatus,
        };
      }),
    [db.fleetLogs, vehMap]
  );

  const availableYears = useMemo(() => {
    const s = new Set<string>();
    enrichedLogs.forEach((l) => {
      if (l.date.length >= 4) s.add(l.date.slice(0, 4));
    });
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [enrichedLogs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedLogs
      .filter((l) => {
        if (docStatusFilter !== 'all' && l.resolvedDocStatus !== docStatusFilter) return false;
        if (yearFilter !== 'all' && !l.date.startsWith(yearFilter)) return false;
        if (q) {
          const hay = `${l.resolvedUnitCode} ${l.resolvedPlate} ${l.resolvedWork} ${l.partBrandType ?? ''} ${getServiceItemsSearchText(l.serviceItems)} ${l.workshop} ${l.recordType} ${l.resolvedDocStatus}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [enrichedLogs, searchQuery, docStatusFilter, yearFilter]);

  const plannedTotal = useMemo(
    () =>
      filtered
        .filter((l) => l.resolvedDocStatus === 'PP Rencana')
        .reduce((s, l) => s + l.cost, 0),
    [filtered]
  );
  const completedTotal = useMemo(
    () =>
      filtered
        .filter((l) => l.resolvedDocStatus === 'Selesai (PP & History)')
        .reduce((s, l) => s + l.cost, 0),
    [filtered]
  );

  return (
    <div className="space-y-4">
      {/* Summary & Filters */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-xs text-emerald-800">Total Selesai (PP &amp; History)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-950">
              {formatRupiah(completedTotal)}
            </p>
          </div>
          <div className="h-8 w-px bg-slate-200 hidden sm:block" />
          <div>
            <p className="text-xs text-amber-800">Estimasi PP Rencana</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-950">
              {formatRupiah(plannedTotal)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ID unit, part, bengkel..."
              className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>
          <select
            value={docStatusFilter}
            onChange={(e) => setDocStatusFilter(e.target.value as 'all' | ServiceDocumentStatus)}
            className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
            aria-label="Filter status dokumen"
          >
            <option value="all">Semua Status Dokumen</option>
            <option value="PP Rencana">PP Rencana</option>
            <option value="Selesai (PP & History)">Selesai (PP &amp; History)</option>
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
            aria-label="Filter tahun"
          >
            <option value="all">Semua Tahun</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onOpenAddForm}
            className="h-9 px-3.5 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Input Servis / PP
          </button>
        </div>
      </div>

      {/* Table / Cards */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada riwayat servis atau PP yang cocok dengan filter.
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">ID Unit</th>
                    <th className="py-3 px-4">Nopol Aktif</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4 text-right">KM</th>
                    <th className="py-3 px-4">Uraian Pekerjaan / Sparepart</th>
                    <th className="py-3 px-4 text-center">Qty</th>
                    <th className="py-3 px-4">Merk / Tipe</th>
                    <th className="py-3 px-4 text-right">Biaya (Rp)</th>
                    <th className="py-3 px-4">Bengkel / Vendor</th>
                    <th className="py-3 px-4">Status Dokumen</th>
                    {(canApprove || isDev) && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((item) => {
                    const hasItems = Boolean(item.serviceItems && item.serviceItems.length > 0);
                    const isExpanded = expandedRowIds.has(item.id);
                    return (
                      <Fragment key={item.id}>
                        <tr className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenControlCard(item.vehicleId, 'service')}
                              className="inline-flex items-center px-2 py-0.5 rounded bg-slate-900 hover:bg-blue-800 text-white font-mono text-[11px] font-semibold cursor-pointer"
                              title="Buka Control Card History Servis"
                            >
                              {item.resolvedUnitCode}
                            </button>
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {item.resolvedPlate}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatDateId(item.date)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatNumberId(item.odometerKm)}
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <p className="font-medium text-slate-900">{item.resolvedWork}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="text-[11px] text-slate-500">{item.recordType}</span>
                              {hasItems && (
                                <button
                                  type="button"
                                  onClick={() => toggleRowExpand(item.id)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50/70 hover:bg-blue-50 text-blue-900 text-[10px] font-medium cursor-pointer"
                                  aria-expanded={isExpanded}
                                >
                                  <Package className="w-3 h-3" />
                                  {item.serviceItems!.length} item sparepart/jasa
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center font-mono tabular-nums text-slate-700">
                            {item.qty ?? 1}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{item.partBrandType || '-'}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatRupiah(item.cost)}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{item.workshop}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${
                                item.resolvedDocStatus === 'Selesai (PP & History)'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 text-amber-900 border-amber-200'
                              }`}
                            >
                              {item.resolvedDocStatus}
                            </span>
                          </td>
                          {(canApprove || isDev) && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {canApprove &&
                                  (item.resolvedDocStatus === 'PP Rencana' ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFleetLogDocumentStatus(
                                          item.id,
                                          'Selesai (PP & History)'
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      Selesaikan
                                    </button>
                                  ) : (
                                    !isDev && <span className="text-[11px] text-slate-400">Final</span>
                                  ))}
                                {isDev && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEdit(item)}
                                      title={`Edit transaksi servis ${item.id}`}
                                      aria-label={`Edit transaksi servis ${item.id}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-[11px] font-medium cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenDelete(
                                          item,
                                          `${item.resolvedUnitCode} · ${item.resolvedPlate}`,
                                          item.resolvedWork
                                        )
                                      }
                                      title={`Hapus transaksi servis ${item.id}`}
                                      aria-label={`Hapus transaksi servis ${item.id}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-medium cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Hapus
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                        {hasItems && isExpanded && (
                          <tr className="bg-slate-50/60">
                            <td colSpan={canApprove || isDev ? 11 : 10} className="py-3 px-6">
                              <ServiceItemsBreakdown
                                items={item.serviceItems!}
                                additionalCost={item.additionalCost}
                                useManualTotal={item.useManualTotal}
                                totalCost={item.cost}
                                defaultExpanded
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="lg:hidden divide-y divide-slate-200">
              {filtered.map((item) => (
                <div key={item.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenControlCard(item.vehicleId, 'service')}
                          className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-semibold"
                        >
                          {item.resolvedUnitCode}
                        </button>
                        <span className="font-mono font-bold text-slate-900">
                          {item.resolvedPlate}
                        </span>
                      </div>
                      <p className="text-slate-500 font-mono tabular-nums mt-0.5">
                        {formatDateId(item.date)} · {formatNumberId(item.odometerKm)} km
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${
                        item.resolvedDocStatus === 'Selesai (PP & History)'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-900 border-amber-200'
                      }`}
                    >
                      {item.resolvedDocStatus}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">{item.resolvedWork}</p>
                  <p className="text-slate-600">
                    {item.workshop} · Qty: {item.qty ?? 1}
                    {item.partBrandType ? ` · ${item.partBrandType}` : ''}
                  </p>
                  {item.serviceItems && item.serviceItems.length > 0 && (
                    <ServiceItemsBreakdown
                      items={item.serviceItems}
                      additionalCost={item.additionalCost}
                      useManualTotal={item.useManualTotal}
                      totalCost={item.cost}
                    />
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                      {formatRupiah(item.cost)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canApprove && item.resolvedDocStatus === 'PP Rencana' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateFleetLogDocumentStatus(item.id, 'Selesai (PP & History)')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-medium cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Tandai Selesai
                        </button>
                      )}
                      {isDev && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-[11px] font-medium cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenDelete(
                                item,
                                `${item.resolvedUnitCode} · ${item.resolvedPlate}`,
                                item.resolvedWork
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-medium cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {isDev && (
        <ServiceLogEditModal
          log={editingLog}
          onClose={() => setEditingLog(null)}
        />
      )}

      {isDev && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Hapus Transaksi Servis?"
          description="Transaksi ini akan dihapus permanen dari riwayat servis, cache lokal, dan database public.fleet_logs. Rekap biaya unit akan otomatis diperbarui."
          confirmLabel="Ya, Hapus Permanen"
          cancelLabel="Batal"
          tone="danger"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            if (deleteTarget && isDeveloper(role)) {
              deleteFleetLog(deleteTarget.log.id);
            }
            setDeleteTarget(null);
          }}
        >
          {deleteTarget && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Tanggal</span>
                <span className="font-mono font-medium text-slate-900">
                  {formatDateId(deleteTarget.log.date)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Unit</span>
                <span className="font-mono font-semibold text-slate-900 text-right">
                  {deleteTarget.unitLabel}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Uraian</span>
                <span className="text-slate-800 text-right truncate max-w-[220px]">
                  {deleteTarget.workLabel}
                </span>
              </div>
              <div className="flex justify-between gap-3 pt-1.5 border-t border-slate-200">
                <span className="font-medium text-slate-700">Total Biaya</span>
                <span className="font-mono tabular-nums font-bold text-red-700">
                  {formatRupiah(deleteTarget.log.cost)}
                </span>
              </div>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
