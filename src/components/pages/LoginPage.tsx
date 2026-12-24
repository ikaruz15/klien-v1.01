import { useState } from 'react';
import {
  AlertCircle,
  Database,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Terminal,
  UserCheck,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import {
  SANDBOX_CLIENT_DEMO_HINT,
  SANDBOX_DEV_DEMO_HINT,
} from '../../services/authService';
import { loadPersistedUiState, savePersistedUiState } from '../../utils/sessionState';

export function LoginPage() {
  const { db, login } = useHrga();
  const [loginMode, setLoginMode] = useState<'client' | 'developer'>(
    () => loadPersistedUiState().loginMode
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isLocalSandbox = db.settings.activeAdapter !== 'rest';
  const isDevMode = loginMode === 'developer';

  function switchMode(next: 'client' | 'developer') {
    setLoginMode(next);
    setErrorMsg(null);
    setUsername('');
    setPassword('');
    savePersistedUiState({ loginMode: next });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg('Username dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      await login(username, password, isDevMode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke aplikasi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`min-h-screen flex flex-col justify-center items-center px-4 py-10 transition-colors ${
        isDevMode ? 'bg-slate-900' : 'bg-slate-50'
      }`}
    >
      <div className="w-full max-w-sm space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-1">
          <h1
            className={`text-2xl font-bold tracking-tight ${
              isDevMode ? 'text-white' : 'text-slate-900'
            }`}
          >
            HRGA Ops
          </h1>
          <p className={`text-sm ${isDevMode ? 'text-slate-300' : 'text-slate-600'}`}>
            {db.settings.organizationName}
          </p>
          <p className={`text-xs ${isDevMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {isDevMode ? 'Akses Khusus Developer / Maintenance' : 'Pemantauan Armada & Bangunan'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          className={`grid grid-cols-2 p-1 rounded-md text-xs font-medium ${
            isDevMode ? 'bg-slate-800 border border-slate-700' : 'bg-slate-200/80'
          }`}
        >
          <button
            type="button"
            onClick={() => switchMode('client')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded cursor-pointer transition-colors ${
              !isDevMode
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Login Klien
          </button>
          <button
            type="button"
            onClick={() => switchMode('developer')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded cursor-pointer transition-colors ${
              isDevMode
                ? 'bg-slate-950 text-blue-200 border border-slate-600'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Developer
          </button>
        </div>

        {/* Login Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-md p-6 space-y-4"
        >
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">
              {isDevMode ? 'Masuk Konsol Developer' : 'Masuk ke Sistem'}
            </h2>
            <p className="text-xs text-slate-500">
              {isDevMode
                ? 'Dilindungi kredensial role DEVELOPER untuk konfigurasi GAS/API & maintenance.'
                : 'Gunakan akun Admin HRGA atau Staf Lapangan Anda.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900"
            >
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isDevMode ? 'Contoh: developer' : 'Contoh: admin'}
              className="w-full h-11 sm:h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full h-11 sm:h-10 pl-3 pr-10 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className={`w-full h-11 sm:h-10 inline-flex items-center justify-center gap-2 rounded-md text-white text-sm font-medium disabled:opacity-60 cursor-pointer transition-colors ${
              isDevMode ? 'bg-slate-900 hover:bg-slate-800' : 'bg-blue-800 hover:bg-blue-900'
            }`}
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isDevMode ? (
              <Terminal className="w-4 h-4" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            {submitting
              ? 'Memverifikasi...'
              : isDevMode
                ? 'Masuk sebagai Developer'
                : 'Masuk'}
          </button>
        </form>

        {/* Demo Account Reference (only shown in Local Sandbox Mode) */}
        {isLocalSandbox ? (
          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <Database className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>
                {isDevMode
                  ? 'Akun Uji Coba Developer (Sandbox Lokal)'
                  : 'Akun Uji Coba Klien (Mode Sandbox Lokal)'}
              </span>
            </div>
            {isDevMode ? (
              <div className="py-1 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800">{SANDBOX_DEV_DEMO_HINT.role}</p>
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
                  className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap cursor-pointer shrink-0"
                >
                  Isi
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {SANDBOX_CLIENT_DEMO_HINT.map((acc) => (
                  <div
                    key={acc.username}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800">{acc.role}</p>
                      <p className="font-mono text-slate-500 mt-0.5">
                        {acc.username} / {acc.code}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUsername(acc.username);
                        setPassword(acc.code);
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium whitespace-nowrap cursor-pointer shrink-0"
                    >
                      Isi
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {isDevMode
                ? 'Hanya menampilkan kredensial maintenance pada mode Sandbox lokal.'
                : 'Pengaturan koneksi Google Apps Script / REST hanya dapat diakses melalui tab Developer.'}
            </p>
          </div>
        ) : (
          <p className={`text-center text-xs ${isDevMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Terhubung ke endpoint autentikasi eksternal.
          </p>
        )}
      </div>
    </div>
  );
}
