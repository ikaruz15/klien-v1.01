import { useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, LogOut, Terminal } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { SANDBOX_DEV_DEMO_HINT } from '../../services/authService';
import { DeveloperConsolePanel } from './DeveloperConsolePanel';

/**
 * Full-screen maintenance overlay allowing a Developer to inspect & configure
 * GAS/API connections during a client demo without disrupting the client's session.
 */
export function DevMaintenanceOverlay() {
  const {
    db,
    devConsoleOpen,
    devSession,
    closeDevConsole,
    loginDeveloperMaintenance,
    logoutDeveloperMaintenance,
  } = useHrga();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!devConsoleOpen) return null;

  const isLocalSandbox = db.settings.activeAdapter !== 'rest';

  async function handleDevLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await loginDeveloperMaintenance(username, password);
      setUsername('');
      setPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verifikasi Developer gagal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Konsol Maintenance Developer"
    >
      {/* Top Maintenance Bar */}
      <header className="sticky top-0 z-10 h-14 bg-slate-900 text-white px-4 lg:px-8 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Terminal className="w-4 h-4 text-blue-300 shrink-0" />
          <span className="text-sm font-semibold truncate">
            Mode Maintenance Developer
          </span>
          {devSession && (
            <span className="hidden sm:inline text-xs font-mono text-slate-300">
              (@{devSession.user.username})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {devSession && (
            <button
              type="button"
              onClick={() => void logoutDeveloperMaintenance()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-600 hover:bg-slate-800 text-xs font-medium text-slate-100 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Dev
            </button>
          )}
          <button
            type="button"
            onClick={closeDevConsole}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white text-slate-900 hover:bg-slate-100 text-xs font-medium cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Sesi Klien
          </button>
        </div>
      </header>

      <div className="flex-1 w-full max-w-6xl mx-auto p-4 lg:p-8">
        {!devSession ? (
          <div className="max-w-sm mx-auto mt-8 space-y-4">
            <form
              onSubmit={handleDevLogin}
              className="bg-white border border-slate-200 rounded-md p-6 space-y-4"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Verifikasi Akses Developer
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Sesi kerja klien tetap berjalan di latar belakang dan tidak akan terganggu.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Username Developer
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="developer"
                  className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password developer"
                    className="w-full h-10 pl-3 pr-10 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Lihat password"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Buka Konsol Developer
              </button>
            </form>

            {isLocalSandbox && (
              <div className="bg-white border border-slate-200 rounded-md p-4 text-xs flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-800">Akun Dev Sandbox</p>
                  <p className="font-mono text-slate-500 mt-0.5">
                    {SANDBOX_DEV_DEMO_HINT.username} / {SANDBOX_DEV_DEMO_HINT.code}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUsername(SANDBOX_DEV_DEMO_HINT.username);
                    setPassword(SANDBOX_DEV_DEMO_HINT.code);
                    setErrorMsg(null);
                  }}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  Isi
                </button>
              </div>
            )}
          </div>
        ) : (
          <DeveloperConsolePanel inOverlay />
        )}
      </div>
    </div>
  );
}
