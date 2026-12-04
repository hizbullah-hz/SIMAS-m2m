import { useState, type ChangeEvent } from 'react';
import { CheckCircle2, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';
import type {
  SchoolDatabaseBackupEnvelope,
  SyncDiffSummary,
  SyncHistoryEntry,
  SyncMode,
} from '../shared/types';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';

interface CsvSyncViewProps {
  syncHistory: SyncHistoryEntry[];
  lastMasterSyncAt: string;
  masterSourceName: string;
  totalCurrentStudents: number;
  onPreviewSync: (params: {
    csvText?: string;
    useDefaultMaster?: boolean;
    mode: SyncMode;
  }) => Promise<{ ok: boolean; errors: Array<{ row: number; reason: string }>; summary?: SyncDiffSummary }>;
  onApplySync: (params: {
    csvText?: string;
    useDefaultMaster?: boolean;
    sourceName?: string;
    mode: SyncMode;
  }) => Promise<{ ok: boolean; errors: Array<{ row: number; reason: string }>; summary?: SyncDiffSummary }>;
  onFetchServerBackup: () => Promise<{
    ok: boolean;
    backup?: SchoolDatabaseBackupEnvelope;
    message?: string;
  }>;
  onRestoreServerBackup: (payload: unknown) => Promise<{
    ok: boolean;
    message?: string;
    summary?: SchoolDatabaseBackupEnvelope['summary'];
  }>;
}

const numberFmt = new Intl.NumberFormat('id-ID');

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Makassar',
    });
  } catch {
    return iso;
  }
}

