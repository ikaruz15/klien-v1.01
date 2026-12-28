import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Car,
  CheckCircle2,
  ClipboardPlus,
  Database,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import {
  formatDateId,
  formatDueLabel,
  formatMonthYearId,
  formatNumberId,
  formatRupiah,
  getCurrentMonthPrefix,
} from '../../utils/format';
import { StatusBadge } from '../ui/StatusBadge';
import { SpareKeyBadge } from '../ui/UnitBadges';
import { getRoleLabel, isAdminOrDev, isDeveloper } from '../../utils/permissions';
import { savePersistedUiState } from '../../utils/sessionState';

export function DashboardPage() {
  const {
    db,
    role,
    dueAlerts,
    spareKeyAlerts,
    navigate,
    goToVehicle,
    goToFleetLoans,
    goToBuildingReport,
    updateFleetLogStatus,
    updateBuildingTicketStatus,
  } = useHrga();

  const currentMonth = getCurrentMonthPrefix();
  const activeTickets = db.buildingTickets.filter((t) => t.status !== 'Selesai / Disetujui');
  const activeLoans = db.vehicleLoans.filter((l) => l.status === 'Aktif');
  const availableUnits = db.vehicles.filter((v) => v.availabilityStatus === 'Tersedia di Garasi');

  const fleetCostMonth = db.fleetLogs
    .filter((l) => l.date.startsWith(currentMonth))
    .reduce((sum, l) => sum + l.cost, 0);
  const buildingCostMonth = db.buildingTickets
    .filter((t) => t.date.startsWith(currentMonth))
    .reduce((sum, t) => sum + t.cost, 0);
  const totalPeriodCost = fleetCostMonth + buildingCostMonth;

  const nearestAlert = dueAlerts[0] ?? null;

  const pendingFleet = db.fleetLogs.filter((l) => l.status === 'Menunggu Verifikasi');
  const pendingBuilding = db.buildingTickets.filter((t) => t.status === 'Menunggu Verifikasi');
  const totalPending = pendingFleet.length + pendingBuilding.length;

  const vehicleMap = new Map(db.vehicles.map((v) => [v.id, v]));
  const locationMap = new Map(db.locations.map((l) => [l.id, l]));
  const isDatabaseEmpty =
    db.vehicles.length === 0 && db.fleetLogs.length === 0 && db.buildingTickets.length === 0;

  return (
    <div className="space-y-6">
      {/* Contextual Mode Banner */}
      <div className="bg-white border border-slate-200 rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="text-sm text-slate-700">
          <span className="font-semibold text-slate-900">
            Mode {getRoleLabel(role)}
          </span>
          <span className="text-slate-400 mx-2">·</span>
          <span>
            {isAdminOrDev(role)
              ? `Data ${db.settings.organizationName}. Anda dapat menyetujui tiket, import Excel, dan mengelola master data.`
              : 'Fokus pencatatan cepat dari lapangan. Data berstatus Selesai / Disetujui dikunci dari penghapusan.'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('history')}
          className="text-xs font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          Lihat rekap lengkap
        </button>
      </div>

      {/* Clean Empty State / First-Run Onboarding (Production) */}
      {isDatabaseEmpty && (
        <section className="bg-white border border-slate-200 rounded-md p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="w-11 h-11 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5 text-blue-800" />
            </div>
            <div className="space-y-3 flex-1 min-w-0">
              {isAdminOrDev(role) ? (
                <>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Belum Ada Data Operasional
                    </h2>
                    <p className="text-sm text-slate-600 mt-1 leading-relaxed max-w-2xl">
                      Aplikasi siap digunakan dalam kondisi bersih tanpa data contoh. Mulai dengan mengimpor data Armada, Pajak, dan History Servis dari file Excel/CSV atau tambahkan unit secara manual.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        savePersistedUiState({ settingsTab: 'import' });
                        navigate('settings');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs sm:text-sm font-medium cursor-pointer transition-colors"
                    >
                      <FileSpreadsheet className="w-4 h-4 shrink-0" />
                      Import Data Excel / CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        savePersistedUiState({ settingsTab: 'vehicles' });
                        navigate('settings');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      Tambah Unit Armada
                    </button>
                    {isDeveloper(role) && (
                      <button
                        type="button"
                        onClick={() => {
                          savePersistedUiState({ settingsTab: 'developer' });
                          navigate('settings');
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium cursor-pointer transition-colors"
                      >
                        <Terminal className="w-4 h-4 shrink-0" />
                        Konsol Koneksi Database
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Menunggu Data Awal / Sinkronisasi
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed max-w-2xl">
                    Belum ada data armada, jadwal pajak, atau tiket fasilitas yang dimasukkan oleh Admin HRGA. Silakan hubungi Admin HRGA jika sinkronisasi server belum selesai dilakukan.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Field Quick Actions */}
      {role === 'field' && (
        <section aria-label="Input cepat lapangan">
          <h2 className="text-xs font-semibold text-slate-500 mb-2.5">Aksi Cepat Lapangan</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                const firstId = db.vehicles[0]?.id;
                if (firstId) goToVehicle(firstId, true);
                else navigate('fleet');
              }}
              className="flex items-center justify-between gap-3 p-4 bg-white border border-slate-200 hover:border-blue-800 rounded-md text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-slate-100 flex items-center justify-center shrink-0">
                  <Car className="w-4 h-4 text-blue-800" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Inspeksi / Servis</p>
                  <p className="text-xs text-slate-500">KM, biaya, nota</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigate('sparekeys')}
              className="flex items-center justify-between gap-3 p-4 bg-white border border-slate-200 hover:border-blue-800 rounded-md text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-slate-100 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4 text-blue-800" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Cek Kunci Cadangan</p>
                  <p className="text-xs text-slate-500">Audit rutin brankas</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => goToBuildingReport(true)}
              className="flex items-center justify-between gap-3 p-4 bg-white border border-slate-200 hover:border-blue-800 rounded-md text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-slate-100 flex items-center justify-center shrink-0">
                  <ClipboardPlus className="w-4 h-4 text-blue-800" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Lapor Kerusakan</p>
                  <p className="text-xs text-slate-500">Gedung &amp; fasilitas</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </section>
      )}

      {/* 4 Summary Metric Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Ringkasan metrik">
        <button
          type="button"
          onClick={goToFleetLoans}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-5 text-left cursor-pointer transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Total Unit Armada</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatNumberId(db.vehicles.length)}
            <span className="text-sm font-sans font-normal text-slate-500 ml-1.5">unit</span>
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {availableUnits.length} di garasi · {activeLoans.length} dipinjam
          </p>
        </button>

        <button
          type="button"
          onClick={() => (nearestAlert ? goToVehicle(nearestAlert.vehicleId, false, true) : navigate('fleet'))}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-5 text-left cursor-pointer transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Jatuh Tempo STNK / KIR Terdekat</p>
          {nearestAlert ? (
            <>
              <p
                className={`text-xl font-bold font-mono tabular-nums mt-2 ${
                  nearestAlert.severity === 'overdue'
                    ? 'text-red-700'
                    : nearestAlert.severity === 'warning'
                      ? 'text-amber-700'
                      : 'text-slate-900'
                }`}
              >
                {formatDueLabel(nearestAlert.daysLeft)}
              </p>
              <p className="text-xs text-slate-600 mt-2 truncate">
                {nearestAlert.plateNumber} · {formatDateId(nearestAlert.dueDate)}
              </p>
            </>
          ) : db.vehicles.length === 0 ? (
            <>
              <p className="text-xl font-bold text-slate-400 mt-2">Belum ada data</p>
              <p className="text-xs text-slate-500 mt-2">
                Tambahkan atau import unit armada
              </p>
            </>
          ) : (
            <>
              <p className="text-xl font-bold text-emerald-700 mt-2">Aman</p>
              <p className="text-xs text-slate-500 mt-2">
                Tidak ada jatuh tempo ≤ {db.settings.reminderDaysStnk} hari
              </p>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => navigate('building')}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-5 text-left cursor-pointer transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Tiket Perbaikan Aktif</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatNumberId(activeTickets.length)}
            <span className="text-sm font-sans font-normal text-slate-500 ml-1.5">tiket</span>
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {pendingBuilding.length} menunggu verifikasi · {activeTickets.filter((t) => t.priority === 'Tinggi').length} prioritas tinggi
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('history')}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-md p-5 text-left cursor-pointer transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">
            Total Biaya ({formatMonthYearId(currentMonth)})
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatRupiah(totalPeriodCost)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
            Armada {formatRupiah(fleetCostMonth)}
          </p>
        </button>
      </section>

      {/* Spare Key Audit Warning Strip */}
      {spareKeyAlerts.length > 0 && (
        <section className="bg-white border border-amber-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-800 shrink-0" />
              <h2 className="text-sm font-semibold text-amber-950">
                Peringatan Kunci Cadangan ({spareKeyAlerts.length} unit perlu perhatian)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('sparekeys')}
              className="text-xs font-semibold text-amber-900 hover:underline self-start sm:self-center cursor-pointer whitespace-nowrap"
            >
              Buka Menu Cek Kunci
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {spareKeyAlerts.slice(0, 4).map((alert) => (
              <button
                key={alert.id}
                type="button"
                onClick={() => navigate('sparekeys')}
                className="w-full px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {alert.plateNumber}
                    </span>
                    <span className="text-sm text-slate-700">{alert.brandModel}</span>
                    <SpareKeyBadge state={alert.spareKeyState} />
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {alert.reason === 'missing'
                      ? `Lokasi/Status: ${alert.spareKeyLocation}`
                      : `Belum diaudit ${alert.daysSinceCheck ?? '?'} hari (batas ${db.settings.reminderDaysSpareKey} hari)`}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Main 2-Column Operations Area */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Peringatan Jatuh Tempo Armada
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jadwal ≤ {db.settings.reminderDaysStnk} hari ke depan. Klik baris untuk membuka Control Card unit.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
              {dueAlerts.length} item
            </span>
          </div>

          {dueAlerts.length === 0 ? (
            <div className="px-5 py-10 text-center">
              {db.vehicles.length === 0 ? (
                <>
                  <Car className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700">
                    Belum ada unit armada terdaftar
                  </p>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-800">
                    Seluruh STNK, pajak &amp; KIR armada masih aman
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dueAlerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => goToVehicle(alert.vehicleId, false, true)}
                  className="w-full px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {alert.plateNumber}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-sm text-slate-700 truncate">{alert.brandModel}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {alert.alertType} · Jatuh tempo {formatDateId(alert.dueDate)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono tabular-nums font-medium border ${
                        alert.severity === 'overdue'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : alert.severity === 'warning'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {alert.severity === 'overdue' && <AlertTriangle className="w-3 h-3 shrink-0" />}
                      {formatDueLabel(alert.daysLeft)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {isAdminOrDev(role) ? 'Antrean Verifikasi Admin' : 'Status Laporan Terbaru'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAdminOrDev(role)
                  ? 'Setujui pekerjaan yang telah selesai untuk mengunci data.'
                  : 'Pantau tiket perbaikan yang sedang diproses.'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
              {totalPending} pending
            </span>
          </div>

          {totalPending === 0 ? (
            <div className="px-5 py-10 text-center">
              <Wrench className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                Tidak ada item menunggu verifikasi
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {pendingFleet.map((log) => {
                const veh = vehicleMap.get(log.vehicleId);
                return (
                  <div key={log.id} className="px-5 py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">
                          Armada · {veh?.plateNumber ?? '-'} · {formatDateId(log.date)}
                        </p>
                        <p className="text-sm font-medium text-slate-900 mt-0.5">
                          {log.recordType} — {log.workshop}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap shrink-0">
                        {formatRupiah(log.cost)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={log.status} />
                      {isAdminOrDev(role) ? (
                        <button
                          type="button"
                          onClick={() => updateFleetLogStatus(log.id, 'Selesai / Disetujui')}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer whitespace-nowrap"
                        >
                          Setujui &amp; Kunci
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate('history')}
                          className="text-xs font-medium text-blue-800 hover:underline cursor-pointer"
                        >
                          Detail
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {pendingBuilding.map((ticket) => {
                const loc = locationMap.get(ticket.locationId);
                return (
                  <div key={ticket.id} className="px-5 py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">
                          Bangunan · {ticket.ticketCode} · {loc?.name ?? '-'}
                        </p>
                        <p className="text-sm font-medium text-slate-900 mt-0.5">
                          {ticket.title}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap shrink-0">
                        {formatRupiah(ticket.cost)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={ticket.status} />
                      {isAdminOrDev(role) ? (
                        <button
                          type="button"
                          onClick={() => updateBuildingTicketStatus(ticket.id, 'Selesai / Disetujui')}
                          className="px-3 py-1.5 rounded text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer whitespace-nowrap"
                        >
                          Setujui &amp; Kunci
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => goToBuildingReport(false, ticket.id)}
                          className="text-xs font-medium text-blue-800 hover:underline cursor-pointer"
                        >
                          Detail
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Period Cost Breakdown Bar */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Komposisi Biaya Operasional — {formatMonthYearId(currentMonth)}
          </h2>
          <p className="text-sm font-mono tabular-nums font-semibold text-slate-900">
            {formatRupiah(totalPeriodCost)}
          </p>
        </div>

        <div className="w-full h-2.5 bg-slate-100 rounded overflow-hidden flex">
          {totalPeriodCost > 0 && (
            <>
              <div
                style={{ width: `${Math.round((fleetCostMonth / totalPeriodCost) * 100)}%` }}
                className="h-full bg-blue-800"
              />
              <div
                style={{ width: `${Math.round((buildingCostMonth / totalPeriodCost) * 100)}%` }}
                className="h-full bg-slate-500"
              />
            </>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Car className="w-3.5 h-3.5 text-blue-800 shrink-0" />
            <span>Armada:</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatRupiah(fleetCostMonth)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Bangunan &amp; Fasilitas:</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatRupiah(buildingCostMonth)}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
