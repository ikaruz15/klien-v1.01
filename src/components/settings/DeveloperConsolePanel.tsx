import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  DatabaseZap,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ExportDatabaseButton } from '../ui/ExportDatabaseButton';
import { isDemoMode } from '../../utils/appConfig';
import { isValidRestEndpoint } from '../../services/authService';
import { hrgaService } from '../../services/hrgaService';

interface DeveloperConsolePanelProps {
  /** Compact mode when rendered inside Maintenance Overlay over a client session */
  inOverlay?: boolean;
}

export function DeveloperConsolePanel({ inOverlay = false }: DeveloperConsolePanelProps) {
  const {
    db,
    role,
    devSession,
    isCloudMode,
    refreshFromCloud,
    updateDeveloperConnectionSettings,
    runDeveloperApiAction,
    resetSandboxData,
    notify,
  } = useHrga();

  const hasDevAccess = role === 'developer' || devSession?.user.role === 'developer';

  const [activeAdapter, setActiveAdapter] = useState<'local' | 'rest'>(db.settings.activeAdapter);
  const [apiUrl, setApiUrl] = useState(db.settings.apiEndpointUrl);
  const [apiToken, setApiToken] = useState(db.settings.apiAuthToken);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastActionResult, setLastActionResult] = useState<{
    ok: boolean;
    title: string;
    message: string;
  } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    setActiveAdapter(db.settings.activeAdapter);
    setApiUrl(db.settings.apiEndpointUrl);
    setApiToken(db.settings.apiAuthToken);
  }, [db.settings.activeAdapter, db.settings.apiEndpointUrl, db.settings.apiAuthToken]);

  if (!hasDevAccess) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-md p-6 text-sm text-red-900 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
        <div>
          <p className="font-semibold">Akses Khusus Role DEVELOPER</p>
          <p className="text-xs mt-1">
            Pengaturan koneksi Google Apps Script / REST API, Auto-Setup Database, Sinkronisasi, dan Reset Sandbox dikunci untuk akun klien (Admin HRGA &amp; Staf Lapangan).
          </p>
        </div>
      </div>
    );
  }

  function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    const ok = updateDeveloperConnectionSettings({
      activeAdapter,
      apiEndpointUrl: apiUrl.trim(),
      apiAuthToken: apiToken.trim(),
    });
    if (ok) {
      setLastActionResult({
        ok: true,
        title: 'Konfigurasi disimpan',
        message: `Mode aktif: ${activeAdapter === 'rest' ? 'LIVE (Google Apps Script / REST)' : 'SANDBOX LOKAL (LocalStorage)'}.`,
      });
    }
  }

  async function execAction(action: 'ping' | 'setup' | 'pull' | 'push', label: string) {
    if (!apiUrl.trim()) {
      notify('error', 'URL belum diisi', 'Masukkan URL Web App Google Apps Script terlebih dahulu.');
      return;
    }
    setBusyAction(action);
    try {
      const res = await runDeveloperApiAction(action, apiUrl.trim(), apiToken.trim());
      setLastActionResult({
        ok: res.ok,
        title: `${label} ${res.ok ? 'Berhasil' : 'Gagal'}`,
        message: res.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white rounded-md px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Terminal className="w-5 h-5 text-blue-300 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold">
              Konsol Koneksi Database &amp; Maintenance
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Terisolasi khusus role <strong>DEVELOPER</strong>. Panel ini tidak tampil pada akun klien (Admin HRGA / Staf Lapangan).
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono uppercase tracking-wide px-2 py-1 rounded border border-slate-600 bg-slate-800 text-blue-200 shrink-0">
          {inOverlay ? 'Overlay Maintenance' : 'Mode Developer'}
        </span>
      </div>

      {!isCloudMode && !isValidRestEndpoint(db.settings) && (
        <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-950">
          <strong>Endpoint GAS belum terhubung.</strong> Aplikasi berjalan dalam mode lokal tanpa mewajibkan <span className="font-mono">VITE_API_ENDPOINT</span>, dan login awal/darurat akun <strong>Developer</strong> tetap aktif sampai URL Google Apps Script dipasang dan diuji.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {isCloudMode ? (
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Koneksi Database Supabase Cloud
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Seluruh data operasional, autentikasi, dan lampiran foto dikelola terpusat oleh Supabase Cloud.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-medium shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Aktif
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-950">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Terhubung ke Supabase Cloud</p>
                  <p className="mt-0.5 text-emerald-900">
                    Aplikasi tidak memerlukan input URL Google Apps Script atau <span className="font-mono">VITE_API_ENDPOINT</span>. Sinkronisasi real-time antar perangkat dan keamanan RLS aktif.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => {
                    setBusyAction('ping');
                    void hrgaService
                      .pingCloud()
                      .then((res) => {
                        setLastActionResult({
                          ok: res.ok,
                          title: res.ok ? `Koneksi Supabase Normal (${res.latencyMs} ms)` : 'Uji Koneksi Gagal',
                          message: res.message,
                        });
                      })
                      .finally(() => setBusyAction(null));
                  }}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'ping' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4" />
                  )}
                  Uji Koneksi Supabase
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => {
                    setBusyAction('pull');
                    setLastActionResult(null);
                    void refreshFromCloud(true).finally(() => setBusyAction(null));
                  }}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-xs font-medium text-blue-900 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'pull' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  Sinkronkan Ulang Data
                </button>
              </div>

              {lastActionResult && (
                <div
                  className={`flex items-start gap-2.5 p-3 rounded-md border text-xs ${
                    lastActionResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {lastActionResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                  )}
                  <div>
                    <p className="font-semibold">{lastActionResult.title}</p>
                    <p className="mt-0.5">{lastActionResult.message}</p>
                  </div>
                </div>
              )}
            </div>
          </section>
        ) : (
        /* Main API / GAS Config Form */
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-8 bg-white border border-slate-200 rounded-md overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Koneksi Google Apps Script / REST API
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap permintaan mengirim envelope validasi role DEVELOPER dan token sesi aktif.
            </p>
          </div>

          <div className="p-5 space-y-5">
            {/* Mode Switch */}
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">Mode Operasi Database</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label
                  className={`p-3 rounded-md border cursor-pointer ${
                    activeAdapter === 'local'
                      ? 'border-blue-800 bg-blue-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="dev-adapter"
                      checked={activeAdapter === 'local'}
                      onChange={() => setActiveAdapter('local')}
                      className="accent-blue-800"
                    />
                    <span className="text-sm font-medium text-slate-900">
                      Sandbox Lokal (LocalStorage)
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 pl-5">
                    Untuk demo/uji coba tanpa menulis ke Google Sheets klien.
                  </p>
                </label>

                <label
                  className={`p-3 rounded-md border cursor-pointer ${
                    activeAdapter === 'rest'
                      ? 'border-blue-800 bg-blue-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="dev-adapter"
                      checked={activeAdapter === 'rest'}
                      onChange={() => setActiveAdapter('rest')}
                      className="accent-blue-800"
                    />
                    <span className="text-sm font-medium text-slate-900">
                      Live Backend (GAS / REST)
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 pl-5">
                    Terhubung ke endpoint Google Sheets &amp; Drive Web App.
                  </p>
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="dev-gas-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                URL Web App Google Apps Script / Endpoint API
              </label>
              <input
                id="dev-gas-url"
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="dev-gas-token" className="block text-xs font-medium text-slate-700 mb-1.5">
                API Key / Secret Token Endpoint
              </label>
              <input
                id="dev-gas-token"
                type="password"
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                placeholder="Token otorisasi webhook / GAS backend"
                className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm font-mono text-slate-900"
              />
            </div>

            {/* Action Buttons: Ping, Setup, Pull, Push */}
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <p className="text-xs font-medium text-slate-700">Operasi Endpoint &amp; Sinkronisasi</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void execAction('ping', 'Uji Koneksi (Ping)')}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'ping' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4" />
                  )}
                  Uji Koneksi (Ping)
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void execAction('setup', 'Auto-Setup Database')}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'setup' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <DatabaseZap className="w-4 h-4" />
                  )}
                  Inisialisasi / Auto-Setup DB
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void execAction('pull', 'Pull Sinkronisasi')}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-xs font-medium text-blue-900 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'pull' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudDownload className="w-4 h-4" />
                  )}
                  Pull Data dari Server
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void execAction('push', 'Push Sinkronisasi')}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-xs font-medium text-blue-900 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'push' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudUpload className="w-4 h-4" />
                  )}
                  Push Data ke Server
                </button>
              </div>
            </div>

            {lastActionResult && (
              <div
                className={`flex items-start gap-2.5 p-3 rounded-md border text-xs ${
                  lastActionResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {lastActionResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                )}
                <div>
                  <p className="font-semibold">{lastActionResult.title}</p>
                  <p className="mt-0.5">{lastActionResult.message}</p>
                </div>
              </div>
            )}

            {db.settings.lastConnectionTest && !lastActionResult && (
              <div
                className={`flex items-start gap-2.5 p-3 rounded-md border text-xs ${
                  db.settings.lastConnectionTest.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {db.settings.lastConnectionTest.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                )}
                <div>
                  <p className="font-medium">{db.settings.lastConnectionTest.message}</p>
                  <p className="opacity-75 mt-0.5">
                    Terakhir diuji:{' '}
                    {new Date(db.settings.lastConnectionTest.testedAt).toLocaleString('id-ID')}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs sm:text-sm font-medium text-white cursor-pointer"
            >
              Simpan Konfigurasi Endpoint
            </button>
          </div>
        </form>
        )}

        {/* Sandbox / Production Reset Card (Developer Only) */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {isCloudMode
                ? 'Ringkasan Data Cloud'
                : isDemoMode
                  ? 'Data Sandbox & Reset'
                  : 'Data Operasional & Reset'}
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {isCloudMode
                ? 'Jumlah data aktif di Supabase Cloud saat ini. Demi keamanan data produksi klien, pengosongan database tidak dijalankan dari browser.'
                : isDemoMode
                  ? 'Pulihkan seluruh database uji coba lokal ke data awal. Tindakan ini dicatat ke Audit Log dengan label DEVELOPER.'
                  : 'Kosongkan seluruh data operasional lokal kembali ke kondisi awal bersih tanpa data contoh. Tindakan ini dicatat ke Audit Log dengan label DEVELOPER.'}
            </p>
          </div>

          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1 font-mono tabular-nums">
            <p>Armada: {db.vehicles.length} unit</p>
            <p>Pajak &amp; KIR: {(db.taxRecords ?? []).length} jadwal</p>
            <p>Audit Lapangan: {(db.fieldAudits ?? []).length} audit</p>
            <p>Log Servis: {db.fleetLogs.length} catatan</p>
            <p>Peminjaman: {db.vehicleLoans.length} log</p>
            <p>Audit Kunci: {db.spareKeyLogs.length} log</p>
            <p>Tiket Gedung: {db.buildingTickets.length} tiket</p>
          </div>

          <ExportDatabaseButton variant="full" />

          {isCloudMode ? (
            <p className="text-[11px] text-slate-500 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              Untuk reset atau pembersihan data produksi, gunakan <strong>Supabase Dashboard / SQL Editor</strong> secara langsung.
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md border border-red-300 bg-white hover:bg-red-50 text-xs sm:text-sm font-medium text-red-700 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {isDemoMode ? 'Reset Data Sandbox' : 'Kosongkan Data Operasional'}
            </button>
          )}
        </aside>
      </div>

      {/* System / Developer Audit Log */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Audit Log Sistem &amp; Koneksi Database ({db.systemAuditLogs?.length ?? 0})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Catatan perubahan URL/mode endpoint, uji koneksi, auto-setup, sinkronisasi, dan reset sandbox.
          </p>
        </div>
        {!db.systemAuditLogs || db.systemAuditLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada aktivitas konfigurasi atau sinkronisasi yang tercatat.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 text-xs">
            {db.systemAuditLogs.slice(0, 25).map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-900 text-white leading-none">
                      {log.performedRole}
                    </span>
                    <span className="font-medium text-slate-900">{log.action}</span>
                    <span
                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded border leading-none ${
                        log.status === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {log.status === 'success' ? 'Sukses' : 'Gagal'}
                    </span>
                  </div>
                  <p className="text-slate-600">{log.details}</p>
                  <p className="text-slate-400">Oleh: {log.performedBy}</p>
                </div>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {new Date(log.timestamp).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={resetConfirmOpen}
        title={isDemoMode ? 'Reset Seluruh Data Sandbox?' : 'Kosongkan Seluruh Data Operasional?'}
        description={
          isDemoMode
            ? 'Seluruh unit, log servis, peminjaman, audit kunci, dan tiket bangunan di browser akan dikembalikan ke data awal. Tindakan ini tercatat pada Audit Log DEVELOPER.'
            : 'Seluruh unit, log servis, peminjaman, audit kunci, dan tiket bangunan di penyimpanan lokal akan dihapus hingga bersih. Tindakan ini tercatat pada Audit Log DEVELOPER.'
        }
        confirmLabel={isDemoMode ? 'Ya, Reset Sandbox' : 'Ya, Kosongkan Data'}
        tone="danger"
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          resetSandboxData();
          setResetConfirmOpen(false);
        }}
      />
    </div>
  );
}
