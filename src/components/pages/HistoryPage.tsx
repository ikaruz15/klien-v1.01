import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileJson,
  Lock,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { hrgaService } from '../../services/hrgaService';
import type { TicketStatus } from '../../types/hrga';
import { formatDateId, formatRupiah, isRecordLocked } from '../../utils/format';
import { loadPersistedUiState, savePersistedUiState } from '../../utils/sessionState';
import { StatusBadge } from '../ui/StatusBadge';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ExportDatabaseButton } from '../ui/ExportDatabaseButton';
import { isAdminOrDev } from '../../utils/permissions';

type ScopeMode = 'all' | 'fleet' | 'building' | 'imports';

interface UnifiedRow {
  id: string;
  source: 'fleet' | 'building';
  code: string;
  date: string;
  objectLabel: string;
  locationKey: string; // vehicleId or locationId
  categoryLabel: string;
  summary: string;
  cost: number;
  status: TicketStatus;
  actor: string;
  approvedBy?: string;
}

const STATUS_OPTIONS: Array<'Semua' | TicketStatus> = [
  'Semua',
  'Baru',
  'Proses',
  'Menunggu Verifikasi',
  'Selesai / Disetujui',
];

export function HistoryPage() {
  const {
    db,
    role,
    updateFleetLogStatus,
    deleteFleetLog,
    updateBuildingTicketStatus,
    deleteBuildingTicket,
    notify,
  } = useHrga();

  const persisted = useMemo(() => loadPersistedUiState(), []);
  const [scope, setScope] = useState<ScopeMode>(persisted.historyScope);
  const [search, setSearch] = useState(persisted.historySearch);
  const [statusFilter, setStatusFilter] = useState<'Semua' | TicketStatus>(
    persisted.historyStatusFilter
  );
  const [locationFilter, setLocationFilter] = useState(persisted.historyLocationFilter);
  const [dateFrom, setDateFrom] = useState(persisted.historyDateFrom);
  const [dateTo, setDateTo] = useState(persisted.historyDateTo);

  useEffect(() => {
    savePersistedUiState({
      historyScope: scope,
      historySearch: search,
      historyStatusFilter: statusFilter,
      historyLocationFilter: locationFilter,
      historyDateFrom: dateFrom,
      historyDateTo: dateTo,
    });
  }, [scope, search, statusFilter, locationFilter, dateFrom, dateTo]);
  const [deleteTarget, setDeleteTarget] = useState<{ source: 'fleet' | 'building'; id: string; code: string } | null>(null);

  const vehicleMap = useMemo(() => new Map(db.vehicles.map((v) => [v.id, v])), [db.vehicles]);
  const locationMap = useMemo(() => new Map(db.locations.map((l) => [l.id, l])), [db.locations]);
  const categoryMap = useMemo(() => new Map(db.categories.map((c) => [c.id, c])), [db.categories]);

  const locationFilterOptions = useMemo(() => {
    const items: Array<{ value: string; label: string; subtitle?: string; keywords?: string }> = [];
    if (scope !== 'building') {
      db.vehicles.forEach((v) =>
        items.push({
          value: `veh:${v.id}`,
          label: `${v.plateNumber} · ${v.brandModel}`,
          subtitle: `Armada (${v.assignedUnit})`,
          keywords: `${v.unitCode} ${v.type}`,
        })
      );
    }
    if (scope !== 'fleet') {
      db.locations.forEach((l) =>
        items.push({
          value: `loc:${l.id}`,
          label: l.name,
          subtitle: 'Gedung / Fasilitas',
          keywords: l.address,
        })
      );
    }
    return items;
  }, [db.vehicles, db.locations, scope]);

  const filteredFleetLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.fleetLogs.filter((l) => {
      if (statusFilter !== 'Semua' && l.status !== statusFilter) return false;
      if (dateFrom && l.date < dateFrom) return false;
      if (dateTo && l.date > dateTo) return false;
      if (locationFilter !== 'all') {
        if (locationFilter.startsWith('loc:')) return false;
        if (locationFilter !== `veh:${l.vehicleId}`) return false;
      }
      if (q) {
        const v = vehicleMap.get(l.vehicleId);
        const hay = `${l.id} ${v?.plateNumber ?? ''} ${v?.brandModel ?? ''} ${l.recordType} ${l.workshop} ${l.notes} ${l.createdBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.fleetLogs, statusFilter, dateFrom, dateTo, locationFilter, search, vehicleMap]);

  const filteredBuildingTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.buildingTickets.filter((t) => {
      if (statusFilter !== 'Semua' && t.status !== statusFilter) return false;
      if (dateFrom && t.date < dateFrom) return false;
      if (dateTo && t.date > dateTo) return false;
      if (locationFilter !== 'all') {
        if (locationFilter.startsWith('veh:')) return false;
        if (locationFilter !== `loc:${t.locationId}`) return false;
      }
      if (q) {
        const loc = locationMap.get(t.locationId)?.name ?? '';
        const cat = categoryMap.get(t.categoryId)?.name ?? '';
        const hay = `${t.ticketCode} ${t.title} ${t.description} ${loc} ${t.area} ${cat} ${t.vendorName ?? ''} ${t.reportedBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.buildingTickets, statusFilter, dateFrom, dateTo, locationFilter, search, locationMap, categoryMap]);

  const rows: UnifiedRow[] = useMemo(() => {
    const list: UnifiedRow[] = [];
    if (scope === 'all' || scope === 'fleet') {
      filteredFleetLogs.forEach((l) => {
        const v = vehicleMap.get(l.vehicleId);
        list.push({
          id: l.id,
          source: 'fleet',
          code: l.id,
          date: l.date,
          objectLabel: v ? `${v.plateNumber} · ${v.brandModel}` : l.vehicleId,
          locationKey: `veh:${l.vehicleId}`,
          categoryLabel: l.recordType,
          summary: `${l.workshop} — ${l.notes}`,
          cost: l.cost,
          status: l.status,
          actor: l.createdBy,
          approvedBy: l.approvedBy,
        });
      });
    }
    if (scope === 'all' || scope === 'building') {
      filteredBuildingTickets.forEach((t) => {
        const loc = locationMap.get(t.locationId);
        const cat = categoryMap.get(t.categoryId);
        list.push({
          id: t.id,
          source: 'building',
          code: t.ticketCode,
          date: t.date,
          objectLabel: `${loc?.name ?? '-'} · ${t.area}`,
          locationKey: `loc:${t.locationId}`,
          categoryLabel: cat?.name ?? '-',
          summary: t.title,
          cost: t.cost,
          status: t.status,
          actor: t.reportedBy,
          approvedBy: t.approvedBy,
        });
      });
    }
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [scope, filteredFleetLogs, filteredBuildingTickets, vehicleMap, locationMap, categoryMap]);

  const totalCost = useMemo(() => rows.reduce((sum, r) => sum + r.cost, 0), [rows]);

  function resetFilters() {
    setSearch('');
    setStatusFilter('Semua');
    setLocationFilter('all');
    setDateFrom('');
    setDateTo('');
  }

  function handleExportCsv() {
    if (rows.length === 0) {
      notify('warning', 'Tidak ada data', 'Tidak ada baris yang cocok untuk diekspor ke CSV.');
      return;
    }
    if (scope === 'fleet') {
      hrgaService.exportFleetCsv(db, filteredFleetLogs);
    } else if (scope === 'building') {
      hrgaService.exportBuildingCsv(db, filteredBuildingTickets);
    } else {
      hrgaService.exportCombinedCsv(db, filteredFleetLogs, filteredBuildingTickets);
    }
    notify('success', 'CSV berhasil diunduh', `${rows.length} baris telah diekspor.`);
  }

  function handleExportJson() {
    hrgaService.exportFullJson(db);
    notify('success', 'Backup JSON berhasil diunduh', 'Seluruh data master & riwayat tersimpan dalam file JSON.');
  }

  function handleApprove(row: UnifiedRow) {
    if (row.source === 'fleet') {
      updateFleetLogStatus(row.id, 'Selesai / Disetujui');
    } else {
      updateBuildingTicketStatus(row.id, 'Selesai / Disetujui');
    }
  }

  return (
    <div className="space-y-5">
      {/* Scope Switcher + Export Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-md self-start overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Gabungan' },
              { id: 'fleet', label: 'Armada' },
              { id: 'building', label: 'Bangunan' },
              { id: 'imports', label: `Audit Import (${db.importLogs?.length ?? 0})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setScope(item.id);
                setLocationFilter('all');
              }}
              className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                scope === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-800 whitespace-nowrap cursor-pointer"
          >
            <FileJson className="w-4 h-4 shrink-0" />
            Backup JSON
          </button>
          <ExportDatabaseButton />
        </div>
      </div>

      {/* Import Audit Trail View */}
      {scope === 'imports' && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Riwayat Upload / Import Excel &amp; CSV ({db.importLogs?.length ?? 0})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jejak nama user pengunggah, nama file, jumlah data masuk, dan kolom yang tidak terpetakan.
            </p>
          </div>
          {!db.importLogs || db.importLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada aktivitas upload Excel/CSV yang tercatat.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {db.importLogs.map((imp) => (
                <div key={imp.id} className="px-5 py-4 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {imp.datasetLabel}{' '}
                      <span className="font-mono font-normal text-xs text-slate-500">
                        · {imp.fileName}
                      </span>
                    </p>
                    <span className="font-mono tabular-nums text-slate-500">
                      {new Date(imp.timestamp).toLocaleString('id-ID')}
                    </span>
                  </div>
                  <p className="font-mono tabular-nums text-slate-700">
                    Ditambahkan: {imp.inserted} · Diperbarui: {imp.updated} · Dilewati: {imp.skipped} · Error: {imp.errors}
                  </p>
                  <p className="text-slate-600">
                    Diunggah oleh: <strong className="font-medium text-slate-800">{imp.importedBy}</strong>
                    {imp.unmappedColumns.length > 0 && (
                      <span className="text-amber-800">
                        {' '}
                        · Kolom tak terpetakan: {imp.unmappedColumns.join(', ')}
                      </span>
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Filters Panel */}
      {scope !== 'imports' && (
      <>
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="sm:col-span-2 lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, plat, bengkel, judul, petugas..."
              className="w-full h-10 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'Semua' | TicketStatus)}
            className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-800/20"
            aria-label="Filter status"
          >
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st === 'Semua' ? 'Semua Status' : st}
              </option>
            ))}
          </select>

          <SearchableSelect
            className="sm:w-64"
            ariaLabel="Filter unit atau lokasi"
            value={locationFilter}
            onChange={setLocationFilter}
            placeholder="Semua Unit / Lokasi"
            searchPlaceholder="Cari plat, merk, unit, gedung..."
            clearable
            clearValue="all"
            clearLabel="Reset filter unit atau lokasi"
            options={[
              { value: 'all', label: 'Semua Unit / Lokasi' },
              ...locationFilterOptions,
            ]}
          />

          <button
            type="button"
            onClick={resetFilters}
            className="h-10 px-3 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filter
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">Rentang tanggal:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800"
              aria-label="Dari tanggal"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800"
              aria-label="Sampai tanggal"
            />
          </div>

          <div className="flex items-center gap-4 text-slate-600">
            <span>
              <strong className="font-mono tabular-nums text-slate-900">{rows.length}</strong> data
            </span>
            <span>
              Total biaya:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatRupiah(totalCost)}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-4 whitespace-nowrap">Modul / Kode</th>
                <th className="py-3 px-4">Objek / Lokasi</th>
                <th className="py-3 px-4">Rincian</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Biaya</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-slate-500">
                    Tidak ada riwayat yang cocok dengan filter aktif.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const locked = isRecordLocked(row.status);
                  const canDelete = !(locked && role === 'field');
                  return (
                    <tr key={`${row.source}-${row.id}`} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatDateId(row.date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-xs font-semibold text-slate-900">
                          {row.source === 'fleet' ? 'Armada' : 'Bangunan'}
                        </p>
                        <p className="text-xs font-mono text-slate-500">{row.code}</p>
                      </td>
                      <td className="py-3 px-4 min-w-[180px]">
                        <p className="text-xs font-medium text-slate-900">{row.objectLabel}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{row.categoryLabel}</p>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="text-xs text-slate-700 line-clamp-2">{row.summary}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Input: {row.actor}
                          {row.approvedBy ? ` · Disetujui: ${row.approvedBy}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {formatRupiah(row.cost)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={row.status} showLockWhenApproved={locked} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {isAdminOrDev(role) && !locked && (
                            <button
                              type="button"
                              onClick={() => handleApprove(row)}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                              title="Setujui & Kunci"
                              aria-label="Setujui & Kunci"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({ source: row.source, id: row.id, code: row.code })
                              }
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                              title="Hapus data"
                              aria-label="Hapus data"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <span
                              className="inline-flex p-1.5 text-slate-400"
                              title="Terkunci untuk Staf Lapangan"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="md:hidden space-y-3">
        {rows.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-sm text-slate-500">
            Tidak ada riwayat yang cocok.
          </div>
        ) : (
          rows.map((row) => {
            const locked = isRecordLocked(row.status);
            const canDelete = !(locked && role === 'field');
            return (
              <div
                key={`${row.source}-${row.id}`}
                className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      {row.source === 'fleet' ? 'Armada' : 'Bangunan'} · {row.code} ·{' '}
                      {formatDateId(row.date)}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">{row.objectLabel}</p>
                  </div>
                  <p className="text-sm font-mono tabular-nums font-bold text-slate-900 shrink-0">
                    {formatRupiah(row.cost)}
                  </p>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{row.summary}</p>
                <p className="text-[11px] text-slate-500">
                  Input: {row.actor}
                  {row.approvedBy ? ` · Disetujui: ${row.approvedBy}` : ''}
                </p>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <StatusBadge status={row.status} showLockWhenApproved={locked} />
                  <div className="flex items-center gap-2">
                    {isAdminOrDev(role) && !locked && (
                      <button
                        type="button"
                        onClick={() => handleApprove(row)}
                        className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                      >
                        Setujui
                      </button>
                    )}
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({ source: row.source, id: row.id, code: row.code })
                        }
                        className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                        aria-label="Hapus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Lock className="w-3.5 h-3.5" />
                        Terkunci
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
      </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Riwayat?"
        description={`Data ${deleteTarget?.code ?? ''} akan dihapus dari penyimpanan sandbox.`}
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            if (deleteTarget.source === 'fleet') deleteFleetLog(deleteTarget.id);
            else deleteBuildingTicket(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
