import { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { isSupabaseConfigured } from '../../utils/appConfig';
import { resolveAppName, resolveLogoUrl, resolveOrgName } from '../../utils/branding';

export function LoginPage() {
  const { db, login } = useHrga();
  const appName = resolveAppName(db.settings);
  const orgName = resolveOrgName(db.settings);
  const logoSrc = resolveLogoUrl(db.settings);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg(
        isSupabaseConfigured
          ? 'Username atau email dan password wajib diisi.'
          : 'Username dan password wajib diisi.'
      );
      return;
    }
    setSubmitting(true);
    try {
      await login(identifier, password, false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke aplikasi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-slate-50">
      <div className="w-full max-w-sm space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-1">
          {logoSrc && (
            <img
              src={logoSrc}
              alt={`Logo ${appName}`}
              className="h-12 w-auto max-w-[180px] mx-auto object-contain mb-2"
            />
          )}
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{appName}</h1>
          <p className="text-sm text-slate-600">{orgName}</p>
          <p className="text-xs text-slate-500">Pemantauan Armada &amp; Bangunan</p>
        </div>

        {/* Single Unified Login Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-md p-6 space-y-4"
        >
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">Masuk ke Sistem</h2>
            <p className="text-xs text-slate-500">
              {isSupabaseConfigured
                ? 'Masukkan username atau email dan password akun Anda untuk melanjutkan.'
                : 'Masukkan username dan password akun Anda untuk melanjutkan.'}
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
              htmlFor="login-identifier"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              {isSupabaseConfigured ? 'Username atau Email' : 'Username'}
            </label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              autoFocus
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={
                isSupabaseConfigured ? 'Masukkan username atau email' : 'Masukkan username'
              }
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
            className="w-full h-11 sm:h-10 inline-flex items-center justify-center gap-2 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-sm font-medium disabled:opacity-60 cursor-pointer transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            {submitting ? 'Memverifikasi...' : 'Masuk'}
          </button>
        </form>

        <p className="text-center text-xs text-slate-500">
          Hubungi Admin HRGA jika Anda belum memiliki akun atau lupa password.
        </p>
      </div>
    </div>
  );
}
