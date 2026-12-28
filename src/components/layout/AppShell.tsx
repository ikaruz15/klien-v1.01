import { useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  Car,
  ClipboardList,
  Database,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  Terminal,
  UserCheck,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import type { NavPage } from '../../types/hrga';
import { getRoleLabel, getRoleShortLabel, isAdminOrDev, isDeveloper } from '../../utils/permissions';
import { savePersistedUiState } from '../../utils/sessionState';
import { isDemoMode } from '../../utils/appConfig';
import {
  DEFAULT_LOGO_URL,
  resolveAppName,
  resolveLogoUrl,
  resolveOrgName,
} from '../../utils/branding';

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Beranda', icon: LayoutDashboard },
  { id: 'fleet', label: 'Armada', shortLabel: 'Armada', icon: Car },
  { id: 'sparekeys', label: 'Cek Kunci Cadangan', shortLabel: 'Kunci', icon: KeyRound },
  { id: 'building', label: 'Bangunan & Fasilitas', shortLabel: 'Bangunan', icon: Building2 },
  { id: 'history', label: 'Rekap Riwayat', shortLabel: 'Riwayat', icon: ClipboardList },
  { id: 'settings', label: 'Pengaturan', shortLabel: 'Aturan', icon: Settings },
];

const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard Operasional',
  fleet: 'Armada Kendaraan',
  sparekeys: 'Cek Kunci Cadangan',
  building: 'Bangunan & Fasilitas',
  history: 'Rekap Riwayat & Ekspor',
  settings: 'Pengaturan & Master Data',
};

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const {
    db,
    role,
    currentUser,
    logout,
    activePage,
    navigate,
    dueAlerts,
    spareKeyAlerts,
    goToVehicle,
    goToBuildingReport,
    notify,
    isCloudMode,
  } = useHrga();

  const isDev = isDeveloper(role);
  const canApprove = isAdminOrDev(role);
  const appName = resolveAppName(db.settings);
  const orgName = resolveOrgName(db.settings);
  const customLogo = resolveLogoUrl(db.settings);
  const [logoFallback, setLogoFallback] = useState(false);
  useEffect(() => {
    setLogoFallback(false);
  }, [customLogo]);
  const activeLogoSrc = !logoFallback && customLogo ? customLogo : DEFAULT_LOGO_URL;

  const pendingApprovalsCount =
    db.fleetLogs.filter((l) => l.status === 'Menunggu Verifikasi').length +
    db.buildingTickets.filter((t) => t.status === 'Menunggu Verifikasi').length;

  function renderHeaderAction() {
    if (activePage === 'fleet') {
      return (
        <button
          type="button"
          onClick={() => {
            const firstId = db.vehicles[0]?.id;
            if (firstId) {
              goToVehicle(firstId, true);
            } else if (canApprove) {
              savePersistedUiState({ settingsTab: 'import' });
              navigate('settings');
              notify('info', 'Belum ada unit armada', 'Silakan import data Excel/CSV atau tambahkan unit armada terlebih dahulu.');
            } else {
              notify('info', 'Belum ada unit armada', 'Menunggu Admin HRGA menambahkan data armada.');
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4 shrink-0" />
          Catat Servis
        </button>
      );
    }
    if (activePage === 'building') {
      return (
        <button
          type="button"
          onClick={() => goToBuildingReport(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4 shrink-0" />
          Lapor Kerusakan
        </button>
      );
    }
    if (activePage === 'dashboard') {
      return (
        <button
          type="button"
          onClick={() => goToBuildingReport(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4 shrink-0" />
          Laporan Baru
        </button>
      );
    }
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30 no-print-on-card">
        {/* Brand */}
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <img
              src={activeLogoSrc}
              alt={`Logo ${appName}`}
              referrerPolicy="no-referrer"
              onError={() => setLogoFallback(true)}
              className="h-7 w-7 object-contain rounded shrink-0"
            />
            <span className="text-lg font-bold tracking-tight text-slate-900 truncate">
              {appName}
            </span>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            const badgeCount =
              item.id === 'fleet'
                ? dueAlerts.filter((a) => a.severity !== 'upcoming').length
                : item.id === 'sparekeys'
                  ? spareKeyAlerts.length
                  : item.id === 'history' && canApprove
                    ? pendingApprovalsCount
                    : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-blue-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-blue-800' : 'text-slate-400'}`}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums rounded px-1.5 py-0.5 leading-none border ${
                      item.id === 'sparekeys' &&
                      spareKeyAlerts.some((a) => a.spareKeyState === 'Hilang')
                        ? 'text-red-700 bg-red-50 border-red-200'
                        : 'text-amber-800 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Logged-in User Identity & Logout */}
        <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/70">
          {currentUser && (
            <div className="space-y-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded border border-slate-200 bg-white flex items-center justify-center shrink-0">
                  {isDev ? (
                    <Terminal className="w-4 h-4 text-slate-900" />
                  ) : canApprove ? (
                    <ShieldCheck className="w-4 h-4 text-blue-800" />
                  ) : (
                    <UserCheck className="w-4 h-4 text-slate-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {currentUser.fullName}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    @{currentUser.username}
                  </p>
                  <p
                    className={`text-[11px] font-medium mt-0.5 ${
                      isDev ? 'text-slate-900' : 'text-blue-800'
                    }`}
                  >
                    {getRoleLabel(role)}
                  </p>
                </div>
              </div>

              {isDev ? (
                <button
                  type="button"
                  onClick={() => {
                    savePersistedUiState({ settingsTab: 'developer' });
                    navigate('settings');
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white cursor-pointer transition-colors"
                >
                  <Terminal className="w-3.5 h-3.5 shrink-0" />
                  Konsol Developer
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                Keluar (Logout)
              </button>
            </div>
          )}

          <div className="flex items-start justify-between gap-2 pt-2 border-t border-slate-200/80">
            <div className="flex items-start gap-2 min-w-0">
              <Database className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-700 leading-tight">
                  {isCloudMode
                    ? 'Supabase Cloud'
                    : db.settings.activeAdapter === 'rest'
                      ? 'Endpoint API Aktif'
                      : isDemoMode
                        ? 'Mode Sandbox Lokal'
                        : 'Penyimpanan Lokal'}
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {orgName}
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 h-13 lg:h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print-on-card">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden flex items-center gap-1.5 text-sm font-bold text-slate-900 whitespace-nowrap shrink-0">
              <img
                src={activeLogoSrc}
                alt={`Logo ${appName}`}
                referrerPolicy="no-referrer"
                onError={() => setLogoFallback(true)}
                className="h-6 w-6 object-contain rounded shrink-0"
              />
              <span className="truncate max-w-[130px]">{appName}</span>
            </span>
            <span className="lg:hidden text-slate-300" aria-hidden="true">/</span>
            <img
              src={activeLogoSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setLogoFallback(true)}
              className="hidden lg:block h-6 w-6 object-contain rounded shrink-0"
            />
            <h1 className="text-sm lg:text-base font-semibold text-slate-900 truncate">
              {PAGE_TITLES[activePage]}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {renderHeaderAction()}
            <button
              type="button"
              onClick={() => void logout()}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer transition-colors"
              title="Keluar dari sesi login"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              Logout
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-8 py-5 lg:py-6 pb-20 lg:pb-8 max-w-7xl w-full mx-auto">
          <div className="lg:hidden mb-4 pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 no-print-on-card">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {currentUser?.fullName}
                <span className="font-mono font-normal text-slate-500">
                  {' '}
                  (@{currentUser?.username})
                </span>
              </p>
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                <span>{getRoleShortLabel(role)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {isCloudMode
                    ? 'Supabase Cloud'
                    : db.settings.activeAdapter === 'rest'
                      ? 'Mode API'
                      : isDemoMode
                        ? 'Sandbox Lokal'
                        : 'Penyimpanan Lokal'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isDev && (
                <button
                  type="button"
                  onClick={() => {
                    savePersistedUiState({ settingsTab: 'developer' });
                    navigate('settings');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-900 text-xs font-medium text-white cursor-pointer"
                  title="Buka Konsol Developer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Dev
                </button>
              )}
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:text-red-700 hover:border-red-200 cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </div>

          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (6 tabs fit comfortably with short labels) */}
      <nav
        aria-label="Navigasi bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 pb-safe no-print-on-card"
      >
        <div className="grid grid-cols-6 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                  active ? 'text-blue-800' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
