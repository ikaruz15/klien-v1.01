import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  KeyRound,
  Search,
} from 'lucide-react';
import { useHrga, type SpareKeyBatchItem } from '../../context/HrgaContext';
import type { SpareKeyState } from '../../types/hrga';
import { daysUntil, formatDateId, getTodayIsoDate } from '../../utils/format';
import { loadPersistedUiState, savePersistedUiState } from '../../utils/sessionState';
import { SpareKeyBadge } from '../ui/UnitBadges';

const KEY_STATES: SpareKeyState[] = ['Ada', 'Tidak Ada', 'Hilang'];
const STORAGE_SUGGESTIONS = [
  'Brankas HRGA',
  'Laci Supervisor HRGA',
  'Lemari Kunci Pos Satpam',
  'Lemari Kunci Pos Cabang',
];

export function SpareKeysPage() {
  const { db, spareKeyAlerts, recordSpareKeyAudit, goToVehicle } = useHrga();

  const persisted = useMemo(() => loadPersistedUiState(), []);
  const [tab, setTab] = useState<'overview' | 'batch' | 'history'>(persisted.spareKeyTab);
  const [auditDate, setAuditDate] = useState(getTodayIsoDate());
  const [search, setSearch] = useState(persisted.spareKeySearch);
  const [stateFilter, setStateFilter] = useState<'all' | SpareKeyState | 'overdue'>(
    (persisted.spareKeyFilter as 'all' | SpareKeyState | 'overdue') || 'all'
  );

  useEffect(() => {
    savePersistedUiState({
      spareKeyTab: tab,
      spareKeySearch: search,
      spareKeyFilter: stateFilter,
    });
  }, [tab, search, stateFilter]);

  // Batch checklist local drafts keyed by vehicleId
  const [drafts, setDrafts] = useState<Record<string, SpareKeyBatchItem>>({});

  // Single quick update modal
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [singleStatus, setSingleStatus] = useState<SpareKeyState>('Ada');
  const [singleLocation, setSingleLocation] = useState('');
  const [singleNotes, setSingleNotes] = useState('');

  const threshold = db.settings.reminderDaysSpareKey || 30;
  const vehicleMap = useMemo(() => new Map(db.vehicles.map((v) => [v.id, v])), [db.vehicles]);

  function openBatchTab() {
    const initial: Record<string, SpareKeyBatchItem> = {};
    db.vehicles.forEach((v) => {
      initial[v.id] = {
        vehicleId: v.id,
        status: v.spareKeyState,
        storageLocation: v.spareKeyLocation,
        notes: '',
      };
    });
    setDrafts(initial);
    setAuditDate(getTodayIsoDate());
    setTab('batch');
  }

  function openSingleEdit(vehicleId: string) {
    const v = vehicleMap.get(vehicleId);
    if (!v) return;
    setEditingUnitId(vehicleId);
    setSingleStatus(v.spareKeyState);
    setSingleLocation(v.spareKeyLocation);
    setSingleNotes('');
  }

  function handleSaveSingle(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUnitId) return;
    const ok = recordSpareKeyAudit(
      [
        {
          vehicleId: editingUnitId,
          status: singleStatus,
          storageLocation: singleLocation,
          notes: singleNotes,
        },
      ],
      getTodayIsoDate()
    );
    if (ok) setEditingUnitId(null);
  }

  function handleSaveBatch(e: React.FormEvent) {
    e.preventDefault();
    const items = db.vehicles
      .map((v) => drafts[v.id])
      .filter((item): item is SpareKeyBatchItem => Boolean(item));
    const ok = recordSpareKeyAudit(items, auditDate);
    if (ok) setTab('overview');
  }

  const counts = useMemo(() => {
    const ada = db.vehicles.filter((v) => v.spareKeyState === 'Ada').length;
    const tidakAda = db.vehicles.filter((v) => v.spareKeyState === 'Tidak Ada').length;
    const hilang = db.vehicles.filter((v) => v.spareKeyState === 'Hilang').length;
    const overdue = db.vehicles.filter((v) => {
      if (!v.spareKeyLastChecked) return true;
      return -daysUntil(v.spareKeyLastChecked) > threshold;
    }).length;
    return { ada, tidakAda, hilang, overdue };
  }, [db.vehicles, threshold]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.vehicles.filter((v) => {
      if (stateFilter === 'overdue') {
        const over = !v.spareKeyLastChecked || -daysUntil(v.spareKeyLastChecked) > threshold;
        if (!over) return false;
      } else if (stateFilter !== 'all' && v.spareKeyState !== stateFilter) {
        return false;
      }
      if (!q) return true;
      return `${v.plateNumber} ${v.brandModel} ${v.spareKeyLocation} ${v.assignedUnit}`
        .toLowerCase()
        .includes(q);
    });
  }, [db.vehicles, search, stateFilter, threshold]);

  const auditHistory = useMemo(
    () => [...db.spareKeyLogs].sort((a, b) => b.date.localeCompare(a.date)),
    [db.spareKeyLogs]
  );

  return (
    <div className="space-y-5">
      {/* Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setTab('overview');
            setStateFilter('Ada');
          }}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-4 text-left cursor-pointer"
        >
          <p className="text-xs text-slate-500">Kunci Cadangan Ada</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {counts.ada}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('overview');
            setStateFilter('Tidak Ada');
          }}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-4 text-left cursor-pointer"
        >
          <p className="text-xs text-slate-500">Tidak Ada / Dipinjam</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {counts.tidakAda}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('overview');
            setStateFilter('Hilang');
          }}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-4 text-left cursor-pointer"
        >
          <p className="text-xs text-slate-500">Kunci Hilang</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
            {counts.hilang}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('overview');
            setStateFilter('overdue');
          }}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-4 text-left cursor-pointer"
        >
          <p className="text-xs text-slate-500">Belum Dicek (&gt; {threshold} hari)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {counts.overdue}
          </p>
        </button>
      </section>

      {/* Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-md self-start">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === 'overview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Status per Unit
          </button>
          <button
            type="button"
            onClick={openBatchTab}
            className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === 'batch' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Audit Rutin (Batch)
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Riwayat Cek ({auditHistory.length})
          </button>
        </div>

        {tab === 'overview' && (
          <button
            type="button"
            onClick={openBatchTab}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4" />
            Mulai Audit Semua Unit
          </button>
        )}
      </div>

      {/* Warning banner if missing/overdue */}
      {spareKeyAlerts.length > 0 && tab === 'overview' && (
        <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p>
            Terdapat <strong>{spareKeyAlerts.length} unit</strong> dengan kunci cadangan tidak ada/hilang
            atau belum diaudit melebihi {threshold} hari. Segera lakukan verifikasi fisik.
          </p>
        </div>
      )}

      {/* TAB 1: Overview per Unit */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari plat, merk, atau lokasi penyimpanan..."
                className="w-full h-10 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) =>
                setStateFilter(e.target.value as 'all' | SpareKeyState | 'overdue')
              }
              className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs sm:text-sm"
            >
              <option value="all">Semua Status</option>
              <option value="Ada">Ada</option>
              <option value="Tidak Ada">Tidak Ada</option>
              <option value="Hilang">Hilang</option>
              <option value="overdue">Belum Dicek (&gt; {threshold} hari)</option>
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200 overflow-hidden">
            {filteredVehicles.map((v) => {
              const daysSince = v.spareKeyLastChecked ? -daysUntil(v.spareKeyLastChecked) : null;
              const isOverdue = daysSince === null || daysSince > threshold;
              return (
                <div
                  key={v.id}
                  className="px-4 sm:px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {v.plateNumber}
                      </span>
                      <span className="text-sm text-slate-700">{v.brandModel}</span>
                      <SpareKeyBadge state={v.spareKeyState} />
                      {isOverdue && (
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                          {daysSince === null
                            ? 'Belum pernah dicek'
                            : `Terlambat cek (${daysSince} hari)`}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      <span className="font-medium text-slate-700">Lokasi:</span>{' '}
                      {v.spareKeyLocation}
                    </p>
                    <p className="text-xs text-slate-500">
                      Cek terakhir:{' '}
                      {v.spareKeyLastChecked ? formatDateId(v.spareKeyLastChecked) : '-'}
                      {v.spareKeyCheckedBy ? ` · Oleh ${v.spareKeyCheckedBy}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => goToVehicle(v.id, false, true)}
                      className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      Control Card
                    </button>
                    <button
                      type="button"
                      onClick={() => openSingleEdit(v.id)}
                      className="px-3 py-1.5 rounded bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      Update Cek
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Batch Weekly/Monthly Checklist */}
      {tab === 'batch' && (
        <form
          onSubmit={handleSaveBatch}
          className="bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Checklist Audit Kunci Cadangan (Batch)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Periksa seluruh kunci sekaligus, perbarui lokasi penyimpanan, lalu simpan sebagai arsip audit.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="batch-date" className="text-xs text-slate-600">
                Tanggal Audit:
              </label>
              <input
                id="batch-date"
                type="date"
                required
                value={auditDate}
                onChange={(e) => setAuditDate(e.target.value)}
                className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {db.vehicles.map((v) => {
              const draft = drafts[v.id] ?? {
                vehicleId: v.id,
                status: v.spareKeyState,
                storageLocation: v.spareKeyLocation,
                notes: '',
              };
              const updateDraft = (patch: Partial<SpareKeyBatchItem>) =>
                setDrafts((prev) => ({
                  ...prev,
                  [v.id]: { ...draft, ...patch },
                }));

              return (
                <div key={v.id} className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                  <div className="lg:col-span-3">
                    <p className="font-mono text-sm font-bold text-slate-900">{v.plateNumber}</p>
                    <p className="text-xs text-slate-600">{v.brandModel}</p>
                  </div>

                  <div className="lg:col-span-3">
                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded border border-slate-200">
                      {KEY_STATES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateDraft({ status: st })}
                          className={`py-1.5 px-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                            draft.status === st
                              ? st === 'Ada'
                                ? 'bg-emerald-700 text-white'
                                : st === 'Tidak Ada'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-red-700 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-3">
                    <input
                      type="text"
                      list="spare-key-locations"
                      value={draft.storageLocation}
                      onChange={(e) => updateDraft({ storageLocation: e.target.value })}
                      placeholder="Lokasi / penanggung jawab"
                      className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <input
                      type="text"
                      value={draft.notes}
                      onChange={(e) => updateDraft({ notes: e.target.value })}
                      placeholder="Catatan audit (opsional)"
                      className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <datalist id="spare-key-locations">
            {STORAGE_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setTab('overview')}
              className="px-4 py-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Simpan Hasil Audit ({db.vehicles.length} Unit)
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: History */}
      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          {auditHistory.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              <KeyRound className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              Belum ada riwayat pengecekan kunci cadangan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Unit</th>
                    <th className="py-3 px-4">Status Kunci</th>
                    <th className="py-3 px-4">Lokasi / Penanggung Jawab</th>
                    <th className="py-3 px-4">Pemeriksa</th>
                    <th className="py-3 px-4">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {auditHistory.map((log) => {
                    const v = vehicleMap.get(log.vehicleId);
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          {formatDateId(log.date)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono font-semibold text-slate-900">
                            {v?.plateNumber ?? '-'}
                          </span>
                          <p className="text-slate-500">{v?.brandModel ?? ''}</p>
                        </td>
                        <td className="py-3 px-4">
                          <SpareKeyBadge state={log.status} />
                        </td>
                        <td className="py-3 px-4 text-slate-700">{log.storageLocation}</td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {log.checkedBy}
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs">{log.notes}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Single Update Modal */}
      {editingUnitId && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setEditingUnitId(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveSingle}
            className="w-full max-w-md bg-white border border-slate-200 rounded-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                Update Cek Kunci Cadangan
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                {vehicleMap.get(editingUnitId)?.plateNumber} —{' '}
                {vehicleMap.get(editingUnitId)?.brandModel}
              </p>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status Keberadaan Kunci
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {KEY_STATES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSingleStatus(st)}
                      className={`py-2 px-2 rounded-md border text-xs font-medium cursor-pointer ${
                        singleStatus === st
                          ? st === 'Ada'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : st === 'Tidak Ada'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-red-700 text-white border-red-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Lokasi Penyimpanan / Penanggung Jawab
                </label>
                <input
                  type="text"
                  list="spare-key-locations"
                  required
                  value={singleLocation}
                  onChange={(e) => setSingleLocation(e.target.value)}
                  placeholder="Contoh: Brankas HRGA · Rak A-01"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan Pemeriksaan
                </label>
                <textarea
                  rows={2}
                  value={singleNotes}
                  onChange={(e) => setSingleNotes(e.target.value)}
                  placeholder="Contoh: Kunci berpindah sementara, segel tag utuh, atau berita acara kehilangan."
                  className="w-full p-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUnitId(null)}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
