import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Edit3,
  Image as ImageIcon,
  Lock,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type { BuildingLocation, BuildingTicket, TicketStatus } from '../../types/hrga';
import {
  formatDateId,
  formatDateTimeId,
  formatRupiah,
  getTodayIsoDate,
  isRecordLocked,
} from '../../utils/format';
import { CurrencyInput } from '../ui/CurrencyInput';
import { ImageUploadField } from '../ui/ImageUploadField';
import { SearchableSelect } from '../ui/SearchableSelect';
import { StatusBadge } from '../ui/StatusBadge';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { BuildingLocationEditModal } from '../building/BuildingLocationEditModal';
import { loadPersistedUiState, savePersistedUiState, useFormDraft } from '../../utils/sessionState';
import { isAdminOrDev } from '../../utils/permissions';

const PRIORITIES: Array<'Rendah' | 'Sedang' | 'Tinggi'> = ['Rendah', 'Sedang', 'Tinggi'];
const STATUS_FILTER_OPTIONS: Array<'Semua' | TicketStatus> = [
  'Semua',
  'Baru',
  'Proses',
  'Menunggu Verifikasi',
  'Selesai / Disetujui',
];

export function BuildingPage() {
  const {
    db,
    role,
    buildingNavTarget,
    clearBuildingNavTarget,
    addBuildingTicket,
    updateBuildingTicket,
    updateBuildingTicketStatus,
    deleteBuildingTicket,
    updateLocation,
    notify,
  } = useHrga();

  const canEditMaster = isAdminOrDev(role);
  const persisted = useMemo(() => loadPersistedUiState(), []);

  const [tab, setTab] = useState<'tickets' | 'form' | 'locations'>(persisted.buildingTab);
  const [editingLocation, setEditingLocation] = useState<BuildingLocation | null>(null);
  const [statusFilter, setStatusFilter] = useState<'Semua' | TicketStatus>(
    persisted.buildingStatusFilter
  );
  const [locationFilter, setLocationFilter] = useState<string>(persisted.buildingLocationFilter);
  const [searchQuery, setSearchQuery] = useState(persisted.buildingSearch);

  useEffect(() => {
    savePersistedUiState({
      buildingTab: tab,
      buildingStatusFilter: statusFilter,
      buildingLocationFilter: locationFilter,
      buildingSearch: searchQuery,
    });
  }, [tab, statusFilter, locationFilter, searchQuery]);

  // Autosaved draft for new building report
  const initialDraft = useMemo(
    () => ({
      date: getTodayIsoDate(),
      locationId: db.locations[0]?.id ?? '',
      area: db.locations[0]?.areas[0] ?? '',
      categoryId: db.categories[0]?.id ?? '',
      title: '',
      description: '',
      priority: 'Sedang' as 'Rendah' | 'Sedang' | 'Tinggi',
      status: 'Baru' as TicketStatus,
      vendor: '',
      cost: 0,
      resolution: '',
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const { draft, setDraft, hasDraft, clearDraft } = useFormDraft(
    'building_report_form',
    initialDraft,
    true
  );

  // Separate edit state so editing an existing ticket never overwrites the new-report draft
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<typeof initialDraft | null>(null);
  const activeForm = editingTicketId && editForm ? editForm : draft;

  const updateActiveForm = (
    updater: (prev: typeof initialDraft) => typeof initialDraft
  ) => {
    if (editingTicketId && editForm) {
      setEditForm((prev) => updater(prev ?? initialDraft));
    } else {
      setDraft(updater);
    }
  };

  const formDate = activeForm.date;
  const formLocationId = activeForm.locationId;
  const formArea = activeForm.area;
  const formCategoryId = activeForm.categoryId;
  const formTitle = activeForm.title;
  const formDescription = activeForm.description;
  const formPriority = activeForm.priority;
  const formStatus = activeForm.status;
  const formVendor = activeForm.vendor;
  const formCost = activeForm.cost;
  const formResolution = activeForm.resolution;

  const setFormDate = (v: string) => updateActiveForm((d) => ({ ...d, date: v }));
  const setFormLocationId = (v: string) => updateActiveForm((d) => ({ ...d, locationId: v }));
  const setFormArea = (v: string) => updateActiveForm((d) => ({ ...d, area: v }));
  const setFormCategoryId = (v: string) => updateActiveForm((d) => ({ ...d, categoryId: v }));
  const setFormTitle = (v: string) => updateActiveForm((d) => ({ ...d, title: v }));
  const setFormDescription = (v: string) => updateActiveForm((d) => ({ ...d, description: v }));
  const setFormPriority = (v: 'Rendah' | 'Sedang' | 'Tinggi') =>
    updateActiveForm((d) => ({ ...d, priority: v }));
  const setFormStatus = (v: TicketStatus) => updateActiveForm((d) => ({ ...d, status: v }));
  const setFormVendor = (v: string) => updateActiveForm((d) => ({ ...d, vendor: v }));
  const setFormCost = (v: number) => updateActiveForm((d) => ({ ...d, cost: v }));
  const setFormResolution = (v: string) => updateActiveForm((d) => ({ ...d, resolution: v }));

  const [beforeUrl, setBeforeUrl] = useState<string | undefined>(undefined);
  const [beforeName, setBeforeName] = useState<string | undefined>(undefined);
  const [afterUrl, setAfterUrl] = useState<string | undefined>(undefined);
  const [afterName, setAfterName] = useState<string | undefined>(undefined);

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  const locationMap = useMemo(() => new Map(db.locations.map((l) => [l.id, l])), [db.locations]);
  const categoryMap = useMemo(() => new Map(db.categories.map((c) => [c.id, c])), [db.categories]);

  const locationOptions = useMemo(
    () =>
      db.locations.map((l) => ({
        value: l.id,
        label: l.name,
        subtitle: l.address,
      })),
    [db.locations]
  );

  const areaOptions = useMemo(() => {
    const loc = locationMap.get(formLocationId);
    if (!loc) return [];
    return loc.areas.map((area) => ({ value: area, label: area }));
  }, [locationMap, formLocationId]);

  const categoryOptions = useMemo(
    () =>
      db.categories.map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: c.description,
      })),
    [db.categories]
  );

  function resetForm(clearSavedDraft = true) {
    setEditingTicketId(null);
    setEditForm(null);
    if (clearSavedDraft) {
      clearDraft();
    }
    setBeforeUrl(undefined);
    setBeforeName(undefined);
    setAfterUrl(undefined);
    setAfterName(undefined);
  }

  function startEditTicket(ticket: BuildingTicket) {
    if (isRecordLocked(ticket.status) && role === 'field') {
      notify('warning', 'Tiket terkunci', 'Tiket Selesai / Disetujui tidak dapat diubah oleh Staf Lapangan.');
      return;
    }
    setEditingTicketId(ticket.id);
    setEditForm({
      date: ticket.date,
      locationId: ticket.locationId,
      area: ticket.area,
      categoryId: ticket.categoryId,
      title: ticket.title,
      description: ticket.description,
      priority: ticket.priority,
      status: ticket.status,
      vendor: ticket.vendorName ?? '',
      cost: ticket.cost,
      resolution: ticket.resolutionNotes ?? '',
    });
    setBeforeUrl(ticket.beforePhotoDataUrl);
    setBeforeName(ticket.beforePhotoName);
    setAfterUrl(ticket.afterPhotoDataUrl);
    setAfterName(ticket.afterPhotoName);
    setTab('form');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  useEffect(() => {
    if (!buildingNavTarget) return;
    if (buildingNavTarget.openReportForm) {
      resetForm(false);
      setTab('form');
    } else if (buildingNavTarget.ticketId) {
      const target = db.buildingTickets.find((t) => t.id === buildingNavTarget.ticketId);
      if (target) {
        setTab('tickets');
        setSearchQuery(target.ticketCode);
      }
    }
    clearBuildingNavTarget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingNavTarget, clearBuildingNavTarget]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return db.buildingTickets
      .filter((t) => {
        if (statusFilter !== 'Semua' && t.status !== statusFilter) return false;
        if (locationFilter !== 'all' && t.locationId !== locationFilter) return false;
        if (q) {
          const loc = locationMap.get(t.locationId)?.name ?? '';
          const cat = categoryMap.get(t.categoryId)?.name ?? '';
          const hay = `${t.ticketCode} ${t.title} ${t.description} ${t.area} ${loc} ${cat} ${t.vendorName ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db.buildingTickets, statusFilter, locationFilter, searchQuery, locationMap, categoryMap]);

  function handleLocationChange(locId: string) {
    setFormLocationId(locId);
    const loc = locationMap.get(locId);
    setFormArea(loc?.areas[0] ?? '');
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formLocationId || !formArea) {
      notify('error', 'Validasi gagal', 'Pilih lokasi gedung dan area/ruangan.');
      return;
    }
    if (!formCategoryId) {
      notify('error', 'Validasi gagal', 'Pilih kategori aset / perbaikan.');
      return;
    }
    if (!formTitle.trim()) {
      notify('error', 'Validasi gagal', 'Judul laporan kerusakan wajib diisi.');
      return;
    }

    if (editingTicketId) {
      const existing = db.buildingTickets.find((t) => t.id === editingTicketId);
      if (!existing) return;
      const ok = updateBuildingTicket({
        ...existing,
        date: formDate,
        locationId: formLocationId,
        area: formArea,
        categoryId: formCategoryId,
        title: formTitle.trim(),
        description: formDescription.trim() || '-',
        priority: formPriority,
        status: formStatus,
        vendorName: formVendor.trim() || undefined,
        cost: formCost,
        resolutionNotes: formResolution.trim() || undefined,
        beforePhotoDataUrl: beforeUrl,
        beforePhotoName: beforeName,
        afterPhotoDataUrl: afterUrl,
        afterPhotoName: afterName,
      });
      if (ok) {
        resetForm(false);
        setTab('tickets');
      }
    } else {
      const ok = addBuildingTicket({
        date: formDate,
        locationId: formLocationId,
        area: formArea,
        categoryId: formCategoryId,
        title: formTitle.trim(),
        description: formDescription.trim() || '-',
        priority: formPriority,
        status: formStatus,
        vendorName: formVendor.trim() || undefined,
        cost: formCost,
        resolutionNotes: formResolution.trim() || undefined,
        beforePhotoDataUrl: beforeUrl,
        beforePhotoName: beforeName,
        afterPhotoDataUrl: afterUrl,
        afterPhotoName: afterName,
      });
      if (ok) {
        resetForm();
        setTab('tickets');
      }
    }
  }

  const allowedStatusOptions: TicketStatus[] =
    isAdminOrDev(role)
      ? ['Baru', 'Proses', 'Menunggu Verifikasi', 'Selesai / Disetujui']
      : ['Baru', 'Proses', 'Menunggu Verifikasi'];

  return (
    <div className="space-y-5">
      {/* Tabs & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-md self-start">
          <button
            type="button"
            onClick={() => {
              setTab('tickets');
            }}
            className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'tickets'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tiket Perbaikan ({db.buildingTickets.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('form');
            }}
            className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'form'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {editingTicketId ? 'Edit Tiket' : 'Lapor Kerusakan'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('locations');
            }}
            className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
              tab === 'locations'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Master Bangunan ({db.locations.length})
          </button>
        </div>

        {tab === 'tickets' && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode, judul, ruangan..."
                className="w-full h-10 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              />
            </div>

            <SearchableSelect
              className="sm:w-52"
              ariaLabel="Filter lokasi"
              value={locationFilter}
              onChange={setLocationFilter}
              placeholder="Semua Gedung"
              searchPlaceholder="Cari nama gedung..."
              clearable
              clearValue="all"
              clearLabel="Reset filter gedung"
              options={[
                { value: 'all', label: 'Semua Gedung' },
                ...db.locations.map((loc) => ({
                  value: loc.id,
                  label: loc.name,
                  subtitle: loc.address,
                })),
              ]}
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Semua' | TicketStatus)}
              className="h-10 px-3 rounded-md border border-slate-300 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-800/20"
              aria-label="Filter status"
            >
              {STATUS_FILTER_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st === 'Semua' ? 'Semua Status' : st}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: Tickets List */}
      {tab === 'tickets' && (
        <div className="space-y-4">
          {filteredTickets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-md p-10 text-center">
              <Building2 className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">Tidak ada tiket ditemukan</p>
              <p className="text-xs text-slate-500 mt-1">
                Ubah filter atau buat laporan kerusakan baru.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredTickets.map((ticket) => {
                const loc = locationMap.get(ticket.locationId);
                const cat = categoryMap.get(ticket.categoryId);
                const locked = isRecordLocked(ticket.status);
                const canModify = !(locked && role === 'field');

                return (
                  <article
                    key={ticket.id}
                    className="bg-white border border-slate-200 rounded-md p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-700">
                            {ticket.ticketCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateId(ticket.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cat?.name ?? '-'}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              ticket.priority === 'Tinggi'
                                ? 'text-red-700 font-semibold'
                                : ticket.priority === 'Sedang'
                                  ? 'text-amber-800 font-medium'
                                  : 'text-slate-600'
                            }
                          >
                            Prioritas {ticket.priority}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 mt-1">
                          {ticket.title}
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {loc?.name ?? '-'} — {ticket.area}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                        <p className="text-sm font-mono tabular-nums font-bold text-slate-900">
                          {formatRupiah(ticket.cost)}
                        </p>
                        <StatusBadge status={ticket.status} showLockWhenApproved={locked} />
                      </div>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{ticket.description}</p>

                    {(ticket.vendorName || ticket.resolutionNotes) && (
                      <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-3 py-2 space-y-1">
                        {ticket.vendorName && (
                          <p>
                            <span className="font-medium text-slate-700">Vendor / Teknisi:</span>{' '}
                            {ticket.vendorName}
                          </p>
                        )}
                        {ticket.resolutionNotes && (
                          <p>
                            <span className="font-medium text-slate-700">Tindakan / Hasil:</span>{' '}
                            {ticket.resolutionNotes}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Before / After photo thumbnails */}
                    {(ticket.beforePhotoDataUrl || ticket.afterPhotoDataUrl) && (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {ticket.beforePhotoDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                url: ticket.beforePhotoDataUrl!,
                                title: `Foto Sebelum — ${ticket.ticketCode}`,
                              })
                            }
                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                            Foto Sebelum
                          </button>
                        )}
                        {ticket.afterPhotoDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                url: ticket.afterPhotoDataUrl!,
                                title: `Foto Sesudah — ${ticket.ticketCode}`,
                              })
                            }
                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                            Foto Sesudah
                          </button>
                        )}
                      </div>
                    )}

                    {/* Action footer */}
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        Pelapor: {ticket.reportedBy}
                        {ticket.approvedBy ? ` · Disetujui: ${ticket.approvedBy}` : ''}
                      </p>

                      <div className="flex items-center gap-2 flex-wrap">
                        {canModify && ticket.status === 'Baru' && (
                          <button
                            type="button"
                            onClick={() => updateBuildingTicketStatus(ticket.id, 'Proses')}
                            className="px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                          >
                            Mulai Proses
                          </button>
                        )}
                        {canModify && ticket.status === 'Proses' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBuildingTicketStatus(ticket.id, 'Menunggu Verifikasi')
                            }
                            className="px-2.5 py-1.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-900 cursor-pointer"
                          >
                            Ajukan Verifikasi
                          </button>
                        )}
                        {isAdminOrDev(role) && ticket.status !== 'Selesai / Disetujui' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBuildingTicketStatus(ticket.id, 'Selesai / Disetujui')
                            }
                            className="px-2.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-xs font-medium text-white cursor-pointer"
                          >
                            Setujui &amp; Kunci
                          </button>
                        )}

                        {canModify ? (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditTicket(ticket)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                              title="Edit / update foto & biaya"
                              aria-label="Edit tiket"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTargetId(ticket.id)}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                              title="Hapus tiket"
                              aria-label="Hapus tiket"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <Lock className="w-3.5 h-3.5" />
                            Terkunci
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Create / Edit Building Ticket Form */}
      {tab === 'form' && (
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {editingTicketId
                  ? 'Perbarui Progres & Biaya Tiket Perbaikan'
                  : 'Form Laporan Kerusakan Gedung & Fasilitas'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Lampirkan foto sebelum dan sesudah perbaikan agar proses verifikasi HRGA lebih cepat.
              </p>
            </div>
            {!editingTicketId && hasDraft && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-emerald-700 font-medium">Draf tersimpan</span>
                <button
                  type="button"
                  onClick={() => {
                    clearDraft();
                    notify('info', 'Draf laporan dibersihkan');
                  }}
                  className="text-slate-500 hover:text-red-700 underline cursor-pointer"
                >
                  Hapus draf
                </button>
              </div>
            )}
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bld-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal Laporan *
                </label>
                <input
                  id="bld-date"
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>

              <div>
                <label htmlFor="bld-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Prioritas
                </label>
                <select
                  id="bld-priority"
                  value={formPriority}
                  onChange={(e) =>
                    setFormPriority(e.target.value as 'Rendah' | 'Sedang' | 'Tinggi')
                  }
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bld-location" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Lokasi / Gedung *
                </label>
                <SearchableSelect
                  id="bld-location"
                  options={locationOptions}
                  value={formLocationId}
                  onChange={handleLocationChange}
                  placeholder="Pilih gedung..."
                  searchPlaceholder="Cari nama gedung..."
                />
              </div>

              <div>
                <label htmlFor="bld-area" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Area / Ruangan *
                </label>
                <SearchableSelect
                  id="bld-area"
                  options={areaOptions}
                  value={formArea}
                  onChange={setFormArea}
                  placeholder="Pilih ruangan..."
                  searchPlaceholder="Cari ruangan..."
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="bld-category" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kategori Aset *
                </label>
                <SearchableSelect
                  id="bld-category"
                  options={categoryOptions}
                  value={formCategoryId}
                  onChange={setFormCategoryId}
                  placeholder="Pilih kategori (AC, Listrik, Sipil...)..."
                  searchPlaceholder="Cari kategori..."
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="bld-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Judul Kerusakan / Pekerjaan *
                </label>
                <input
                  id="bld-title"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Contoh: AC Ruang Rapat bocor menetes ke meja"
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="bld-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Rincian Masalah
                </label>
                <textarea
                  id="bld-desc"
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Jelaskan kondisi kerusakan, titik pasti, dan dampaknya..."
                  className="w-full p-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>

              <div>
                <label htmlFor="bld-vendor" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Vendor / Teknisi (Opsional)
                </label>
                <input
                  id="bld-vendor"
                  type="text"
                  value={formVendor}
                  onChange={(e) => setFormVendor(e.target.value)}
                  placeholder="Contoh: CV Sejuk Teknik / Teknisi Internal"
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>

              <div>
                <label htmlFor="bld-cost" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Estimasi / Realisasi Biaya
                </label>
                <CurrencyInput id="bld-cost" value={formCost} onChange={setFormCost} />
              </div>

              <div>
                <label htmlFor="bld-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status Progres
                </label>
                <select
                  id="bld-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TicketStatus)}
                  className="w-full h-11 lg:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                >
                  {allowedStatusOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="bld-resolution" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan Tindakan / Penyelesaian (Opsional)
                </label>
                <textarea
                  id="bld-resolution"
                  rows={2}
                  value={formResolution}
                  onChange={(e) => setFormResolution(e.target.value)}
                  placeholder="Isi progres pengerjaan atau hasil perbaikan..."
                  className="w-full p-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <ImageUploadField
                label="Foto Sebelum Perbaikan"
                value={beforeUrl}
                fileName={beforeName}
                onChange={(url, name) => {
                  setBeforeUrl(url);
                  setBeforeName(name);
                }}
              />
              <ImageUploadField
                label="Foto Sesudah Perbaikan"
                value={afterUrl}
                fileName={afterName}
                onChange={(url, name) => {
                  setAfterUrl(url);
                  setAfterName(name);
                }}
              />
            </div>
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm(!editingTicketId);
                setTab('tickets');
              }}
              className="px-4 py-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-sm font-medium text-white cursor-pointer transition-colors"
            >
              {editingTicketId ? 'Simpan Perubahan' : 'Kirim Laporan'}
            </button>
          </div>
        </form>
      )}

      {tab === 'locations' && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Master Bangunan & Fasilitas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {canEditMaster
                  ? 'Admin HRGA & Developer dapat mengedit nama gedung, alamat, area/ruangan, kategori default, status kondisi, dan catatan.'
                  : 'Tampilan baca-saja untuk Staf Lapangan.'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {db.locations.length} lokasi
            </span>
          </div>

          {db.locations.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada data master bangunan. Tambahkan dari menu Pengaturan → Master Lokasi.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4 font-semibold">Nama Lokasi / Gedung</th>
                      <th className="py-2.5 px-4 font-semibold">Area / Ruangan</th>
                      <th className="py-2.5 px-4 font-semibold">Kategori Default</th>
                      <th className="py-2.5 px-4 font-semibold">Kondisi</th>
                      <th className="py-2.5 px-4 font-semibold">Catatan & Audit</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {db.locations.map((loc) => {
                      const catName = loc.categoryId
                        ? categoryMap.get(loc.categoryId)?.name ?? '-'
                        : '-';
                      const cond = loc.conditionStatus ?? 'Baik';
                      const condCls =
                        cond === 'Baik'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : cond === 'Perlu Perhatian'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : cond === 'Perbaikan'
                              ? 'bg-blue-50 text-blue-800 border-blue-200'
                              : 'bg-slate-100 text-slate-600 border-slate-300';
                      return (
                        <tr key={loc.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 align-top">
                            <p className="font-semibold text-slate-900">{loc.name}</p>
                            <p className="text-slate-500 mt-0.5 max-w-xs">{loc.address || '-'}</p>
                          </td>
                          <td className="py-3 px-4 align-top text-slate-700 max-w-xs">
                            {loc.areas.length > 0 ? loc.areas.join(', ') : '-'}
                          </td>
                          <td className="py-3 px-4 align-top text-slate-700 whitespace-nowrap">
                            {catName}
                          </td>
                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${condCls}`}>
                              {cond}
                            </span>
                          </td>
                          <td className="py-3 px-4 align-top text-slate-600 max-w-xs">
                            <p>{loc.notes || '-'}</p>
                            {(loc.updatedBy || loc.updatedAt) && (
                              <p className="text-[10px] text-slate-400 mt-1">
                                Diubah{loc.updatedBy ? ` oleh ${loc.updatedBy}` : ''}
                                {loc.updatedAt ? ` · ${formatDateTimeId(loc.updatedAt)}` : ''}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                            {canEditMaster ? (
                              <button
                                type="button"
                                onClick={() => setEditingLocation(loc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 text-xs font-medium text-slate-700 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Lock className="w-3 h-3" />
                                Baca-saja
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-200">
                {db.locations.map((loc) => {
                  const catName = loc.categoryId
                    ? categoryMap.get(loc.categoryId)?.name ?? '-'
                    : '-';
                  const cond = loc.conditionStatus ?? 'Baik';
                  const condCls =
                    cond === 'Baik'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : cond === 'Perlu Perhatian'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : cond === 'Perbaikan'
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : 'bg-slate-100 text-slate-600 border-slate-300';
                  return (
                    <div key={loc.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{loc.name}</p>
                          <p className="text-slate-500 mt-0.5">{loc.address || '-'}</p>
                        </div>
                        <span className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium shrink-0 ${condCls}`}>
                          {cond}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        <span className="text-slate-400">Area:</span> {loc.areas.join(', ') || '-'}
                      </p>
                      <p className="text-slate-700">
                        <span className="text-slate-400">Kategori:</span> {catName}
                      </p>
                      {loc.notes && (
                        <p className="text-slate-600">
                          <span className="text-slate-400">Catatan:</span> {loc.notes}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] text-slate-400 truncate">
                          {loc.updatedBy ? `Edit: ${loc.updatedBy}` : ''}
                        </span>
                        {canEditMaster && (
                          <button
                            type="button"
                            onClick={() => setEditingLocation(loc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 font-medium"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {canEditMaster && (
        <BuildingLocationEditModal
          location={editingLocation}
          categories={db.categories}
          onClose={() => setEditingLocation(null)}
          onSave={updateLocation}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        title="Hapus Tiket Perbaikan?"
        description="Tiket ini akan dihapus permanen dari penyimpanan sandbox."
        confirmLabel="Hapus"
        tone="danger"
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) deleteBuildingTicket(deleteTargetId);
          setDeleteTargetId(null);
        }}
      />

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="max-w-2xl w-full bg-white rounded-md border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">{lightbox.title}</p>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img src={lightbox.url} alt={lightbox.title} className="max-h-[75vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
