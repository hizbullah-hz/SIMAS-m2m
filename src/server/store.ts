import fs from 'node:fs';
import path from 'node:path';
import {
  buildTingkatRombel,
  computeSyncDiff,
  extractTingkat,
  parseMasterCsv,
  studentsToCsv,
  validateStudentInput,
} from '../shared/csvSync';
import {
  compareRombelNames,
  computeDashboardStats,
  getTodayWitaDate,
  parseQrPayload,
} from '../shared/qrAttendance';
import { computeMonthlyRecap, monthlyRecapToCsv } from '../shared/monthlyRecap';
import {
  buildDefaultUsersForRombels,
  extractDistinctRombels,
  toPublicUser,
  validateClassAdminAttendanceAccess,
  validateUserFormInput,
} from '../shared/userDirectory';
import {
  createDefaultCampusGeofence,
  validateGeofenceConfigInput,
  verifyDeviceWithinCampusGeofence,
} from '../shared/geofence';
import { hashPassword, verifyConfiguredPasscode, verifyPassword } from './auth';
import {
  createDriveBackupEnvelope,
  validateDriveBackupPayload,
} from '../shared/driveBackup';
import type {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  CampusGeofenceConfig,
  DeviceGpsLocation,
  MonthlyRecapResult,
  PublicUser,
  SchoolDatabaseBackupEnvelope,
  SchoolDatabaseSnapshot,
  SchoolUserRecord,
  Student,
  StudentFormInput,
  SyncDiffSummary,
  SyncMode,
  Tingkat,
  UserFormInput,
} from '../shared/types';

const MASTER_CSV_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/Data_Siswa_MAN_2_Mks_efa840b0'
);
const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE_PATH = path.resolve(DB_DIR, 'school-db.json');

export class SchoolStore {
  private db: SchoolDatabaseSnapshot;
  private listeners: Set<(event: { type: string; version: number; reason: string }) => void>;

  constructor() {
    this.listeners = new Set();
    this.db = this.loadOrSeedDatabase();
  }

  private loadOrSeedDatabase(): SchoolDatabaseSnapshot {
    if (fs.existsSync(DB_FILE_PATH)) {
      try {
        const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as SchoolDatabaseSnapshot;
        if (Array.isArray(parsed.students) && parsed.students.length > 0) {
          const rombels = extractDistinctRombels(parsed.students);
          const hadUsers = Array.isArray(parsed.users);
          const synced = buildDefaultUsersForRombels(rombels, parsed.users ?? []);
          parsed.users = synced.users;
          const hadGeofence = Boolean(parsed.geofence);
          if (!parsed.geofence) {
            parsed.geofence = createDefaultCampusGeofence();
          }
          if (!hadUsers || synced.addedCount > 0 || !hadGeofence) {
            this.persist(parsed);
          }
          return parsed;
        }
      } catch {
        // Fallback to re-seeding from master CSV
      }
    }

    const now = new Date().toISOString();
    const csvText = fs.existsSync(MASTER_CSV_PATH)
      ? fs.readFileSync(MASTER_CSV_PATH, 'utf-8')
      : '';
    const parsed = parseMasterCsv(csvText, now);
    const rombels = extractDistinctRombels(parsed.students);
    const initialUsers = buildDefaultUsersForRombels(rombels, [], now).users;

    const initialDb: SchoolDatabaseSnapshot = {
      students: parsed.students,
      attendance: [],
      syncHistory: [
        {
          id: `sync-init-${Date.now()}`,
          timestamp: now,
          sourceName: 'Data_Siswa_MAN_2_Mks_efa840b0 (Master Awal)',
          mode: 'replace_archive',
          totalRows: parsed.students.length,
          added: parsed.students.length,
          updated: 0,
          unchanged: 0,
          archived: 0,
        },
      ],
      users: initialUsers,
      geofence: createDefaultCampusGeofence(now),
      lastMasterSyncAt: now,
      masterSourceName: 'Data_Siswa_MAN_2_Mks_efa840b0',
      version: 1,
    };

    this.persist(initialDb);
    return initialDb;
  }

