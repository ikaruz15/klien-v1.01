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
  const { activePage, currentUser, authReady } = useHrga();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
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

  return (
    <>
      <AppShell>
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