export function CsvSyncView({
  syncHistory,
  lastMasterSyncAt,
  masterSourceName,
  totalCurrentStudents,
  onPreviewSync,
  onApplySync,
  onFetchServerBackup,
  onRestoreServerBackup,
}: CsvSyncViewProps) {
  const [syncMode, setSyncMode] = useState<SyncMode>('replace_archive');
  const [uploadedCsvText, setUploadedCsvText] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [useDefaultMaster, setUseDefaultMaster] = useState<boolean>(true);
  const [previewSummary, setPreviewSummary] = useState<SyncDiffSummary | null>(null);
  const [parseErrors, setParseErrors] = useState<Array<{ row: number; reason: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setUploadedCsvText(text);
    setUploadedFileName(file.name);
    setUseDefaultMaster(false);
    setStatusMessage(null);

    setBusy(true);
    const preview = await onPreviewSync({ csvText: text, useDefaultMaster: false, mode: syncMode });
    setBusy(false);
    setParseErrors(preview.errors || []);
    setPreviewSummary(preview.summary || null);
  };

  const handlePreviewMaster = async (modeOverride?: SyncMode) => {
    const mode = modeOverride ?? syncMode;
    setBusy(true);
    setStatusMessage(null);
    const preview = await onPreviewSync({
      csvText: useDefaultMaster ? undefined : uploadedCsvText,
      useDefaultMaster,
      mode,
    });
    setBusy(false);
    setParseErrors(preview.errors || []);
    setPreviewSummary(preview.summary || null);
  };

  const handleApply = async () => {
    setBusy(true);
    setStatusMessage(null);
    const res = await onApplySync({
      csvText: useDefaultMaster ? undefined : uploadedCsvText,
      useDefaultMaster,
      sourceName: useDefaultMaster ? 'Data_Siswa_MAN_2_Mks_efa840b0' : uploadedFileName,
      mode: syncMode,
    });
    setBusy(false);
    setParseErrors(res.errors || []);
    if (res.ok && res.summary) {
      setPreviewSummary(null);
      setStatusMessage(
        `Sinkronisasi selesai: ${res.summary.addedCount} ditambah, ${res.summary.updatedCount} diperbarui, ${res.summary.archivedCount} dinonaktifkan.`
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Master Reference Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Sinkronisasi Otomatis Acuan Master CSV
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Sistem menggunakan data CSV yang Anda unggah (<span className="font-mono text-xs font-semibold text-slate-800">{masterSourceName}</span>) sebagai acuan utama pencocokan berdasarkan NIS.
              Saat ini terdapat <span className="font-semibold text-slate-900 tabular-nums">{numberFmt.format(totalCurrentStudents)}</span> data siswa tersinkronisasi.
            </p>
            <p className="mt-1 font-mono text-xs text-slate-500">
              Sinkronisasi terakhir: {formatDateTime(lastMasterSyncAt)} WITA
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setUseDefaultMaster(true);
                setUploadedFileName('');
                void handlePreviewMaster();
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className="h-4 w-4 text-emerald-700" />
              Periksa Sinkronisasi Master Awal
            </button>
          </div>
        </div>

        {/* Upload & Mode Controls */}
        <div className="mt-6 grid grid-cols-1 gap-6 border-t border-slate-100 pt-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label
              htmlFor="csv-upload-input"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-7 text-center transition-colors hover:border-emerald-700 hover:bg-emerald-50/30"
            >
              <Upload className="h-7 w-7 text-emerald-700" />
              <span className="mt-2 text-sm font-semibold text-slate-900">
                {uploadedFileName ? `File dipilih: ${uploadedFileName}` : 'Unggah File CSV Master Baru'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Format kolom: NO, Nama Lengkap, NIS, NISN, NIK, Tempat Lahir, Tanggal Lahir, Tingkat - Rombel, Rombel Absen, Jenis Kelamin, Status
              </span>
              <input
                id="csv-upload-input"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="flex flex-col justify-between space-y-4 lg:col-span-6">
            <div>
              <p className="text-xs font-semibold text-slate-700">Mode Sinkronisasi Sistem</p>
              <div className="mt-2 space-y-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                  <input
                    type="radio"
                    name="sync-mode"
                    checked={syncMode === 'replace_archive'}
                    onChange={() => {
                      setSyncMode('replace_archive');
                      if (previewSummary) void handlePreviewMaster('replace_archive');
                    }}
                    className="mt-0.5 h-4 w-4 text-emerald-700"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Sinkronisasi Penuh Sesuai Master (Disarankan)
                    </p>
                    <p className="text-xs text-slate-500">
                      Menambah siswa baru, memperbarui data yang berubah, dan menandai siswa di luar CSV master sebagai Nonaktif.
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                  <input
                    type="radio"
                    name="sync-mode"
                    checked={syncMode === 'upsert'}
                    onChange={() => {
                      setSyncMode('upsert');
                      if (previewSummary) void handlePreviewMaster('upsert');
                    }}
                    className="mt-0.5 h-4 w-4 text-emerald-700"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Tambah & Perbarui Saja (Upsert)
                    </p>
                    <p className="text-xs text-slate-500">
                      Hanya menambah dan memperbarui baris berdasarkan NIS tanpa menonaktifkan input manual lokal.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => handlePreviewMaster()}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Pratinjau Perubahan
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleApply}
                className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {busy ? 'Memproses...' : 'Terapkan Sinkronisasi'}
              </button>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="mt-5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{statusMessage}</span>
          </div>
        )}

        {parseErrors.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <p className="font-semibold">Peringatan Baris CSV ({parseErrors.length} baris dilewati):</p>
            <ul className="mt-1 list-disc pl-5">
              {parseErrors.slice(0, 5).map((err) => (
                <li key={`${err.row}-${err.reason}`}>
                  Baris {err.row}: {err.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Diff Preview Card */}
      {previewSummary && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Pratinjau Hasil Sinkronisasi</h3>
              <p className="text-xs text-slate-500 tabular-nums">
                Total baris CSV valid: {numberFmt.format(previewSummary.totalIncoming)} siswa
              </p>
            </div>
            <button
              type="button"
              onClick={handleApply}
              disabled={busy}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Konfirmasi & Sinkronkan
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Siswa Baru</p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                +{previewSummary.addedCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Data Diperbarui</p>
              <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
                {previewSummary.updatedCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Sudah Sesuai</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {previewSummary.unchangedCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Dinonaktifkan</p>
              <p className="mt-1 font-mono text-xl font-bold text-red-600 tabular-nums">
                {previewSummary.archivedCount}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Google Drive Database Backup & Restore */}
      <GoogleDriveBackupCard
        onFetchServerBackup={onFetchServerBackup}
        onRestoreServerBackup={onRestoreServerBackup}
      />

      {/* Sync History */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4">
          <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
          <h3 className="text-base font-bold text-slate-900">Riwayat Sinkronisasi Sistem</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Waktu (WITA)</th>
                <th className="px-4 py-3">Sumber Master</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-3 py-3 text-right">Baris</th>
                <th className="px-3 py-3 text-right">Baru</th>
                <th className="px-3 py-3 text-right">Diubah</th>
                <th className="px-5 py-3 text-right">Nonaktif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {syncHistory.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatDateTime(entry.timestamp)}
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-900">
                    {entry.sourceName}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {entry.mode === 'replace_archive' ? 'Penuh Sesuai Master' : 'Upsert'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs text-slate-900 tabular-nums">
                    {numberFmt.format(entry.totalRows)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                    +{entry.added}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs text-amber-700 tabular-nums">
                    {entry.updated}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                    {entry.archived}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
