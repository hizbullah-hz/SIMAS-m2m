import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_DRIVE_BACKUP_FILENAME,
  validateDriveBackupPayload,
} from '../shared/driveBackup';
import type {
  DriveBackupFileMeta,
  SchoolDatabaseBackupEnvelope,
} from '../shared/types';
import {
  GoogleDriveAuthExpiredError,
  createDriveBackupFile,
  deleteDriveBackupFile,
  disconnectGoogleDrive,
  downloadDriveBackupFile,
  getGoogleDriveAccessToken,
  initGoogleDriveAuth,
  listDriveBackups,
  signInWithGoogleForDrive,
  updateDriveBackupFile,
} from '../utils/googleDrive';

interface GoogleDriveBackupCardProps {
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

type PendingConfirmation =
  | {
      kind: 'overwrite_drive';
      file: DriveBackupFileMeta;
      envelope: SchoolDatabaseBackupEnvelope;
    }
  | {
      kind: 'restore_drive';
      file: DriveBackupFileMeta;
      envelope: SchoolDatabaseBackupEnvelope;
    }
  | {
      kind: 'restore_local';
      fileName: string;
      envelope: SchoolDatabaseBackupEnvelope;
    }
  | {
      kind: 'delete_drive';
      file: DriveBackupFileMeta;
    };

const numberFmt = new Intl.NumberFormat('id-ID');

function formatWitaDateTime(iso: string): string {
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

function formatBytes(rawSize?: string): string {
  const bytes = Number(rawSize);
  if (!Number.isFinite(bytes) || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function GoogleDriveBackupCard({
  onFetchServerBackup,
  onRestoreServerBackup,
}: GoogleDriveBackupCardProps) {
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState<boolean>(
    () => !getGoogleDriveAccessToken()
  );
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleDriveAccessToken()
  );
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileMeta[]>([]);
  const [backupFileName, setBackupFileName] = useState<string>(
    DEFAULT_DRIVE_BACKUP_FILENAME
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);

  const loadDriveFiles = useCallback(async (token: string) => {
    setBusyAction('listing');
    try {
      const files = await listDriveBackups(token);
      setDriveFiles(files);
      setErrorMessage(null);
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        setAccessToken(null);
        setNeedsGoogleAuth(true);
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal memuat daftar file Google Drive.'
      );
    } finally {
      setBusyAction(null);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleDriveAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsGoogleAuth(false);
        void loadDriveFiles(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setNeedsGoogleAuth(true);
        setDriveFiles([]);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [loadDriveFiles]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await signInWithGoogleForDrive();
      setGoogleUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsGoogleAuth(false);
      await loadDriveFiles(result.accessToken);
      setStatusMessage(
        `Terhubung ke Google Drive (${result.user.email || result.user.displayName || 'Akun Google'}).`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal masuk ke akun Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMessage(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setBusyAction('disconnect');
    setErrorMessage(null);
    try {
      await disconnectGoogleDrive();
      setGoogleUser(null);
      setAccessToken(null);
      setDriveFiles([]);
      setNeedsGoogleAuth(true);
      setStatusMessage('Koneksi Google Drive diputuskan.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadLocalBackup = async () => {
    setBusyAction('local_download');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await onFetchServerBackup();
      if (!res.ok || !res.backup) {
        setErrorMessage(res.message || 'Gagal menyiapkan file cadangan database.');
        return;
      }
      const dateStamp = res.backup.exportedAt.slice(0, 10);
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `SIMAS_MAN2_Makassar_Database_${dateStamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(
        `Cadangan JSON lokal berhasil diunduh (${numberFmt.format(res.backup.summary.totalStudents)} murid, ${numberFmt.format(res.backup.summary.totalAttendance)} absensi).`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleLocalFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateDriveBackupPayload(parsed);
      if (!validated.ok) {
        setErrorMessage(validated.message);
        return;
      }
      setConfirmation({
        kind: 'restore_local',
        fileName: file.name,
        envelope: validated.envelope,
      });
    } catch {
      setErrorMessage('File JSON cadangan tidak valid atau gagal dibaca.');
    }
  };

  const handleSaveToDrive = async (targetExistingFile?: DriveBackupFileMeta) => {
    if (!accessToken) {
      setNeedsGoogleAuth(true);
      setErrorMessage('Silakan masuk dengan Google terlebih dahulu.');
      return;
    }

    const cleanName =
      (targetExistingFile?.name || backupFileName).trim() ||
      DEFAULT_DRIVE_BACKUP_FILENAME;
    const normalizedName = cleanName.toLowerCase().endsWith('.json')
      ? cleanName
      : `${cleanName}.json`;

    setBusyAction('preparing_save');
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const serverRes = await onFetchServerBackup();
      if (!serverRes.ok || !serverRes.backup) {
        setErrorMessage(serverRes.message || 'Gagal mengambil snapshot database sekolah.');
        return;
      }

      const matchingExisting =
        targetExistingFile ||
        driveFiles.find((f) => f.name.toLowerCase() === normalizedName.toLowerCase());

      if (matchingExisting) {
        // Mandatory confirmation modal before overwriting an existing file on Google Drive
        setConfirmation({
          kind: 'overwrite_drive',
          file: matchingExisting,
          envelope: serverRes.backup,
        });
        return;
      }

      setBusyAction('uploading');
      const created = await createDriveBackupFile({
        accessToken,
        fileName: normalizedName,
        envelope: serverRes.backup,
      });
      await loadDriveFiles(accessToken);
      setStatusMessage(
        `Database berhasil disimpan ke Google Drive sebagai "${created.name}" (${numberFmt.format(serverRes.backup.summary.totalStudents)} murid, ${numberFmt.format(serverRes.backup.summary.totalAttendance)} absensi).`
      );
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        setAccessToken(null);
        setNeedsGoogleAuth(true);
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menyimpan database ke Google Drive.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrepareRestoreFromDrive = async (file: DriveBackupFileMeta) => {
    if (!accessToken) {
      setNeedsGoogleAuth(true);
      return;
    }
    setBusyAction(`downloading:${file.id}`);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const rawJson = await downloadDriveBackupFile({
        accessToken,
        fileId: file.id,
      });
      const validated = validateDriveBackupPayload(rawJson);
      if (!validated.ok) {
        setErrorMessage(validated.message);
        return;
      }
      setConfirmation({
        kind: 'restore_drive',
        file,
        envelope: validated.envelope,
      });
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        setAccessToken(null);
        setNeedsGoogleAuth(true);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Gagal mengunduh file cadangan dari Google Drive.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmation) return;
    const activeConfirmation = confirmation;

    setBusyAction('confirming');
    setErrorMessage(null);
    try {
      if (activeConfirmation.kind === 'overwrite_drive') {
        if (!accessToken) {
          setNeedsGoogleAuth(true);
          setConfirmation(null);
          return;
        }
        const updated = await updateDriveBackupFile({
          accessToken,
          fileId: activeConfirmation.file.id,
          fileName: activeConfirmation.file.name,
          envelope: activeConfirmation.envelope,
        });
        setConfirmation(null);
        await loadDriveFiles(accessToken);
        setStatusMessage(
          `File "${updated.name}" di Google Drive berhasil diperbarui (${numberFmt.format(activeConfirmation.envelope.summary.totalStudents)} murid, ${numberFmt.format(activeConfirmation.envelope.summary.totalAttendance)} absensi).`
        );
      } else if (
        activeConfirmation.kind === 'restore_drive' ||
        activeConfirmation.kind === 'restore_local'
      ) {
        const res = await onRestoreServerBackup(activeConfirmation.envelope);
        setConfirmation(null);
        if (!res.ok) {
          setErrorMessage(res.message || 'Gagal memulihkan database sekolah.');
          return;
        }
        const sourceLabel =
          activeConfirmation.kind === 'restore_drive'
            ? `Google Drive (${activeConfirmation.file.name})`
            : `file lokal (${activeConfirmation.fileName})`;
        setStatusMessage(
          `Database berhasil dipulihkan dari ${sourceLabel}: ${numberFmt.format(activeConfirmation.envelope.summary.totalStudents)} murid dan ${numberFmt.format(activeConfirmation.envelope.summary.totalAttendance)} catatan absensi.`
        );
      } else if (activeConfirmation.kind === 'delete_drive') {
        if (!accessToken) {
          setNeedsGoogleAuth(true);
          setConfirmation(null);
          return;
        }
        await deleteDriveBackupFile({
          accessToken,
          fileId: activeConfirmation.file.id,
        });
        setConfirmation(null);
        await loadDriveFiles(accessToken);
        setStatusMessage(
          `File cadangan "${activeConfirmation.file.name}" berhasil dihapus dari Google Drive.`
        );
      }
    } catch (err) {
      setConfirmation(null);
      if (err instanceof GoogleDriveAuthExpiredError) {
        setAccessToken(null);
        setNeedsGoogleAuth(true);
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Operasi gagal dijalankan.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section
      aria-labelledby="google-drive-backup-heading"
      className="rounded-xl border border-slate-200 bg-white p-6"
    >
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-emerald-700" />
            <h2
              id="google-drive-backup-heading"
              className="text-lg font-bold text-slate-900"
            >
              Cadangan Database ke Google Drive
            </h2>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Simpan seluruh snapshot database sekolah (data murid, rekap absensi, daftar user, dan pengaturan lokasi kampus) ke akun Google Drive Anda atau pulihkan kembali kapan saja. Aplikasi hanya mengakses file cadangan yang dibuat oleh aplikasi ini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={handleDownloadLocalBackup}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-emerald-700" />
            Unduh JSON Lokal
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Upload className="h-4 w-4 text-slate-600" />
            <span>Pulihkan JSON Lokal</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleLocalFileUpload}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {/* Google Account Connection Area */}
      <div className="mt-5">
        {needsGoogleAuth || !accessToken ? (
          <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Hubungkan Akun Google Drive Anda
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Masuk dengan akun Google (misalnya <span className="font-mono text-slate-800">hizbullah@man2kotamakassar.sch.id</span>) untuk menyimpan dan memulihkan file cadangan database langsung dari Google Drive.
              </p>
            </div>

            <button
              type="button"
              disabled={isSigningIn}
              onClick={handleGoogleSignIn}
              className="gsi-material-button shrink-0"
              aria-label="Sign in with Google"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon" aria-hidden="true">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="block h-full w-full"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Connected Account & Save Action Bar */}
            <div className="flex flex-col gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-800">
                  Google Drive Terhubung
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {googleUser?.displayName || 'Akun Google'}
                  {googleUser?.email && (
                    <span className="ml-2 font-mono text-xs font-normal text-slate-600">
                      ({googleUser.email})
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void loadDriveFiles(accessToken)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-emerald-700" />
                  Muat Ulang
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={handleDisconnectGoogle}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Putuskan Koneksi
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="drive-backup-filename"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Nama File Cadangan di Google Drive
                </label>
                <input
                  id="drive-backup-filename"
                  type="text"
                  value={backupFileName}
                  onChange={(e) => setBackupFileName(e.target.value)}
                  placeholder={DEFAULT_DRIVE_BACKUP_FILENAME}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    const today = new Date().toISOString().slice(0, 10);
                    setBackupFileName(`SIMAS_MAN2_Makassar_DB_${today}.json`);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Nama Bertanggal
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleSaveToDrive()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <CloudUpload className="h-4 w-4" />
                  {busyAction === 'uploading' || busyAction === 'preparing_save'
                    ? 'Menyimpan...'
                    : 'Simpan Database ke Drive'}
                </button>
              </div>
            </div>

            {/* Drive Backup Files Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                <h3 className="text-xs font-bold text-slate-800">
                  File Cadangan Tersimpan di Google Drive ({driveFiles.length})
                </h3>
              </div>

              {driveFiles.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">
                  Belum ada file cadangan database yang dibuat oleh aplikasi ini di Google Drive Anda. Klik <span className="font-semibold text-slate-700">Simpan Database ke Drive</span> untuk membuat cadangan pertama.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-2.5">Nama File</th>
                        <th className="px-3 py-2.5">Diperbarui (WITA)</th>
                        <th className="px-3 py-2.5 text-right">Ukuran</th>
                        <th className="px-4 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {driveFiles.map((file) => (
                        <tr key={file.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono font-medium text-slate-900">
                            {file.name}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {formatWitaDateTime(file.modifiedTime)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {formatBytes(file.size)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => void handleSaveToDrive(file)}
                                aria-label={`Perbarui ${file.name} dengan database terbaru`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                              >
                                <CloudUpload className="h-3 w-3 text-emerald-700" />
                                Perbarui
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => void handlePrepareRestoreFromDrive(file)}
                                aria-label={`Pulihkan database dari ${file.name}`}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Pulihkan
                              </button>
                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Buka ${file.name} di Google Drive`}
                                  className="inline-flex items-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() =>
                                  setConfirmation({ kind: 'delete_drive', file })
                                }
                                aria-label={`Hapus ${file.name} dari Google Drive`}
                                className="inline-flex items-center rounded-md border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {statusMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Mandatory Explicit User Confirmation Modal */}
      {confirmation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div
                className={`rounded-lg p-2 ${
                  confirmation.kind === 'delete_drive'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h3
                  id="drive-confirm-title"
                  className="text-base font-bold text-slate-900"
                >
                  {confirmation.kind === 'overwrite_drive' &&
                    'Timpa File Cadangan di Google Drive?'}
                  {confirmation.kind === 'restore_drive' &&
                    'Pulihkan Database dari Google Drive?'}
                  {confirmation.kind === 'restore_local' &&
                    'Pulihkan Database dari File JSON Lokal?'}
                  {confirmation.kind === 'delete_drive' &&
                    'Hapus File Cadangan dari Google Drive?'}
                </h3>

                {confirmation.kind === 'overwrite_drive' && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    Isi file <span className="font-mono font-semibold text-slate-900">{confirmation.file.name}</span> di Google Drive (diperbarui {formatWitaDateTime(confirmation.file.modifiedTime)}) akan ditimpa dengan snapshot database terbaru berisi{' '}
                    <span className="font-semibold text-slate-900">
                      {numberFmt.format(confirmation.envelope.summary.totalStudents)} murid
                    </span>
                    ,{' '}
                    <span className="font-semibold text-slate-900">
                      {numberFmt.format(confirmation.envelope.summary.totalAttendance)} catatan absensi
                    </span>
                    , dan{' '}
                    <span className="font-semibold text-slate-900">
                      {numberFmt.format(confirmation.envelope.summary.totalUsers)} akun user
                    </span>
                    .
                  </p>
                )}

                {(confirmation.kind === 'restore_drive' ||
                  confirmation.kind === 'restore_local') && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    Seluruh data murid, absensi, daftar user, dan pengaturan lokasi pada server saat ini akan diganti dengan data dari{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {confirmation.kind === 'restore_drive'
                        ? confirmation.file.name
                        : confirmation.fileName}
                    </span>{' '}
                    (ekspor {formatWitaDateTime(confirmation.envelope.exportedAt)}):{' '}
                    <span className="font-semibold text-slate-900">
                      {numberFmt.format(confirmation.envelope.summary.totalStudents)} murid
                    </span>
                    ,{' '}
                    <span className="font-semibold text-slate-900">
                      {numberFmt.format(confirmation.envelope.summary.totalAttendance)} absensi
                    </span>
                    ,{' '}
                    <span className="font-semibold text-slate-900">
                      {numberFmt.format(confirmation.envelope.summary.totalUsers)} user
                    </span>
                    .
                  </p>
                )}

                {confirmation.kind === 'delete_drive' && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    File cadangan{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {confirmation.file.name}
                    </span>{' '}
                    akan dihapus secara permanen dari Google Drive Anda. Tindakan ini tidak dapat dibatalkan.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busyAction === 'confirming'}
                onClick={() => setConfirmation(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyAction === 'confirming'}
                onClick={executeConfirmedAction}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                  confirmation.kind === 'delete_drive'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {busyAction === 'confirming'
                  ? 'Memproses...'
                  : confirmation.kind === 'overwrite_drive'
                    ? 'Konfirmasi Timpa File'
                    : confirmation.kind === 'delete_drive'
                      ? 'Hapus Permanen'
                      : 'Konfirmasi Pulihkan Database'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
