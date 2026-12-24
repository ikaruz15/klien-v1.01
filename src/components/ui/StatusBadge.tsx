import { CheckCircle2, Clock, Lock, Wrench, CircleDot } from 'lucide-react';
import type { TicketStatus } from '../../types/hrga';

interface StatusBadgeProps {
  status: TicketStatus;
  showLockWhenApproved?: boolean;
}

export function StatusBadge({ status, showLockWhenApproved = false }: StatusBadgeProps) {
  switch (status) {
    case 'Baru':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200 whitespace-nowrap shrink-0">
          <CircleDot className="w-3 h-3 text-slate-600 shrink-0" />
          Baru
        </span>
      );
    case 'Proses':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 whitespace-nowrap shrink-0">
          <Wrench className="w-3 h-3 text-blue-700 shrink-0" />
          Proses
        </span>
      );
    case 'Menunggu Verifikasi':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
          <Clock className="w-3 h-3 text-amber-700 shrink-0" />
          Menunggu Verifikasi
        </span>
      );
    case 'Selesai / Disetujui':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
          {showLockWhenApproved ? (
            <Lock className="w-3 h-3 text-emerald-700 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" />
          )}
          Selesai / Disetujui
        </span>
      );
  }
}
