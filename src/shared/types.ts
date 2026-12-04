export type Gender = 'L' | 'P';

export type StudentStatus = 'Aktif' | 'Mutasi' | 'Lulus' | 'Nonaktif';

export type AttendanceStatus = 'Hadir' | 'Izin' | 'Sakit' | 'Alpa';

export type AttendanceMethod = 'QR_CAMERA' | 'QR_SCANNER' | 'MANUAL';

export type Tingkat = '10' | '11' | '12';

export interface Student {
  id: string;
  no: number;
  namaLengkap: string;
  nis: string;
  nisn: string;
  nik: string;
  tempatLahir: string;
  tanggalLahir: string;
  tingkatRombel: string;
  rombelAbsen: string;
  tingkat: Tingkat;
  jenisKelamin: Gender;
  status: StudentStatus;
  updatedAt: string;
}

export interface StudentFormInput {
  namaLengkap: string;
  nis: string;
  nisn: string;
  nik: string;
  tempatLahir: string;
  tanggalLahir: string;
  tingkatRombel: string;
  rombelAbsen: string;
  jenisKelamin: Gender;
  status: StudentStatus;
}

export type UserRole = 'SUPER_ADMIN' | 'CLASS_ADMIN';

export type UserAccountStatus = 'Aktif' | 'Nonaktif';

export interface SchoolUserRecord {
  id: string;
  username: string;
  namaLengkap: string;
  email: string;
  role: UserRole;
  assignedRombel?: string;
  status: UserAccountStatus;
  passwordHash: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface PublicUser {
  id: string;
  username: string;
  namaLengkap: string;
  email: string;
  role: UserRole;
  assignedRombel?: string;
  status: UserAccountStatus;
  hasPassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface UserFormInput {
  username: string;
  namaLengkap: string;
  email: string;
  role: UserRole;
  assignedRombel?: string;
  status: UserAccountStatus;
  password?: string;
}

export interface CampusGeofenceConfig {
  enabled: boolean;
  schoolName: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  maxAccuracyMeters: number;
  updatedAt: string;
  updatedBy?: string;
}

export interface DeviceGpsLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  capturedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  nis: string;
  namaLengkap: string;
  rombelAbsen: string;
  tingkat: Tingkat;
  status: AttendanceStatus;
  scannedAt: string;
  method: AttendanceMethod;
  note?: string;
  recordedBy?: string;
  recordedByRole?: UserRole;
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
    distanceMeters: number;
  };
}

export type SyncMode = 'upsert' | 'replace_archive';

export interface SyncDiffSummary {
  totalIncoming: number;
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
  archivedCount: number;
  added: Student[];
  updated: Array<{ before: Student; after: Student; changedFields: string[] }>;
  archived: Student[];
}

export interface SyncHistoryEntry {
  id: string;
  timestamp: string;
  sourceName: string;
  mode: SyncMode;
  totalRows: number;
  added: number;
  updated: number;
  unchanged: number;
  archived: number;
}

export interface RombelStat {
  rombelAbsen: string;
  tingkat: Tingkat;
  totalActive: number;
  maleCount: number;
  femaleCount: number;
  hadirCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
  belumAbsenCount: number;
  attendanceRate: number;
}

export interface DashboardStats {
  totalStudents: number;
  totalActive: number;
  totalInactive: number;
  maleActive: number;
  femaleActive: number;
  byGrade: Record<Tingkat, { total: number; male: number; female: number; hadir: number }>;
  attendanceToday: {
    hadir: number;
    izin: number;
    sakit: number;
    alpa: number;
    belumAbsen: number;
    rate: number;
  };
  rombels: RombelStat[];
}

export interface SchoolDatabaseSnapshot {
  students: Student[];
  attendance: AttendanceRecord[];
  syncHistory: SyncHistoryEntry[];
  users?: SchoolUserRecord[];
  geofence?: CampusGeofenceConfig;
  lastMasterSyncAt: string;
  masterSourceName: string;
  version: number;
}

export interface MonthlyStudentRecap {
  nis: string;
  namaLengkap: string;
  rombelAbsen: string;
  tingkat: Tingkat;
  jenisKelamin: Gender;
  hadir: number;
  izin: number;
  sakit: number;
  alpa: number;
  totalRecorded: number;
  activeDaysInRombel: number;
  attendanceRate: number;
  dailyStatuses: Record<string, AttendanceStatus>;
}

export interface MonthlyRombelRecap {
  rombelAbsen: string;
  tingkat: Tingkat;
  totalActive: number;
  activeDays: number;
  hadir: number;
  izin: number;
  sakit: number;
  alpa: number;
  attendanceRate: number;
}

export interface MonthlyRecapResult {
  month: string;
  daysInMonth: number;
  activeDates: string[];
  totals: {
    totalStudents: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpa: number;
    activeDays: number;
    attendanceRate: number;
  };
  students: MonthlyStudentRecap[];
  rombels: MonthlyRombelRecap[];
}

export interface SchoolDatabaseBackupSummary {
  totalStudents: number;
  activeStudents: number;
  totalAttendance: number;
  totalUsers: number;
  totalSyncHistory: number;
}

export interface SchoolDatabaseBackupEnvelope {
  appName: string;
  schoolName: string;
  formatVersion: 1;
  exportedAt: string;
  exportedBy?: string;
  summary: SchoolDatabaseBackupSummary;
  snapshot: SchoolDatabaseSnapshot;
}

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
}


