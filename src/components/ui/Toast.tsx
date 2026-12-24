import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useHrga();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-96 pointer-events-none"
    >
      {toasts.map((toast) => {
        const styleMap = {
          success: {
            border: 'border-emerald-200 bg-white text-slate-900',
            icon: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />,
          },
          error: {
            border: 'border-red-200 bg-white text-slate-900',
            icon: <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />,
          },
          warning: {
            border: 'border-amber-200 bg-white text-slate-900',
            icon: <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />,
          },
          info: {
            border: 'border-slate-300 bg-white text-slate-900',
            icon: <Info className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />,
          },
        }[toast.type];

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-md border ${styleMap.border} shadow-sm`}
          >
            {styleMap.icon}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug text-slate-900">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="p-1 -m-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
