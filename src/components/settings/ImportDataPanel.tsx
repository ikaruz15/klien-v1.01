import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useHrga } from '../../context/HrgaContext';
import {
  IMPORT_DATASETS,
  IMPORT_KEEP_UNVERIFIED,
  analyzeImportLocations,
  downloadExceptionReport,
  downloadImportTemplate,
  evaluateMappedRows,
  getUnmappedHeaders,
  readRawSpreadsheet,
  suggestColumnMapping,
  type DuplicatePolicy,
  type ImportDatasetType,
  type ImportExceptionReport,
  type RawSpreadsheetData,
} from '../../services/importExportService';
import { isAdminOrDev } from '../../utils/permissions';

export function ImportDataPanel() {
  const { db, role, commitImport, notify } = useHrga();

  const [datasetType, setDatasetType] = useState<ImportDatasetType>('vehicles');
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [appendUnmappedToNotes, setAppendUnmappedToNotes] = useState<boolean>(true);
  const [fileName, setFileName] = useState<string>('');
  const [rawData, setRawData] = useState<RawSpreadsheetData | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [locationOverrides, setLocationOverrides] = useState<Record<string, string>>({});
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastReport, setLastReport] = useState<ImportExceptionReport | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeMeta = IMPORT_DATASETS.find((d) => d.id === datasetType) ?? IMPORT_DATASETS[0];

  const unmappedHeaders = useMemo(
    () => (rawData ? getUnmappedHeaders(rawData.headers, mapping) : []),
    [rawData, mapping]
  );

  const locationAnalysis = useMemo(() => {
    if (!rawData) return [];
    if (datasetType !== 'vehicles' && datasetType !== 'taxRecords') return [];
    return analyzeImportLocations(
      rawData.rawRows,
      mapping['lokasi_dapur'],
      db.placementLocations ?? []
    );
  }, [rawData, datasetType, mapping, db.placementLocations]);

  const evaluatedRows = useMemo(() => {
    if (!rawData) return null;
    return evaluateMappedRows(
      rawData.rawRows,
      datasetType,
      mapping,
      unmappedHeaders,
      appendUnmappedToNotes,
      db,
      locationOverrides
    );
  }, [rawData, datasetType, mapping, unmappedHeaders, appendUnmappedToNotes, db, locationOverrides]);

  if (!isAdminOrDev(role)) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-md p-6 text-sm text-amber-900">
        <p className="font-semibold">Akses Khusus Admin HRGA / Developer</p>
        <p className="text-xs mt-1">
          Fitur import database Excel/CSV hanya tersedia untuk akun dengan role <strong>Admin HRGA</strong> atau <strong>Developer</strong>.
        </p>
      </div>
    );
  }

  async function processFile(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xlsx' && ext !== 'xls' && ext !== 'csv') {
      notify('error', 'Format tidak didukung', 'Unggah file .xlsx, .xls, atau .csv.');
      return;
    }
    setParsing(true);
    setLastReport(null);
    try {
      const data = await readRawSpreadsheet(file);
      if (data.headers.length === 0 || data.rawRows.length === 0) {
        notify('warning', 'File kosong', 'Tidak ditemukan header dan baris data.');
        setRawData(null);
        return;
      }
      const autoMap = suggestColumnMapping(data.headers, datasetType);
      setFileName(file.name);
      setRawData(data);
      setMapping(autoMap);
      notify(
        'info',
        'File berhasil dibaca',
        `${data.rawRows.length} baris ditemukan. ${Object.keys(autoMap).length} kolom dipetakan otomatis.`
      );
    } catch {
      notify('error', 'Gagal membaca file', 'Pastikan file Excel/CSV tidak rusak atau terkunci password.');
      setRawData(null);
    } finally {
      setParsing(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  }

  function handleClearFile() {
    setRawData(null);
    setMapping({});
    setLocationOverrides({});
    setFileName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleSwitchDataset(nextType: ImportDatasetType) {
    setDatasetType(nextType);
    setLocationOverrides({});
    setLastReport(null);
    if (rawData) {
      setMapping(suggestColumnMapping(rawData.headers, nextType));
    }
  }

  async function handleConfirmImport() {
    if (!evaluatedRows || !rawData || committing) return;
    setCommitting(true);
    try {
      const result = await commitImport(datasetType, evaluatedRows, duplicatePolicy, {
        fileName,
        datasetLabel: activeMeta.label,
        unmappedColumns: unmappedHeaders,
      });
      if (!result) return;

      const report: ImportExceptionReport = {
        generatedAt: new Date().toISOString(),
        datasetType,
        datasetLabel: activeMeta.label,
        fileName,
        unmappedHeaders,
        appendedToNotes: appendUnmappedToNotes,
        summary: result.summary,
        exceptionRows: result.exceptionRows,
      };

      setLastReport(report);
      handleClearFile();
    } finally {
      setCommitting(false);
    }
  }

  const validCount = evaluatedRows?.filter((r) => r.status === 'valid').length ?? 0;
  const dupCount = evaluatedRows?.filter((r) => r.status === 'duplicate').length ?? 0;
  const errCount = evaluatedRows?.filter((r) => r.status === 'error').length ?? 0;
  const canCommit = validCount > 0 || (dupCount > 0 && duplicatePolicy === 'update');

  return (
    <div className="space-y-5">
      {/* Step 1: Select Dataset & Optional Template */}
      <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            1. Pilih Tujuan Data (Bebas Template / Template Opsional)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Anda dapat langsung mengunggah file Excel/CSV lama apa adanya — kolom akan dipetakan otomatis dan bisa disesuaikan manual sebelum disimpan.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {IMPORT_DATASETS.map((ds) => {
            const active = ds.id === datasetType;
            return (
              <button
                key={ds.id}
                type="button"
                onClick={() => handleSwitchDataset(ds.id)}
                className={`p-3.5 rounded-md border text-left cursor-pointer transition-colors ${
                  active
                    ? 'border-blue-800 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">{ds.label}</p>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{ds.description}</p>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Butuh contoh format rapi? Template bersifat opsional:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                downloadImportTemplate(datasetType, 'xlsx');
                notify('info', 'Template Excel diunduh', `template-${datasetType}.xlsx`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Template .xlsx
            </button>
            <button
              type="button"
              onClick={() => {
                downloadImportTemplate(datasetType, 'csv');
                notify('info', 'Template CSV diunduh', `template-${datasetType}.csv`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Template .csv
            </button>
          </div>
        </div>
      </section>

      {/* Exception Report after Import */}
      {lastReport && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  Import selesai ({lastReport.datasetLabel} — {lastReport.fileName})
                </p>
                <p className="text-xs font-mono tabular-nums text-emerald-900 mt-0.5">
                  Ditambahkan: {lastReport.summary.inserted} · Diperbarui: {lastReport.summary.updated} · Dilewati: {lastReport.summary.skipped} · Error: {lastReport.summary.errors}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadExceptionReport(lastReport, 'xlsx')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Laporan Gagal / Unmapped (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => downloadExceptionReport(lastReport, 'csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                .csv
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* A. Unmapped Columns */}
            <div>
              <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
                a. Kolom Excel yang Tidak Ada Opsinya di Sistem ({lastReport.unmappedHeaders.length})
              </h3>
              {lastReport.unmappedHeaders.length === 0 ? (
                <p className="text-xs text-slate-500">Semua kolom berhasil dipetakan ke field sistem.</p>
              ) : (
                <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1">
                  <p className="font-mono">{lastReport.unmappedHeaders.join(' · ')}</p>
                  <p className="text-slate-500">
                    Tindakan:{' '}
                    {lastReport.appendedToNotes
                      ? 'Nilai kolom tersebut telah ditampung ke kolom Catatan.'
                      : 'Diabaikan dari field utama sistem.'}
                  </p>
                </div>
              )}
            </div>

            {/* B. Failed / Skipped Rows */}
            <div>
              <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
                b. Baris yang Gagal / Terlewat ({lastReport.exceptionRows.length})
              </h3>
              {lastReport.exceptionRows.length === 0 ? (
                <p className="text-xs text-emerald-700">
                  Tidak ada baris gagal atau terlewat — seluruh data berhasil masuk!
                </p>
              ) : (
                <div className="border border-slate-200 rounded-md overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 w-20">Baris</th>
                        <th className="py-2 px-3 w-32">Status</th>
                        <th className="py-2 px-3">Alasan Spesifik</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {lastReport.exceptionRows.map((item) => (
                        <tr key={`${item.rowNumber}-${item.status}`}>
                          <td className="py-2 px-3 font-mono tabular-nums">#{item.rowNumber}</td>
                          <td className="py-2 px-3">
                            <span
                              className={
                                item.status === 'error'
                                  ? 'text-red-700 font-medium'
                                  : 'text-amber-800 font-medium'
                              }
                            >
                              {item.status === 'error' ? 'Gagal / Error' : 'Dilewati'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-700">{item.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Step 2: Upload Dropzone */}
      <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              2. Upload File Excel / CSV Mentah
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Header ID/EN dikenali otomatis: ID Unit, Nopol Aktif/Lama, Pemilik / PT, Posisi BPKB, Bulan Permintaan Dana, Status Dokumen, Biaya, Vendor.
            </p>
          </div>
          {rawData && (
            <button
              type="button"
              onClick={handleClearFile}
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              title="Hapus file yang dipilih"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) processFile(file);
          }}
          className="hidden"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-md p-7 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-blue-800 bg-blue-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-400'
          }`}
        >
          <FileSpreadsheet className="w-7 h-7 text-slate-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">
            {parsing
              ? 'Membaca file...'
              : fileName
                ? `File aktif: ${fileName} (klik untuk ganti file)`
                : 'Seret file .xlsx / .csv apa saja ke sini, atau klik untuk memilih'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Tidak wajib memakai template — kolom dapat disesuaikan di langkah berikutnya
          </p>
        </div>
      </section>

      {/* Step 3: Flexible Column Mapping */}
      {rawData && (
        <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                3. Pemetaan Kolom (Otomatis &amp; Manual)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Periksa atau ubah pasangan kolom Excel Anda ke field sistem ({activeMeta.label}).
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={appendUnmappedToNotes}
                onChange={(e) => setAppendUnmappedToNotes(e.target.checked)}
                className="w-4 h-4 accent-blue-800"
              />
              Tampung kolom tak dikenal ke Catatan
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeMeta.fields.map((field) => (
              <div key={field.key} className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  {field.label}
                  {field.required && <span className="text-red-700 ml-0.5">*</span>}
                </label>
                <select
                  value={mapping[field.key] ?? ''}
                  onChange={(e) =>
                    setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className={`w-full h-9 px-2.5 rounded-md border text-xs bg-white ${
                    field.required && !mapping[field.key]
                      ? 'border-red-300 text-red-900'
                      : 'border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">— Abaikan / Kosongkan —</option>
                  {rawData.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {unmappedHeaders.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5 text-xs text-amber-900">
              <strong>{unmappedHeaders.length} kolom belum dipetakan:</strong>{' '}
              <span className="font-mono">{unmappedHeaders.join(', ')}</span> —{' '}
              {appendUnmappedToNotes
                ? 'akan otomatis ditambahkan ke kolom Catatan.'
                : 'akan diabaikan dari field utama (tetap tercatat di Laporan Pengecualian).'}
            </div>
          )}

          {locationAnalysis.length > 0 && (
            <div className="border border-blue-200 bg-blue-50/40 rounded-md p-4 space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-blue-950">
                  Normalisasi &amp; Harmonisasi Lokasi ({locationAnalysis.length} variasi ditemukan)
                </h3>
                <p className="text-[11px] text-blue-900/80 mt-0.5">
                  Cocokkan variasi nama lokasi dari Excel (misal &ldquo;Bekasi&rdquo; → &ldquo;Dapur Bekasi&rdquo;). Baris dengan lokasi kosong/belum terdaftar tidak akan gagal — otomatis ditandai <strong>Perlu Verifikasi</strong> di menu Penempatan Unit.
                </p>
              </div>
              <div className="divide-y divide-blue-100 bg-white border border-blue-200 rounded-md overflow-hidden">
                {locationAnalysis.map((item) => {
                  const currentVal =
                    locationOverrides[item.rawKey] ??
                    item.suggestedCanonical ??
                    IMPORT_KEEP_UNVERIFIED;
                  const isFlagged = currentVal === IMPORT_KEEP_UNVERIFIED;
                  return (
                    <div
                      key={item.rawKey}
                      className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-900 truncate">
                          {item.displayLabel}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          ({item.rowCount} baris)
                        </span>
                        {item.confidence === 'exact' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-medium">
                            Cocok Persis
                          </span>
                        )}
                        {(item.confidence === 'alias' || item.confidence === 'fuzzy') && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-medium">
                            Disarankan Otomatis
                          </span>
                        )}
                        {(item.confidence === 'unmapped' || item.confidence === 'empty') && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-medium">
                            Belum Terdaftar
                          </span>
                        )}
                      </div>
                      <select
                        value={currentVal}
                        onChange={(e) =>
                          setLocationOverrides((prev) => ({
                            ...prev,
                            [item.rawKey]: e.target.value,
                          }))
                        }
                        className={`h-8 px-2.5 rounded border text-xs bg-white sm:w-64 shrink-0 ${
                          isFlagged ? 'border-amber-300 text-amber-900' : 'border-slate-300 text-slate-900'
                        }`}
                      >
                        <option value={IMPORT_KEEP_UNVERIFIED}>
                          Tandai Perlu Verifikasi Lokasi
                        </option>
                        {(db.placementLocations ?? [])
                          .filter((l) => l.isActive)
                          .map((l) => (
                            <option key={l.id} value={l.name}>
                              → {l.name} ({l.group})
                            </option>
                          ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Step 4: Preview, Validation, Duplicate Policy, Confirm */}
      {evaluatedRows && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                4. Preview &amp; Validasi Data ({evaluatedRows.length} baris)
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs mt-1 font-mono tabular-nums">
                <span className="text-emerald-700 font-semibold">{validCount} valid</span>
                <span className="text-amber-700 font-semibold">{dupCount} duplikat</span>
                <span className="text-red-700 font-semibold">{errCount} error</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-600">Jika duplikat:</span>
              <div className="inline-flex p-0.5 bg-slate-200/80 rounded">
                <button
                  type="button"
                  onClick={() => setDuplicatePolicy('skip')}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                    duplicatePolicy === 'skip' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  Lewati (Skip)
                </button>
                <button
                  type="button"
                  onClick={() => setDuplicatePolicy('update')}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                    duplicatePolicy === 'update' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  Perbarui (Update)
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 w-16">Baris</th>
                  <th className="py-2.5 px-4 w-28">Status</th>
                  <th className="py-2.5 px-4">Ringkasan Data</th>
                  <th className="py-2.5 px-4">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {evaluatedRows.map((r) => (
                  <tr
                    key={r.rowNumber}
                    className={
                      r.status === 'error'
                        ? 'bg-red-50/40'
                        : r.status === 'duplicate'
                          ? 'bg-amber-50/40'
                          : ''
                    }
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                      #{r.rowNumber}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {r.status === 'valid' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          Valid
                        </span>
                      )}
                      {r.status === 'duplicate' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                          <AlertCircle className="w-3 h-3" />
                          Duplikat
                        </span>
                      )}
                      {r.status === 'error' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-medium">
                          <AlertCircle className="w-3 h-3" />
                          Error
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">{r.summary}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {r.status === 'error'
                        ? r.errors.join('; ')
                        : r.status === 'duplicate'
                          ? `Kode "${r.duplicateKey}" sudah ada — akan ${duplicatePolicy === 'skip' ? 'dilewati' : 'diperbarui'}.`
                          : 'Siap diimport'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              Mode Update mencocokkan ID Unit (<span className="font-mono">unit_code</span> /{' '}
              <span className="font-mono">id</span>) atau Nopol Aktif; baris yang bentrok diisolasi ke Exception Report tanpa membatalkan baris valid lainnya.
            </p>
            <button
              type="button"
              disabled={!canCommit || committing}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 disabled:bg-slate-300 text-white text-sm font-medium cursor-pointer disabled:cursor-not-allowed"
            >
              {committing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Konfirmasi &amp; Import
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Recent Import Audit Trail */}
      {db.importLogs && db.importLogs.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Jejak Upload Import Terakhir ({db.importLogs.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200 text-xs">
            {db.importLogs.slice(0, 5).map((imp) => (
              <div key={imp.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {imp.datasetLabel}{' '}
                    <span className="font-mono font-normal text-slate-500">· {imp.fileName}</span>
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Oleh: <strong className="font-medium">{imp.importedBy}</strong> ·{' '}
                    <span className="font-mono tabular-nums">
                      +{imp.inserted} / ~{imp.updated} / skip {imp.skipped} / err {imp.errors}
                    </span>
                  </p>
                </div>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {new Date(imp.timestamp).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