  private persist(snapshot: SchoolDatabaseSnapshot = this.db): void {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    const tempPath = `${DB_FILE_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(snapshot), 'utf-8');
    fs.renameSync(tempPath, DB_FILE_PATH);
  }

  private notify(reason: string): void {
    this.db.version += 1;
    this.persist();
    const payload = { type: 'state_updated', version: this.db.version, reason };
    for (const listener of this.listeners) {
      listener(payload);
    }
  }

  private ensureUsersArray(): SchoolUserRecord[] {
    if (!Array.isArray(this.db.users)) {
      const rombels = extractDistinctRombels(this.db.students);
      this.db.users = buildDefaultUsersForRombels(rombels, []).users;
    }
    return this.db.users;
  }

  private syncClassUsersInternal(): number {
    const rombels = extractDistinctRombels(this.db.students);
    const { users, addedCount } = buildDefaultUsersForRombels(
      rombels,
      this.ensureUsersArray()
    );
    this.db.users = users;
    return addedCount;
  }

  subscribe(listener: (event: { type: string; version: number; reason: string }) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // --- Auth & User Management ---

  needsBootstrap(): boolean {
    if (process.env.SUPER_ADMIN_PASSCODE?.trim()) {
      return false;
    }
    const users = this.ensureUsersArray();
    return !users.some((u) => u.role === 'SUPER_ADMIN' && Boolean(u.passwordHash));
  }

  bootstrapSuperAdmin(params: {
    password: string;
    namaLengkap?: string;
    email?: string;
  }): { ok: true; user: PublicUser } | { ok: false; message: string } {
    if (!this.needsBootstrap()) {
      return {
        ok: false,
        message: 'Akun Super Admin sudah diaktivasi sebelumnya. Silakan login menggunakan username dan password.',
      };
    }

    const password = params.password ?? '';
    if (password.length < 6) {
      return {
        ok: false,
        message: 'Password Super Admin minimal 6 karakter.',
      };
    }

    const users = this.ensureUsersArray();
    const now = new Date().toISOString();
    let superAdmin = users.find((u) => u.role === 'SUPER_ADMIN');

    if (!superAdmin) {
      superAdmin = {
        id: 'usr-superadmin',
        username: 'superadmin',
        namaLengkap: params.namaLengkap?.trim() || 'Super Admin MAN 2 Kota Makassar',
        email: params.email?.trim() || 'hizbullah@man2kotamakassar.sch.id',
        role: 'SUPER_ADMIN',
        status: 'Aktif',
        passwordHash: hashPassword(password),
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      users.unshift(superAdmin);
    } else {
      if (params.namaLengkap?.trim()) {
        superAdmin.namaLengkap = params.namaLengkap.trim();
      }
      if (params.email?.trim()) {
        superAdmin.email = params.email.trim();
      }
      superAdmin.passwordHash = hashPassword(password);
      superAdmin.status = 'Aktif';
      superAdmin.updatedAt = now;
      superAdmin.lastLoginAt = now;
    }

    this.notify('auth_bootstrap_superadmin');
    return { ok: true, user: toPublicUser(superAdmin) };
  }

  authenticateUser(
    username: string,
    password: string
  ): { ok: true; user: PublicUser } | { ok: false; message: string } {
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      return { ok: false, message: 'Username dan password wajib diisi.' };
    }

    const users = this.ensureUsersArray();
    const user = users.find((u) => u.username.toLowerCase() === cleanUsername);
    if (!user) {
      return { ok: false, message: 'Username atau password tidak sesuai.' };
    }

    if (user.status !== 'Aktif') {
      return {
        ok: false,
        message: 'Akun ini berstatus Nonaktif. Hubungi Super Admin MAN 2 Kota Makassar.',
      };
    }

    let valid = false;
    const configuredPasscode = process.env.SUPER_ADMIN_PASSCODE?.trim();
    if (user.role === 'SUPER_ADMIN' && user.username === 'superadmin' && configuredPasscode) {
      valid = verifyConfiguredPasscode(password, configuredPasscode);
    } else {
      valid = verifyPassword(password, user.passwordHash);
    }

    if (!valid) {
      if (user.role === 'CLASS_ADMIN' && !user.passwordHash) {
        return {
          ok: false,
          message: `Password untuk akun ${user.username} belum diatur oleh Super Admin.`,
        };
      }
      return { ok: false, message: 'Username atau password tidak sesuai.' };
    }

    user.lastLoginAt = new Date().toISOString();
    this.persist();
    return { ok: true, user: toPublicUser(user) };
  }

  getUserById(userId: string): PublicUser | null {
    const user = this.ensureUsersArray().find((u) => u.id === userId);
    return user ? toPublicUser(user) : null;
  }

  listUsers(): { users: PublicUser[]; availableRombels: string[] } {
    const users = this.ensureUsersArray();
    return {
      users: users.map(toPublicUser),
      availableRombels: extractDistinctRombels(this.db.students),
    };
  }

  createUser(
    input: UserFormInput
  ): { ok: true; user: PublicUser } | { ok: false; errors: Record<string, string> } {
    const users = this.ensureUsersArray();
    const availableRombels = extractDistinctRombels(this.db.students);
    const errors = validateUserFormInput(input, users, availableRombels, {
      requirePassword: true,
    });
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    const now = new Date().toISOString();
    const cleanUsername = input.username.trim().toLowerCase();
    const assignedRombel =
      input.role === 'CLASS_ADMIN' ? input.assignedRombel?.trim() : undefined;

    const newUser: SchoolUserRecord = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      username: cleanUsername,
      namaLengkap: input.namaLengkap.trim(),
      email: input.email.trim() || `${cleanUsername}@man2kotamakassar.sch.id`,
      role: input.role,
      assignedRombel,
      status: input.status || 'Aktif',
      passwordHash: hashPassword(input.password!),
      createdAt: now,
      updatedAt: now,
    };

    users.push(newUser);
    users.sort((a, b) => {
      if (a.role !== b.role) return a.role === 'SUPER_ADMIN' ? -1 : 1;
      if (a.role === 'CLASS_ADMIN' && b.role === 'CLASS_ADMIN') {
        return compareRombelNames(a.assignedRombel || a.username, b.assignedRombel || b.username);
      }
      return a.username.localeCompare(b.username, 'id');
    });

    this.notify(`user_created:${newUser.username}`);
    return { ok: true, user: toPublicUser(newUser) };
  }

  updateUser(
    userId: string,
    input: Partial<UserFormInput>,
    actorId: string
  ): { ok: true; user: PublicUser } | { ok: false; errors: Record<string, string>; notFound?: boolean } {
    const users = this.ensureUsersArray();
    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      return { ok: false, notFound: true, errors: { username: 'User tidak ditemukan.' } };
    }

    const existing = users[idx];
    const mergedInput: Partial<UserFormInput> = {
      username: input.username ?? existing.username,
      namaLengkap: input.namaLengkap ?? existing.namaLengkap,
      email: input.email ?? existing.email,
      role: input.role ?? existing.role,
      assignedRombel:
        (input.role ?? existing.role) === 'CLASS_ADMIN'
          ? (input.assignedRombel ?? existing.assignedRombel)
          : undefined,
      status: input.status ?? existing.status,
      password: input.password,
    };

    const availableRombels = extractDistinctRombels(this.db.students);
    const errors = validateUserFormInput(mergedInput, users, availableRombels, {
      editingUserId: userId,
      requirePassword: false,
    });

    // Guard against locking out the last active Super Admin
    const remainingActiveSuperAdmins = users.filter(
      (u) => u.id !== userId && u.role === 'SUPER_ADMIN' && u.status === 'Aktif'
    ).length;

    if (
      existing.role === 'SUPER_ADMIN' &&
      (mergedInput.role !== 'SUPER_ADMIN' || mergedInput.status !== 'Aktif') &&
      remainingActiveSuperAdmins === 0
    ) {
      errors.role = 'Minimal harus ada 1 akun Super Admin yang berstatus Aktif.';
    }

    if (userId === actorId && mergedInput.status === 'Nonaktif') {
      errors.status = 'Anda tidak dapat menonaktifkan akun yang sedang digunakan login.';
    }

    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    const now = new Date().toISOString();
    const updated: SchoolUserRecord = {
      ...existing,
      username: mergedInput.username!.trim().toLowerCase(),
      namaLengkap: mergedInput.namaLengkap!.trim(),
      email: mergedInput.email?.trim() || existing.email,
      role: mergedInput.role!,
      assignedRombel:
        mergedInput.role === 'CLASS_ADMIN' ? mergedInput.assignedRombel?.trim() : undefined,
      status: mergedInput.status || 'Aktif',
      passwordHash:
        mergedInput.password && mergedInput.password.length >= 6
          ? hashPassword(mergedInput.password)
          : existing.passwordHash,
      updatedAt: now,
    };

    users[idx] = updated;
    this.notify(`user_updated:${updated.username}`);
    return { ok: true, user: toPublicUser(updated) };
  }

  deleteUser(
    userId: string,
    actorId: string
  ): { ok: true } | { ok: false; message: string; notFound?: boolean } {
    const users = this.ensureUsersArray();
    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, notFound: true, message: 'User tidak ditemukan.' };
    }
    if (target.id === actorId) {
      return { ok: false, message: 'Akun yang sedang aktif digunakan tidak dapat dihapus.' };
    }
    if (target.role === 'SUPER_ADMIN') {
      const otherActiveSuperAdmins = users.filter(
        (u) => u.id !== userId && u.role === 'SUPER_ADMIN' && u.status === 'Aktif'
      ).length;
      if (otherActiveSuperAdmins === 0) {
        return { ok: false, message: 'Tidak dapat menghapus satu-satunya akun Super Admin aktif.' };
      }
    }

    this.db.users = users.filter((u) => u.id !== userId);
    this.notify(`user_deleted:${target.username}`);
    return { ok: true };
  }

  syncClassUsersAction(): { addedCount: number; users: PublicUser[] } {
    const addedCount = this.syncClassUsersInternal();
    if (addedCount > 0) {
      this.notify(`users_synced_classes:${addedCount}`);
    }
    return {
      addedCount,
      users: this.ensureUsersArray().map(toPublicUser),
    };
  }

  bulkSetClassAdminPasswords(params: {
    password: string;
    overwriteExisting?: boolean;
  }): { ok: true; updatedCount: number } | { ok: false; message: string } {
    const password = params.password ?? '';
    if (password.length < 6) {
      return { ok: false, message: 'Password minimal 6 karakter.' };
    }

    const users = this.ensureUsersArray();
    const now = new Date().toISOString();
    let updatedCount = 0;

    for (const u of users) {
      if (u.role !== 'CLASS_ADMIN') continue;
      if (!params.overwriteExisting && u.passwordHash) continue;
      u.passwordHash = hashPassword(password);
      u.updatedAt = now;
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      this.notify(`users_bulk_password:${updatedCount}`);
    }
    return { ok: true, updatedCount };
  }

  getGeofence(): CampusGeofenceConfig {
    if (!this.db.geofence) {
      this.db.geofence = createDefaultCampusGeofence();
      this.persist();
    }
    return this.db.geofence;
  }

  updateGeofence(
    input: Partial<CampusGeofenceConfig>,
    actorUsername?: string
  ): { ok: true; geofence: CampusGeofenceConfig } | { ok: false; errors: Record<string, string> } {
    const validated = validateGeofenceConfigInput(input);
    if (!validated.ok) {
      return { ok: false, errors: validated.errors };
    }
    const updated: CampusGeofenceConfig = {
      ...validated.config,
      updatedAt: new Date().toISOString(),
      updatedBy: actorUsername,
    };
    this.db.geofence = updated;
    this.notify('geofence_updated');
    return { ok: true, geofence: updated };
  }

  // --- School State & Attendance ---

  getState(date: string = getTodayWitaDate(), viewer?: PublicUser) {
    const isClassAdmin = viewer?.role === 'CLASS_ADMIN' && Boolean(viewer.assignedRombel);
    const scopedStudents = isClassAdmin
      ? this.db.students.filter(
          (s) => s.rombelAbsen.toLowerCase() === viewer!.assignedRombel!.toLowerCase()
        )
      : this.db.students;

    const attendanceForDate = this.db.attendance.filter((a) => {
      if (a.date !== date) return false;
      if (isClassAdmin) {
        return a.rombelAbsen.toLowerCase() === viewer!.assignedRombel!.toLowerCase();
      }
      return true;
    });

    const stats = computeDashboardStats(scopedStudents, attendanceForDate);
    return {
      date,
      students: scopedStudents,
      attendance: attendanceForDate,
      stats,
      geofence: this.getGeofence(),
      syncHistory: isClassAdmin ? [] : this.db.syncHistory.slice(0, 20),
      lastMasterSyncAt: this.db.lastMasterSyncAt,
      masterSourceName: this.db.masterSourceName,
      version: this.db.version,
    };
  }

  getMonthlyRecap(
    month: string = getTodayWitaDate().slice(0, 7),
    filters?: { tingkat?: 'all' | Tingkat; rombelAbsen?: string },
    viewer?: PublicUser
  ): MonthlyRecapResult & { version: number } {
    const effectiveFilters =
      viewer?.role === 'CLASS_ADMIN' && viewer.assignedRombel
        ? { tingkat: 'all' as const, rombelAbsen: viewer.assignedRombel }
        : filters;

    const recap = computeMonthlyRecap(
      this.db.students,
      this.db.attendance,
      month,
      effectiveFilters
    );
    return {
      ...recap,
      version: this.db.version,
    };
  }

  exportMonthlyRecapCsv(
    month: string = getTodayWitaDate().slice(0, 7),
    filters?: { tingkat?: 'all' | Tingkat; rombelAbsen?: string },
    viewer?: PublicUser
  ): string {
    const effectiveFilters =
      viewer?.role === 'CLASS_ADMIN' && viewer.assignedRombel
        ? { tingkat: 'all' as const, rombelAbsen: viewer.assignedRombel }
        : filters;

    const recap = computeMonthlyRecap(
      this.db.students,
      this.db.attendance,
      month,
      effectiveFilters
    );
    return monthlyRecapToCsv(recap);
  }

  addStudent(input: StudentFormInput): { ok: true; student: Student } | { ok: false; errors: Record<string, string> } {
    const errors = validateStudentInput(input, this.db.students);
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    const now = new Date().toISOString();
    const rombelAbsen = input.rombelAbsen.trim();
    const tingkat = extractTingkat(input.tingkatRombel || '', rombelAbsen);
    const tingkatRombel = input.tingkatRombel?.trim() || buildTingkatRombel(tingkat, rombelAbsen);

    const newStudent: Student = {
      id: input.nis.trim(),
      no: this.db.students.length + 1,
      namaLengkap: input.namaLengkap.trim(),
      nis: input.nis.trim(),
      nisn: input.nisn.trim(),
      nik: input.nik.trim(),
      tempatLahir: input.tempatLahir.trim(),
      tanggalLahir: input.tanggalLahir.trim(),
      tingkatRombel,
      rombelAbsen,
      tingkat,
      jenisKelamin: input.jenisKelamin,
      status: input.status || 'Aktif',
      updatedAt: now,
    };

    this.db.students.push(newStudent);
    this.syncClassUsersInternal();
    this.notify(`student_added:${newStudent.nis}`);
    return { ok: true, student: newStudent };
  }

  updateStudent(
    targetNis: string,
    input: StudentFormInput
  ): { ok: true; student: Student } | { ok: false; errors: Record<string, string>; notFound?: boolean } {
    const idx = this.db.students.findIndex((s) => s.nis === targetNis);
    if (idx === -1) {
      return { ok: false, notFound: true, errors: { nis: 'Data siswa tidak ditemukan.' } };
    }

    const errors = validateStudentInput(input, this.db.students, targetNis);
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    const existing = this.db.students[idx];
    const now = new Date().toISOString();
    const rombelAbsen = input.rombelAbsen.trim();
    const tingkat = extractTingkat(input.tingkatRombel || '', rombelAbsen);
    const tingkatRombel = input.tingkatRombel?.trim() || buildTingkatRombel(tingkat, rombelAbsen);

    const updatedStudent: Student = {
      ...existing,
      id: input.nis.trim(),
      namaLengkap: input.namaLengkap.trim(),
      nis: input.nis.trim(),
      nisn: input.nisn.trim(),
      nik: input.nik.trim(),
      tempatLahir: input.tempatLahir.trim(),
      tanggalLahir: input.tanggalLahir.trim(),
      tingkatRombel,
      rombelAbsen,
      tingkat,
      jenisKelamin: input.jenisKelamin,
      status: input.status || 'Aktif',
      updatedAt: now,
    };

    this.db.students[idx] = updatedStudent;

    // Keep attendance records synced if NIS/name/rombel changed
    for (const att of this.db.attendance) {
      if (att.nis === targetNis) {
        att.nis = updatedStudent.nis;
        att.namaLengkap = updatedStudent.namaLengkap;
        att.rombelAbsen = updatedStudent.rombelAbsen;
        att.tingkat = updatedStudent.tingkat;
        att.id = `${att.date}_${updatedStudent.nis}`;
      }
    }

    this.syncClassUsersInternal();
    this.notify(`student_updated:${updatedStudent.nis}`);
    return { ok: true, student: updatedStudent };
  }

  deleteStudent(nis: string): boolean {
    const beforeLen = this.db.students.length;
    this.db.students = this.db.students
      .filter((s) => s.nis !== nis)
      .map((s, idx) => ({ ...s, no: idx + 1 }));
    if (this.db.students.length === beforeLen) {
      return false;
    }
    this.db.attendance = this.db.attendance.filter((a) => a.nis !== nis);
    this.notify(`student_deleted:${nis}`);
    return true;
  }

  recordAttendanceScan(
    params: {
      payload: string;
      expectedRombel?: string;
      strictClassMatch?: boolean;
      date?: string;
      status?: AttendanceStatus;
      method?: AttendanceMethod;
      note?: string;
      location?: DeviceGpsLocation;
    },
    actor?: PublicUser
  ): {
    ok: boolean;
    kind: 'student_recorded' | 'class_selected' | 'error';
    message: string;
    record?: AttendanceRecord;
    student?: Student;
    rombelAbsen?: string;
    alreadyRecorded?: boolean;
    classMismatch?: boolean;
    forbidden?: boolean;
    outOfGeofence?: boolean;
    distanceMeters?: number;
  } {
    const todayWitaDate = getTodayWitaDate();
    const parsed = parseQrPayload(params.payload);
    const geofence = this.getGeofence();
    let verifiedDistanceMeters: number | undefined;

    if (actor) {
      const accessCheck = validateClassAdminAttendanceAccess({
        user: actor,
        requestedDate: params.date,
        todayWitaDate,
        targetRombel:
          parsed.type === 'class' ? parsed.rombelAbsen : params.expectedRombel,
      });

      if (!accessCheck.ok) {
        return {
          ok: false,
          kind: 'error',
          forbidden: true,
          message: accessCheck.message,
        };
      }

      const gpsCheck = verifyDeviceWithinCampusGeofence({
        role: actor.role,
        geofence,
        location: params.location,
      });
      if (!gpsCheck.ok) {
        return {
          ok: false,
          kind: 'error',
          forbidden: true,
          outOfGeofence: true,
          distanceMeters: gpsCheck.distanceMeters,
          message: gpsCheck.message,
        };
      }
      verifiedDistanceMeters = gpsCheck.distanceMeters;
    }

    const isClassAdmin = actor?.role === 'CLASS_ADMIN';
    const effectiveDate = isClassAdmin
      ? todayWitaDate
      : params.date || todayWitaDate;
    const effectiveExpectedRombel = isClassAdmin
      ? actor.assignedRombel
      : params.expectedRombel;
    const effectiveStrictClassMatch = isClassAdmin
      ? true
      : params.strictClassMatch;

    if (parsed.type === 'class') {
      if (
        isClassAdmin &&
        actor.assignedRombel &&
        parsed.rombelAbsen.toLowerCase() !== actor.assignedRombel.toLowerCase()
      ) {
        return {
          ok: false,
          kind: 'error',
          forbidden: true,
          message: `Akun Admin Kelas ${actor.assignedRombel} tidak memiliki akses absensi untuk kelas ${parsed.rombelAbsen}.`,
        };
      }

      return {
        ok: true,
        kind: 'class_selected',
        rombelAbsen: parsed.rombelAbsen,
        message: `Kelas ${parsed.rombelAbsen} dipilih untuk sesi absensi.`,
      };
    }

    const searchCode = parsed.type === 'student' ? parsed.nis : params.payload.trim();
    const student = this.db.students.find(
      (s) => s.nis === searchCode || (s.nisn && s.nisn === searchCode)
    );

    if (!student) {
      return {
        ok: false,
        kind: 'error',
        message: `Kode QR / NIS "${searchCode}" tidak ditemukan dalam master data siswa MAN 2 Kota Makassar.`,
      };
    }

    if (student.status !== 'Aktif') {
      return {
        ok: false,
        kind: 'error',
        student,
        message: `Siswa ${student.namaLengkap} (${student.nis}) berstatus ${student.status}.`,
      };
    }

    if (
      effectiveStrictClassMatch &&
      effectiveExpectedRombel &&
      student.rombelAbsen.toLowerCase() !== effectiveExpectedRombel.toLowerCase()
    ) {
      return {
        ok: false,
        kind: 'error',
        student,
        classMismatch: true,
        forbidden: isClassAdmin,
        message: `${student.namaLengkap} terdaftar di kelas ${student.rombelAbsen}, bukan ${effectiveExpectedRombel}.`,
      };
    }

    const status: AttendanceStatus = params.status || 'Hadir';
    const method: AttendanceMethod = params.method || 'QR_SCANNER';
    const now = new Date().toISOString();
    const recordId = `${effectiveDate}_${student.nis}`;

    const existingIdx = this.db.attendance.findIndex((a) => a.id === recordId);
    const alreadyRecorded = existingIdx !== -1 && this.db.attendance[existingIdx].status === status;

    const record: AttendanceRecord = {
      id: recordId,
      date: effectiveDate,
      nis: student.nis,
      namaLengkap: student.namaLengkap,
      rombelAbsen: student.rombelAbsen,
      tingkat: student.tingkat,
      status,
      scannedAt: existingIdx !== -1 ? this.db.attendance[existingIdx].scannedAt : now,
      method,
      note: params.note?.trim() || undefined,
      recordedBy: actor?.username,
      recordedByRole: actor?.role,
      location:
        params.location && typeof verifiedDistanceMeters === 'number'
          ? {
              latitude: params.location.latitude,
              longitude: params.location.longitude,
              accuracyMeters: params.location.accuracyMeters,
              distanceMeters: verifiedDistanceMeters,
            }
          : undefined,
    };

    if (existingIdx !== -1) {
      this.db.attendance[existingIdx] = {
        ...record,
        scannedAt: status === this.db.attendance[existingIdx].status ? this.db.attendance[existingIdx].scannedAt : now,
      };
    } else {
      this.db.attendance.unshift(record);
    }

    this.notify(`attendance:${student.nis}:${status}`);
    return {
      ok: true,
      kind: 'student_recorded',
      record,
      student,
      rombelAbsen: student.rombelAbsen,
      alreadyRecorded,
      message: alreadyRecorded
        ? `${student.namaLengkap} (${student.rombelAbsen}) sudah tercatat ${status}.`
        : `${student.namaLengkap} (${student.rombelAbsen}) berhasil dicatat ${status}.`,
    };
  }

  getMasterCsvText(): string {
    if (fs.existsSync(MASTER_CSV_PATH)) {
      return fs.readFileSync(MASTER_CSV_PATH, 'utf-8');
    }
    return studentsToCsv(this.db.students);
  }

  previewSync(params: { csvText?: string; useDefaultMaster?: boolean; mode: SyncMode }): {
    ok: boolean;
    errors: Array<{ row: number; reason: string }>;
    summary?: SyncDiffSummary;
  } {
    const rawCsv = params.useDefaultMaster ? this.getMasterCsvText() : (params.csvText ?? '');
    const parsed = parseMasterCsv(rawCsv);
    if (parsed.students.length === 0) {
      return { ok: false, errors: parsed.errors };
    }
    const { summary } = computeSyncDiff(this.db.students, parsed.students, params.mode);
    return {
      ok: true,
      errors: parsed.errors,
      summary,
    };
  }

  applySync(params: {
    csvText?: string;
    useDefaultMaster?: boolean;
    sourceName?: string;
    mode: SyncMode;
  }) {
    const rawCsv = params.useDefaultMaster ? this.getMasterCsvText() : (params.csvText ?? '');
    const now = new Date().toISOString();
    const parsed = parseMasterCsv(rawCsv, now);
    if (parsed.students.length === 0) {
      return { ok: false as const, errors: parsed.errors };
    }

    const { summary, mergedStudents } = computeSyncDiff(
      this.db.students,
      parsed.students,
      params.mode,
      now
    );

    const sourceName = params.useDefaultMaster
      ? 'Data_Siswa_MAN_2_Mks_efa840b0'
      : params.sourceName?.trim() || 'Unggahan CSV Manual';

    this.db.students = mergedStudents;
    this.db.lastMasterSyncAt = now;
    this.db.masterSourceName = sourceName;
    this.db.syncHistory.unshift({
      id: `sync-${Date.now()}`,
      timestamp: now,
      sourceName,
      mode: params.mode,
      totalRows: summary.totalIncoming,
      added: summary.addedCount,
      updated: summary.updatedCount,
      unchanged: summary.unchangedCount,
      archived: summary.archivedCount,
    });

    this.syncClassUsersInternal();
    this.notify(`sync:${sourceName}`);
    return {
      ok: true as const,
      errors: parsed.errors,
      summary,
      sourceName,
    };
  }

  exportCurrentCsv(): string {
    return studentsToCsv(this.db.students);
  }

  exportDatabaseBackup(exportedBy?: string): SchoolDatabaseBackupEnvelope {
    return createDriveBackupEnvelope(this.db, exportedBy);
  }

  restoreDatabaseBackup(
    payload: unknown,
    actorUsername?: string
  ):
    | {
        ok: true;
        envelope: SchoolDatabaseBackupEnvelope;
        version: number;
      }
    | { ok: false; message: string } {
    const validated = validateDriveBackupPayload(payload);
    if (!validated.ok) {
      return validated;
    }

    const nextSnapshot = validated.envelope.snapshot;
    const preservedUsers =
      Array.isArray(nextSnapshot.users) && nextSnapshot.users.length > 0
        ? nextSnapshot.users
        : this.ensureUsersArray();

    // Ensure at least one active Super Admin keeps a valid login password if current DB already had one
    const currentSuperAdminWithHash = this.ensureUsersArray().find(
      (u) => u.role === 'SUPER_ADMIN' && u.status === 'Aktif' && Boolean(u.passwordHash)
    );
    const restoredHasSuperAdminHash = preservedUsers.some(
      (u) => u.role === 'SUPER_ADMIN' && u.status === 'Aktif' && Boolean(u.passwordHash)
    );
    if (!restoredHasSuperAdminHash && currentSuperAdminWithHash) {
      const targetSuper = preservedUsers.find(
        (u) => u.role === 'SUPER_ADMIN' && u.status === 'Aktif'
      );
      if (targetSuper) {
        targetSuper.passwordHash = currentSuperAdminWithHash.passwordHash;
      }
    }

    const nextVersion = Math.max(this.db.version, nextSnapshot.version || 1);
    this.db = {
      ...nextSnapshot,
      users: preservedUsers,
      geofence: nextSnapshot.geofence || this.getGeofence(),
      version: nextVersion,
    };

    this.syncClassUsersInternal();
    this.notify(`backup_restored:${actorUsername || 'superadmin'}`);

    return {
      ok: true,
      envelope: createDriveBackupEnvelope(this.db, actorUsername),
      version: this.db.version,
    };
  }
}

