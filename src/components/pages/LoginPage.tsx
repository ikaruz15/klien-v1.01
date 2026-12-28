import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Lock,
  LogIn,
  User,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { isSupabaseConfigured } from '../../utils/appConfig';
import {
  DEFAULT_LOGO_URL,
  DEFAULT_ORG_NAME,
  resolveAppName,
  resolveLogoUrl,
  resolveOrgName,
} from '../../utils/branding';

export function LoginPage() {
  const { db, login } = useHrga();
  const appName = resolveAppName(db.settings);
  const orgName = resolveOrgName(db.settings);
  const customLogo = resolveLogoUrl(db.settings);
  const [logoFallback, setLogoFallback] = useState(false);
  useEffect(() => {
    setLogoFallback(false);
  }, [customLogo]);
  const activeLogoSrc = !logoFallback && customLogo ? customLogo : DEFAULT_LOGO_URL;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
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

  const currentYear = new Date().getFullYear();

  return (
    <div className="relative min-h-screen flex flex-col justify-center items-center px-4 py-8 sm:px-6 sm:py-12 overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#152238] to-[#1E293B]">
      {/* Subtle architectural blueprint grid background */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 opacity-[0.07] bg-[linear-gradient(to_right,#cbd5e1_1px,transparent_1px),linear-gradient(to_bottom,#cbd5e1_1px,transparent_1px)] bg-[size:48px_48px]"
      />
      {/* Restrained corporate ambient lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute -top-32 -left-24 w-96 h-96 rounded-full bg-blue-600/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center rounded-2xl p-1.5 bg-white/5 border border-white/10 shadow-xl">
            <img
              src={activeLogoSrc}
              alt={`Logo ${appName}`}
              referrerPolicy="no-referrer"
              onError={() => setLogoFallback(true)}
              className="h-14 w-14 sm:h-16 sm:w-16 object-contain rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {appName}
            </h1>
            <p className="text-sm font-medium text-slate-300">
              Manajemen Armada, Fasilitas &amp; Vendor
            </p>
            {orgName !== DEFAULT_ORG_NAME && (
              <p className="text-xs text-amber-300/90 tracking-wide">{orgName}</p>
            )}
          </div>
        </div>

        {/* Frosted Glass Login Card with Semi-Transparent Logo Watermark */}
        <div className="relative overflow-hidden backdrop-blur-md bg-white/10 border border-white/20 rounded-2xl shadow-2xl p-6 md:p-8 max-w-md w-full mx-auto">
          {/* Background watermark logo */}
          <img
            src={activeLogoSrc}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setLogoFallback(true)}
            className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 sm:w-64 sm:h-64 object-contain opacity-10 md:opacity-15"
          />

          <form onSubmit={handleSubmit} className="relative z-10 space-y-4">
            <div className="space-y-1 pb-1">
              <h2 className="text-base font-semibold text-white">Masuk ke Sistem</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isSupabaseConfigured
                  ? 'Masukkan username atau email dan password akun Anda untuk melanjutkan.'
                  : 'Masukkan username dan password akun Anda untuk melanjutkan.'}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-400/40 bg-red-950/60 px-3 py-2.5 text-xs text-red-100"
              >
                <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="login-identifier"
                className="block text-xs font-medium text-slate-100 mb-1.5"
              >
                {isSupabaseConfigured ? 'Username atau Email' : 'Username'}
              </label>
              <div className="relative">
                <User
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                />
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
                  className="w-full h-11 sm:h-10 pl-10 pr-3 rounded-lg border border-white/20 bg-slate-900/55 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/35 focus:border-amber-400 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-100 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full h-11 sm:h-10 pl-10 pr-10 rounded-lg border border-white/20 bg-slate-900/55 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/35 focus:border-amber-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 sm:h-10 mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 text-sm font-semibold shadow-lg shadow-amber-500/20 disabled:opacity-60 cursor-pointer transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              {submitting ? 'Memverifikasi...' : 'Masuk'}
            </button>

            <div className="pt-2 border-t border-white/10 text-center space-y-2">
              <button
                type="button"
                onClick={() => setShowHelp((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 underline-offset-2 hover:underline cursor-pointer transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                Butuh bantuan atau lupa password?
              </button>
              {showHelp && (
                <p className="text-xs text-slate-200 bg-slate-900/50 border border-white/15 rounded-lg px-3 py-2 text-left leading-relaxed">
                  Untuk pendaftaran akun baru atau reset kata sandi, silakan hubungi Admin HRGA atau
                  tim pengelola sistem perusahaan Anda.
                </p>
              )}
            </div>
          </form>
        </div>

        {/* Footer */}
        <footer className="text-center text-xs text-slate-400 space-y-0.5">
          <p>
            &copy; {currentYear} {appName}
            {orgName !== DEFAULT_ORG_NAME ? ` · ${orgName}` : ''}
          </p>
          <p className="text-[11px] text-slate-500">
            Sistem Operasional Armada, Fasilitas &amp; Vendor
          </p>
        </footer>
      </div>
    </div>
  );
}
