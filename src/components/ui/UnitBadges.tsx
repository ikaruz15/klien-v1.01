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
