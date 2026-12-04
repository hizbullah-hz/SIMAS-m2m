import { createDefaultCampusGeofence } from './geofence';
import type {
  SchoolDatabaseBackupEnvelope,
  SchoolDatabaseBackupSummary,
  SchoolDatabaseSnapshot,
} from './types';

export const DEFAULT_DRIVE_BACKUP_FILENAME = 'SIMAS_MAN2_Makassar_Database.json';

export function computeBackupSummary(
  snapshot: SchoolDatabaseSnapshot
): SchoolDatabaseBackupSummary {
  const students = Array.isArray(snapshot.students) ? snapshot.students : [];
  const attendance = Array.isArray(snapshot.attendance) ? snapshot.attendance : [];
  const users = Array.isArray(snapshot.users) ? snapshot.users : [];
  const syncHistory = Array.isArray(snapshot.syncHistory) ? snapshot.syncHistory : [];

  return {
    totalStudents: students.length,
    activeStudents: students.filter((s) => s.status === 'Aktif').length,
    totalAttendance: attendance.length,
    totalUsers: users.length,
    totalSyncHistory: syncHistory.length,
  };
}

export function createDriveBackupEnvelope(
  snapshot: SchoolDatabaseSnapshot,
  exportedBy?: string,
  exportedAt: string = new Date().toISOString()
): SchoolDatabaseBackupEnvelope {
  const cloned: SchoolDatabaseSnapshot = JSON.parse(
    JSON.stringify(snapshot)
  ) as SchoolDatabaseSnapshot;

  return {
    appName: 'SIMAS MAN 2 Kota Makassar',
    schoolName: 'MAN 2 Kota Makassar',
    formatVersion: 1,
    exportedAt,
    exportedBy,
    summary: computeBackupSummary(cloned),
    snapshot: cloned,
  };
}

export function validateDriveBackupPayload(
  raw: unknown
):
  | { ok: true; envelope: SchoolDatabaseBackupEnvelope }
  | { ok: false; message: string } {
  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      message: 'Format file cadangan tidak valid (harus berupa objek JSON).',
    };
  }

  const candidate = raw as Partial<SchoolDatabaseBackupEnvelope> &
    Partial<SchoolDatabaseSnapshot>;

  let snapshotCandidate: Partial<SchoolDatabaseSnapshot> | undefined;
  let exportedAt = new Date().toISOString();
  let exportedBy: string | undefined;

  if (candidate.snapshot && typeof candidate.snapshot === 'object') {
    snapshotCandidate = candidate.snapshot;
    if (typeof candidate.exportedAt === 'string' && candidate.exportedAt.trim()) {
      exportedAt = candidate.exportedAt;
    }
    if (typeof candidate.exportedBy === 'string' && candidate.exportedBy.trim()) {
      exportedBy = candidate.exportedBy;
    }
  } else if (Array.isArray(candidate.students)) {
    snapshotCandidate = candidate;
  }

  if (!snapshotCandidate) {
    return {
      ok: false,
      message: 'File cadangan tidak memiliki objek snapshot database sekolah.',
    };
  }

  if (!Array.isArray(snapshotCandidate.students) || snapshotCandidate.students.length === 0) {
    return {
      ok: false,
      message: 'Data murid di dalam file cadangan kosong atau tidak valid.',
    };
  }

  const invalidStudent = snapshotCandidate.students.find(
    (s) =>
      !s ||
      typeof s !== 'object' ||
      typeof s.nis !== 'string' ||
      !s.nis.trim() ||
      typeof s.namaLengkap !== 'string' ||
      !s.namaLengkap.trim() ||
      typeof s.rombelAbsen !== 'string' ||
      !s.rombelAbsen.trim()
  );

  if (invalidStudent) {
    return {
      ok: false,
      message: 'Terdapat baris data murid yang rusak atau tidak memiliki NIS/Nama/Kelas.',
    };
  }

  if (
    snapshotCandidate.attendance !== undefined &&
    !Array.isArray(snapshotCandidate.attendance)
  ) {
    return {
      ok: false,
      message: 'Format data absensi pada file cadangan tidak valid.',
    };
  }

  if (
    snapshotCandidate.syncHistory !== undefined &&
    !Array.isArray(snapshotCandidate.syncHistory)
  ) {
    return {
      ok: false,
      message: 'Format riwayat sinkronisasi pada file cadangan tidak valid.',
    };
  }

  if (
    snapshotCandidate.users !== undefined &&
    !Array.isArray(snapshotCandidate.users)
  ) {
    return {
      ok: false,
      message: 'Format daftar user pada file cadangan tidak valid.',
    };
  }

  const users = Array.isArray(snapshotCandidate.users) ? snapshotCandidate.users : [];
  const hasActiveSuperAdmin = users.some(
    (u) => u && u.role === 'SUPER_ADMIN' && u.status === 'Aktif'
  );
  if (users.length > 0 && !hasActiveSuperAdmin) {
    return {
      ok: false,
      message:
        'File cadangan ditolak karena tidak memiliki minimal 1 akun Super Admin yang berstatus Aktif.',
    };
  }

  const normalizedSnapshot: SchoolDatabaseSnapshot = {
    students: snapshotCandidate.students,
    attendance: Array.isArray(snapshotCandidate.attendance)
      ? snapshotCandidate.attendance
      : [],
    syncHistory: Array.isArray(snapshotCandidate.syncHistory)
      ? snapshotCandidate.syncHistory
      : [],
    users: users.length > 0 ? users : undefined,
    geofence: snapshotCandidate.geofence || createDefaultCampusGeofence(),
    lastMasterSyncAt:
      typeof snapshotCandidate.lastMasterSyncAt === 'string' &&
      snapshotCandidate.lastMasterSyncAt.trim()
        ? snapshotCandidate.lastMasterSyncAt
        : exportedAt,
    masterSourceName:
      typeof snapshotCandidate.masterSourceName === 'string' &&
      snapshotCandidate.masterSourceName.trim()
        ? snapshotCandidate.masterSourceName
        : 'Pulihan Cadangan Google Drive',
    version:
      typeof snapshotCandidate.version === 'number' &&
      Number.isFinite(snapshotCandidate.version)
        ? snapshotCandidate.version
        : 1,
  };

  return {
    ok: true,
    envelope: createDriveBackupEnvelope(normalizedSnapshot, exportedBy, exportedAt),
  };
}
