import { AlertCircle, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { HrgaProvider, useHrga } from './context/HrgaContext';
import { AppShell } from './components/layout/AppShell';
import { ToastContainer } from './components/ui/Toast';
import { DashboardPage } from './components/pages/DashboardPage';
import { FleetPage } from './components/pages/FleetPage';
import { SpareKeysPage } from './components/pages/SpareKeysPage';
import { BuildingPage } from './components/pages/BuildingPage';
import { HistoryPage } from './components/pages/HistoryPage';
import { SettingsPage } from './components/pages/SettingsPage';

import { LoginPage } from './components/pages/LoginPage';
import { DevMaintenanceOverlay } from './components/settings/DevMaintenanceOverlay';

function HrgaAppContent() {
  const {
    activePage,
    currentUser,
    authReady,
    isCloudMode,
    cloudLoading,
    cloudError,
    isSyncing,
    isOnline,
    refreshFromCloud,
  } = useHrga();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-2 p-4">
        <Loader2 className="w-5 h-5 animate-spin text-blue-800" />
        <p className="text-sm text-slate-600">Memuat sesi kerja HRGA...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  if (isCloudMode && cloudLoading && !cloudError) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-2 p-4">
        <Loader2 className="w-5 h-5 animate-spin text-blue-800" />
        <p className="text-sm font-medium text-slate-800">Menyinkronkan data dari cloud...</p>
        <p className="text-xs text-slate-500">Mohon tunggu sebentar</p>
      </div>
    );
  }

  return (
    <>
      <AppShell>
        {isCloudMode && !isOnline && (
          <div className="mb-4 flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 no-print-on-card">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-800" />
            <span>
              Koneksi internet terputus. Anda tetap dapat melihat data yang sudah dimuat, tetapi penyimpanan perubahan ditunda sampai internet kembali aktif.
            </span>
          </div>
        )}

        {isCloudMode && cloudError && isOnline && (
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900 no-print-on-card">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{cloudError}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshFromCloud(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-red-300 bg-white hover:bg-red-50 text-xs font-medium text-red-800 self-start sm:self-center shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Coba Lagi
            </button>
          </div>
        )}

        {isCloudMode && isSyncing && (
          <div className="mb-3 flex items-center gap-2 text-xs text-slate-500 no-print-on-card">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-800" />
            <span>Menyimpan perubahan ke database cloud...</span>
          </div>
        )}

        {activePage === 'dashboard' && <DashboardPage />}
        {activePage === 'fleet' && <FleetPage />}
        {activePage === 'sparekeys' && <SpareKeysPage />}
        {activePage === 'building' && <BuildingPage />}
        {activePage === 'history' && <HistoryPage />}
        {activePage === 'settings' && <SettingsPage />}
      </AppShell>
      <DevMaintenanceOverlay />
      <div className="no-print-on-card">
        <ToastContainer />
      </div>
    </>
  );
}

export default function App() {
  return (
    <HrgaProvider>
      <HrgaAppContent />
    </HrgaProvider>
  );
}
