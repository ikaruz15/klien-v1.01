import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import { hrgaService } from '../../services/hrgaService';
import { isAdminOrDev } from '../../utils/permissions';

interface ExportDatabaseButtonProps {
  className?: string;
  label?: string;
  variant?: 'default' | 'primary' | 'full';
}

export function ExportDatabaseButton({
  className = '',
  label = 'Export Database (.xlsx)',
  variant = 'default',
}: ExportDatabaseButtonProps) {
  const { db, role, session, isCloudMode, notify } = useHrga();
  const [exporting, setExporting] = useState(false);

  if (!isAdminOrDev(role)) return null;

  function handleExport() {
    if (!isAdminOrDev(role) || exporting) return;
    setExporting(true);
    notify(
      'info',
      'Menyiapkan Export Database (.xlsx)',
      'Sedang menggabungkan seluruh tabel aktif ke file Excel multi-sheet...'
    );

    // Beri jeda satu frame agar UI loading & notifikasi progres tampil sebelum SheetJS menyusun file
    window.setTimeout(() => {
      try {
        const result = hrgaService.exportDatabaseXlsx(db, {
          dataSourceLabel: isCloudMode ? 'Supabase Cloud' : 'Sandbox / Lokal Browser',
          exportedBy: session?.user?.fullName || session?.user?.username || role.toUpperCase(),
        });
        notify(
          'success',
          'Export Database selesai',
          `${result.fileName} berhasil diunduh (${result.sheetCount} sheet · ${result.totalRows} baris data).`
        );
      } catch (err) {
        notify(
          'error',
          'Export Database gagal',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat membuat file Excel.'
        );
      } finally {
        setExporting(false);
      }
    }, 60);
  }

  const baseCls =
    variant === 'primary'
      ? 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-xs sm:text-sm font-medium text-white whitespace-nowrap disabled:opacity-60 cursor-pointer transition-colors'
      : variant === 'full'
        ? 'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md border border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/70 text-xs sm:text-sm font-medium text-emerald-900 disabled:opacity-60 cursor-pointer transition-colors'
        : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/70 text-xs sm:text-sm font-medium text-emerald-900 whitespace-nowrap disabled:opacity-60 cursor-pointer transition-colors';

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={exporting}
      className={`${baseCls} ${className}`.trim()}
    >
      {exporting ? (
        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
      ) : (
        <FileSpreadsheet className="w-4 h-4 shrink-0" />
      )}
      {exporting ? 'Menyiapkan Excel...' : label}
    </button>
  );
}
