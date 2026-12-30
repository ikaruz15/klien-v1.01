import { AlertTriangle, CheckCircle2, KeyRound, MinusCircle, Wrench, XCircle } from 'lucide-react';
import type { SpareKeyState, VehicleAvailabilityStatus } from '../../types/hrga';

export function AvailabilityBadge({ status }: { status: VehicleAvailabilityStatus }) {
  switch (status) {
    case 'Tersedia di Garasi':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          Tersedia di Garasi
        </span>
      );
    case 'Sedang Dipinjam':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 whitespace-nowrap shrink-0">
          <KeyRound className="w-3 h-3 shrink-0" />
          Sedang Dipinjam
        </span>
      );
    case 'Servis/Bengkel':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
          <Wrench className="w-3 h-3 shrink-0" />
          Servis/Bengkel
        </span>
      );
    case 'Nonaktif':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
          <MinusCircle className="w-3 h-3 shrink-0" />
          Nonaktif
        </span>
      );
  }
}

export function SpareKeyBadge({ state }: { state: SpareKeyState }) {
  switch (state) {
    case 'Ada':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          Ada
        </span>
      );
    case 'Tidak Ada':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          Tidak Ada
        </span>
      );
    case 'Hilang':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap shrink-0">
          <XCircle className="w-3 h-3 shrink-0" />
          Hilang
        </span>
      );
  }
}

export function ActiveLoanBadge({
  label,
  dateLabel,
  compact = false,
}: {
  label: string;
  dateLabel?: string;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 text-blue-900 font-medium max-w-full ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
      title={dateLabel ? `${label} · ${dateLabel}` : label}
    >
      <KeyRound className={compact ? 'w-2.5 h-2.5 shrink-0 text-blue-700' : 'w-3 h-3 shrink-0 text-blue-700'} />
      <span className="truncate">{label}</span>
      {dateLabel && (
        <span className="text-blue-700/90 font-normal whitespace-nowrap shrink-0">
          · {dateLabel}
        </span>
      )}
    </span>
  );
}

