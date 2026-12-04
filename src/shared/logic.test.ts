import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeSyncDiff,
  extractTingkat,
  parseMasterCsv,
  studentsToCsv,
  validateStudentInput,
} from './csvSync';
import {
  compareRombelNames,
  computeDashboardStats,
  encodeClassQrPayload,
  encodeStudentQrPayload,
  parseQrPayload,
} from './qrAttendance';
import { computeMonthlyRecap, monthlyRecapToCsv } from './monthlyRecap';

test('parseMasterCsv parses the uploaded MAN 2 Kota Makassar CSV with 1,416 students accurately', () => {
  const csvPath = path.resolve(process.cwd(), 'public/assets/aistudio/Data_Siswa_MAN_2_Mks_efa840b0');
  const csvText = fs.readFileSync(csvPath, 'utf-8');
  const result = parseMasterCsv(csvText, '2026-12-03T08:00:00.000Z');

  assert.equal(result.errors.length, 0);
  assert.equal(result.students.length, 1416);

  const first = result.students[0];
  assert.equal(first.nis, '260004');
  assert.equal(first.namaLengkap, 'Aisdat Yusuf Pratama');
  assert.equal(first.rombelAbsen, 'X SKS');
  assert.equal(first.tingkat, '10');
  assert.equal(first.jenisKelamin, 'L');
  assert.equal(first.status, 'Aktif');

  const xiiLp = result.students.find((s) => s.nis === '250001');
  assert.ok(xiiLp);
  assert.equal(xiiLp.tingkat, '12');
  assert.equal(xiiLp.rombelAbsen, 'XII SKS');
});

test('extractTingkat distinguishes X, XI, and XII properly', () => {
  assert.equal(extractTingkat('Kelas 10 - X SKS', 'X SKS'), '10');
  assert.equal(extractTingkat('Kelas 11 - XI-A', 'XI-A'), '11');
  assert.equal(extractTingkat('Kelas 12 - XII-LP', 'XII SKS'), '12');
});

test('computeSyncDiff detects additions, field updates, unchanged, and archived records', () => {
  const base = parseMasterCsv(
    [
      'NO,Nama Lengkap,NIS,NISN,NIK,Tempat Lahir,Tanggal Lahir,Tingkat - Rombel,Rombel Absen,Jenis Kelamin,Status',
      '1,Aisdat Yusuf Pratama,260004,0118716055,7371100207110002,Makassar,2011-07-02,Kelas 10 - X SKS,X SKS,L,Aktif',
      '2,Siswa Lama,260099,0118716099,7371100207110099,Makassar,2011-07-02,Kelas 10 - X-A,X-A,P,Aktif',
    ].join('\n'),
    '2026-12-03T08:00:00.000Z'
  ).students;

  const incoming = parseMasterCsv(
    [
      'NO,Nama Lengkap,NIS,NISN,NIK,Tempat Lahir,Tanggal Lahir,Tingkat - Rombel,Rombel Absen,Jenis Kelamin,Status',
      '1,Aisdat Yusuf Pratama,260004,0118716055,7371100207110002,Makassar,2011-07-02,Kelas 10 - X-A,X-A,L,Aktif',
      '2,Siswa Baru,260500,0118716500,7371100207110500,Gowa,2011-01-01,Kelas 10 - X-B,X-B,L,Aktif',
    ].join('\n'),
    '2026-12-03T09:00:00.000Z'
  ).students;

  const { summary, mergedStudents } = computeSyncDiff(base, incoming, 'replace_archive', '2026-12-03T09:00:00.000Z');
  assert.equal(summary.addedCount, 1);
  assert.equal(summary.updatedCount, 1);
  assert.equal(summary.unchangedCount, 0);
  assert.equal(summary.archivedCount, 1);
  assert.equal(mergedStudents.length, 3);
  assert.equal(mergedStudents.find((s) => s.nis === '260099')?.status, 'Nonaktif');
  assert.equal(mergedStudents.find((s) => s.nis === '260004')?.rombelAbsen, 'X-A');
});

test('studentsToCsv round-trips parsed students cleanly', () => {
  const sample = parseMasterCsv(
    [
      'NO,Nama Lengkap,NIS,NISN,NIK,Tempat Lahir,Tanggal Lahir,Tingkat - Rombel,Rombel Absen,Jenis Kelamin,Status',
      '1,"Andi, S.Pd",260004,0118716055,7371100207110002,Makassar,2011-07-02,Kelas 10 - X SKS,X SKS,L,Aktif',
    ].join('\n')
  ).students;

  const csvOut = studentsToCsv(sample);
  const reparsed = parseMasterCsv(csvOut);
  assert.equal(reparsed.students.length, 1);
  assert.equal(reparsed.students[0].namaLengkap, 'Andi, S.Pd');
});

test('validateStudentInput enforces required fields and unique NIS', () => {
  const existing = parseMasterCsv(
    [
      'NO,Nama Lengkap,NIS,NISN,NIK,Tempat Lahir,Tanggal Lahir,Tingkat - Rombel,Rombel Absen,Jenis Kelamin,Status',
      '1,Aisdat Yusuf Pratama,260004,0118716055,7371100207110002,Makassar,2011-07-02,Kelas 10 - X SKS,X SKS,L,Aktif',
    ].join('\n')
  ).students;

  const emptyErrors = validateStudentInput({}, existing);
  assert.ok(emptyErrors.namaLengkap);
  assert.ok(emptyErrors.nis);
  assert.ok(emptyErrors.rombelAbsen);

  const dupErrors = validateStudentInput(
    { namaLengkap: 'Test', nis: '260004', rombelAbsen: 'X-A', jenisKelamin: 'L' },
    existing
  );
  assert.ok(dupErrors.nis);

  const editSelfErrors = validateStudentInput(
    { namaLengkap: 'Aisdat Updated', nis: '260004', rombelAbsen: 'X SKS', jenisKelamin: 'L' },
    existing,
    '260004'
  );
  assert.equal(Object.keys(editSelfErrors).length, 0);
});

test('QR payload encoding/decoding and dashboard stats work end-to-end', () => {
  const studentPayload = encodeStudentQrPayload({ nis: '260004', rombelAbsen: 'X SKS' });
  assert.equal(studentPayload, 'M2M|260004|X SKS');
  assert.deepEqual(parseQrPayload(studentPayload), {
    type: 'student',
    nis: '260004',
    rombelHint: 'X SKS',
  });

  const classPayload = encodeClassQrPayload('X SKS', '2026-12-03');
  assert.deepEqual(parseQrPayload(classPayload), {
    type: 'class',
    rombelAbsen: 'X SKS',
    date: '2026-12-03',
  });

  assert.deepEqual(parseQrPayload('260004'), { type: 'student', nis: '260004' });

  assert.ok(compareRombelNames('X SKS', 'X-A') < 0);
  assert.ok(compareRombelNames('X-L', 'XI-A') < 0);
  assert.ok(compareRombelNames('XI-L', 'XII SKS') < 0);

  const csvPath = path.resolve(process.cwd(), 'public/assets/aistudio/Data_Siswa_MAN_2_Mks_efa840b0');
  const students = parseMasterCsv(fs.readFileSync(csvPath, 'utf-8')).students;
  const stats = computeDashboardStats(students, [
    {
      id: '2026-12-03_260004',
      date: '2026-12-03',
      nis: '260004',
      namaLengkap: 'Aisdat Yusuf Pratama',
      rombelAbsen: 'X SKS',
      tingkat: '10',
      status: 'Hadir',
      scannedAt: '2026-12-03T07:15:00.000Z',
      method: 'QR_SCANNER',
    },
  ]);

  assert.equal(stats.totalActive, 1416);
  assert.equal(stats.attendanceToday.hadir, 1);
  const xSks = stats.rombels.find((r) => r.rombelAbsen === 'X SKS');
  assert.ok(xSks);
  assert.equal(xSks.totalActive, 21);
  assert.equal(xSks.hadirCount, 1);
});

test('computeMonthlyRecap aggregates multi-day attendance and exports monthly CSV accurately', () => {
  const students = parseMasterCsv(
    [
      'NO,Nama Lengkap,NIS,NISN,NIK,Tempat Lahir,Tanggal Lahir,Tingkat - Rombel,Rombel Absen,Jenis Kelamin,Status',
      '1,Aisdat Yusuf Pratama,260004,0118716055,7371100207110002,Makassar,2011-07-02,Kelas 10 - X SKS,X SKS,L,Aktif',
      '2,Andi Dzaky Ahnaf,260007,0107892651,7471093112100002,Makassar,2010-12-31,Kelas 10 - X SKS,X SKS,L,Aktif',
      '3,Adelia Maharani,260002,0116030398,7371125405110002,Makassar,2011-05-14,Kelas 10 - X-A,X-A,P,Aktif',
    ].join('\n')
  ).students;

  const attendance = [
    {
      id: '2026-12-03_260004',
      date: '2026-12-03',
      nis: '260004',
      namaLengkap: 'Aisdat Yusuf Pratama',
      rombelAbsen: 'X SKS',
      tingkat: '10' as const,
      status: 'Hadir' as const,
      scannedAt: '2026-12-03T07:15:00.000Z',
      method: 'QR_SCANNER' as const,
    },
    {
      id: '2026-12-04_260004',
      date: '2026-12-04',
      nis: '260004',
      namaLengkap: 'Aisdat Yusuf Pratama',
      rombelAbsen: 'X SKS',
      tingkat: '10' as const,
      status: 'Izin' as const,
      scannedAt: '2026-12-04T07:20:00.000Z',
      method: 'MANUAL' as const,
    },
    {
      id: '2026-12-04_260007',
      date: '2026-12-04',
      nis: '260007',
      namaLengkap: 'Andi Dzaky Ahnaf',
      rombelAbsen: 'X SKS',
      tingkat: '10' as const,
      status: 'Hadir' as const,
      scannedAt: '2026-12-04T07:21:00.000Z',
      method: 'QR_CAMERA' as const,
    },
    {
      id: '2026-11-30_260004',
      date: '2026-11-30',
      nis: '260004',
      namaLengkap: 'Aisdat Yusuf Pratama',
      rombelAbsen: 'X SKS',
      tingkat: '10' as const,
      status: 'Hadir' as const,
      scannedAt: '2026-11-30T07:00:00.000Z',
      method: 'QR_SCANNER' as const,
    },
  ];

  const decRecap = computeMonthlyRecap(students, attendance, '2026-12', {
    rombelAbsen: 'X SKS',
  });

  assert.equal(decRecap.daysInMonth, 31);
  assert.deepEqual(decRecap.activeDates, ['2026-12-03', '2026-12-04']);
  assert.equal(decRecap.totals.totalStudents, 2);
  assert.equal(decRecap.totals.hadir, 2);
  assert.equal(decRecap.totals.izin, 1);
  assert.equal(decRecap.totals.activeDays, 2);

  const aisdat = decRecap.students.find((s) => s.nis === '260004');
  assert.ok(aisdat);
  assert.equal(aisdat.hadir, 1);
  assert.equal(aisdat.izin, 1);
  assert.equal(aisdat.attendanceRate, 50);
  assert.equal(aisdat.dailyStatuses['03'], 'Hadir');
  assert.equal(aisdat.dailyStatuses['04'], 'Izin');

  const csv = monthlyRecapToCsv(decRecap);
  assert.ok(csv.includes('Aisdat Yusuf Pratama'));
  assert.ok(csv.includes('Tgl 03,Tgl 04'));
});

import {
  buildDefaultUsersForRombels,
  extractDistinctRombels,
  slugifyClassUsername,
  toPublicUser,
  validateClassAdminAttendanceAccess,
  validateUserFormInput,
} from './userDirectory';
import { hashPassword, issueSessionToken, verifyPassword, verifySessionToken } from '../server/auth';

test('buildDefaultUsersForRombels generates Super Admin and 38 Class Admin accounts from master CSV', () => {
  const csvPath = path.resolve(process.cwd(), 'public/assets/aistudio/Data_Siswa_MAN_2_Mks_efa840b0');
  const students = parseMasterCsv(fs.readFileSync(csvPath, 'utf-8')).students;
  const rombels = extractDistinctRombels(students);
  assert.equal(rombels.length, 38);

  const { users, addedCount } = buildDefaultUsersForRombels(rombels, [], '2026-12-04T00:00:00.000Z');
  assert.equal(addedCount, 39);
  assert.equal(users[0].role, 'SUPER_ADMIN');
  assert.equal(users[0].username, 'superadmin');

  const xSksAdmin = users.find((u) => u.assignedRombel === 'X SKS');
  assert.ok(xSksAdmin);
  assert.equal(xSksAdmin.role, 'CLASS_ADMIN');
  assert.equal(xSksAdmin.username, slugifyClassUsername('X SKS'));
  assert.equal(toPublicUser(xSksAdmin).hasPassword, false);
});

test('validateClassAdminAttendanceAccess restricts Class Admin strictly to today and assigned class', () => {
  const classAdmin = {
    role: 'CLASS_ADMIN' as const,
    assignedRombel: 'X SKS',
    status: 'Aktif' as const,
  };

  assert.deepEqual(
    validateClassAdminAttendanceAccess({
      user: classAdmin,
      requestedDate: '2026-12-04',
      todayWitaDate: '2026-12-04',
      targetRombel: 'X SKS',
    }),
    { ok: true, effectiveDate: '2026-12-04' }
  );

  const wrongDate = validateClassAdminAttendanceAccess({
    user: classAdmin,
    requestedDate: '2026-12-03',
    todayWitaDate: '2026-12-04',
    targetRombel: 'X SKS',
  });
  assert.equal(wrongDate.ok, false);

  const wrongClass = validateClassAdminAttendanceAccess({
    user: classAdmin,
    requestedDate: '2026-12-04',
    todayWitaDate: '2026-12-04',
    targetRombel: 'X-A',
  });
  assert.equal(wrongClass.ok, false);

  const superAdminPastDate = validateClassAdminAttendanceAccess({
    user: { role: 'SUPER_ADMIN', status: 'Aktif' },
    requestedDate: '2026-12-01',
    todayWitaDate: '2026-12-04',
    targetRombel: 'X-A',
  });
  assert.deepEqual(superAdminPastDate, { ok: true, effectiveDate: '2026-12-01' });

  const validationErrors = validateUserFormInput(
    { username: 'superadmin', namaLengkap: 'Duplicate', role: 'CLASS_ADMIN', assignedRombel: 'X SKS', status: 'Aktif' },
    buildDefaultUsersForRombels(['X SKS']).users,
    ['X SKS'],
    { requirePassword: true }
  );
  assert.ok(validationErrors.username);
  assert.ok(validationErrors.password);
});

test('scrypt password hashing and HMAC Bearer session tokens verify cleanly', () => {
  const hash = hashPassword('Makassar2026!');
  assert.equal(verifyPassword('Makassar2026!', hash), true);
  assert.equal(verifyPassword('WrongPass!', hash), false);

  const publicUser = toPublicUser({
    id: 'usr-test',
    username: 'admin.x-sks',
    namaLengkap: 'Admin Kelas X SKS',
    email: 'kelas-x-sks@man2kotamakassar.sch.id',
    role: 'CLASS_ADMIN',
    assignedRombel: 'X SKS',
    status: 'Aktif',
    passwordHash: hash,
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
  });

  const token = issueSessionToken(publicUser);
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.sub, 'usr-test');
  assert.equal(verified.role, 'CLASS_ADMIN');
  assert.equal(verified.assignedRombel, 'X SKS');
});

import {
  createDefaultCampusGeofence,
  haversineDistanceMeters,
  validateGeofenceConfigInput,
  verifyDeviceWithinCampusGeofence,
} from './geofence';

test('haversineDistanceMeters accurately measures distance inside and outside MAN 2 Kota Makassar', () => {
  const geofence = createDefaultCampusGeofence('2026-12-04T00:00:00.000Z');
  // Same spot -> 0m
  assert.equal(
    Math.round(
      haversineDistanceMeters(
        geofence.latitude,
        geofence.longitude,
        geofence.latitude,
        geofence.longitude
      )
    ),
    0
  );

  // ~100m north of school center -> inside 250m campus radius
  const insideDist = haversineDistanceMeters(
    geofence.latitude,
    geofence.longitude,
    geofence.latitude + 0.0009,
    geofence.longitude
  );
  assert.ok(insideDist > 85 && insideDist < 115);

  // Losari Beach (~5 km away) -> outside 250m campus radius
  const outsideDist = haversineDistanceMeters(
    geofence.latitude,
    geofence.longitude,
    -5.1438,
    119.4075
  );
  assert.ok(outsideDist > 4000);
});

test('verifyDeviceWithinCampusGeofence enforces campus GPS strictly for CLASS_ADMIN and bypasses for SUPER_ADMIN', () => {
  const geofence = createDefaultCampusGeofence('2026-12-04T00:00:00.000Z');

  // CLASS_ADMIN without GPS -> blocked
  const missing = verifyDeviceWithinCampusGeofence({
    role: 'CLASS_ADMIN',
    geofence,
    location: undefined,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'missing_gps');

  // CLASS_ADMIN with invalid coordinates (0, 0) -> blocked
  const invalid = verifyDeviceWithinCampusGeofence({
    role: 'CLASS_ADMIN',
    geofence,
    location: { latitude: 0, longitude: 0, accuracyMeters: 15 },
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid_coordinates');

  // CLASS_ADMIN with too low GPS accuracy -> blocked
  const lowAcc = verifyDeviceWithinCampusGeofence({
    role: 'CLASS_ADMIN',
    geofence,
    location: { latitude: geofence.latitude, longitude: geofence.longitude, accuracyMeters: 900 },
  });
  assert.equal(lowAcc.ok, false);
  assert.equal(lowAcc.reason, 'low_accuracy');

  // CLASS_ADMIN outside campus (~1.1 km north) -> blocked
  const outside = verifyDeviceWithinCampusGeofence({
    role: 'CLASS_ADMIN',
    geofence,
    location: {
      latitude: geofence.latitude + 0.01,
      longitude: geofence.longitude,
      accuracyMeters: 20,
    },
  });
  assert.equal(outside.ok, false);
  assert.equal(outside.reason, 'outside_campus');
  assert.ok((outside.distanceMeters ?? 0) > 1000);

  // CLASS_ADMIN inside MAN 2 Kota Makassar campus -> allowed
  const inside = verifyDeviceWithinCampusGeofence({
    role: 'CLASS_ADMIN',
    geofence,
    location: {
      latitude: geofence.latitude + 0.0005,
      longitude: geofence.longitude - 0.0004,
      accuracyMeters: 15,
    },
  });
  assert.equal(inside.ok, true);
  assert.ok((inside.distanceMeters ?? 999) < geofence.radiusMeters);

  // SUPER_ADMIN without GPS -> bypassed
  const superAdminRes = verifyDeviceWithinCampusGeofence({
    role: 'SUPER_ADMIN',
    geofence,
    location: undefined,
  });
  assert.equal(superAdminRes.ok, true);
  assert.equal(superAdminRes.bypassed, true);

  // Config validator rejects out-of-range radius
  const badConfig = validateGeofenceConfigInput({
    enabled: true,
    latitude: geofence.latitude,
    longitude: geofence.longitude,
    radiusMeters: 10,
    maxAccuracyMeters: 300,
  });
  assert.equal(badConfig.ok, false);
});

import {
  DEFAULT_DRIVE_BACKUP_FILENAME,
  createDriveBackupEnvelope,
  validateDriveBackupPayload,
} from './driveBackup';

test('createDriveBackupEnvelope and validateDriveBackupPayload round-trip school database cleanly', () => {
  const csvPath = path.resolve(process.cwd(), 'public/assets/aistudio/Data_Siswa_MAN_2_Mks_efa840b0');
  const students = parseMasterCsv(fs.readFileSync(csvPath, 'utf-8')).students;
  const users = buildDefaultUsersForRombels(extractDistinctRombels(students)).users;

  const snapshot = {
    students,
    attendance: [
      {
        id: '2026-12-04_260004',
        date: '2026-12-04',
        nis: '260004',
        namaLengkap: 'Aisdat Yusuf Pratama',
        rombelAbsen: 'X SKS',
        tingkat: '10' as const,
        status: 'Hadir' as const,
        scannedAt: '2026-12-04T07:15:00.000Z',
        method: 'QR_SCANNER' as const,
      },
    ],
    syncHistory: [],
    users,
    geofence: createDefaultCampusGeofence('2026-12-04T00:00:00.000Z'),
    lastMasterSyncAt: '2026-12-04T00:00:00.000Z',
    masterSourceName: 'Data_Siswa_MAN_2_Mks_efa840b0',
    version: 5,
  };

  assert.equal(DEFAULT_DRIVE_BACKUP_FILENAME, 'SIMAS_MAN2_Makassar_Database.json');

  const envelope = createDriveBackupEnvelope(
    snapshot,
    'hizbullah@man2kotamakassar.sch.id',
    '2026-12-04T08:30:00.000Z'
  );
  assert.equal(envelope.summary.totalStudents, 1416);
  assert.equal(envelope.summary.totalAttendance, 1);
  assert.equal(envelope.summary.totalUsers, 39);
  assert.equal(envelope.exportedBy, 'hizbullah@man2kotamakassar.sch.id');

  const parsedEnvelope = validateDriveBackupPayload(JSON.parse(JSON.stringify(envelope)));
  assert.equal(parsedEnvelope.ok, true);
  if (parsedEnvelope.ok) {
    assert.equal(parsedEnvelope.envelope.snapshot.students.length, 1416);
    assert.equal(parsedEnvelope.envelope.summary.totalAttendance, 1);
  }

  // Raw snapshot without envelope wrapper is also accepted
  const parsedRaw = validateDriveBackupPayload(snapshot);
  assert.equal(parsedRaw.ok, true);

  // Rejects empty students or snapshots with no active Super Admin
  assert.equal(validateDriveBackupPayload({ snapshot: { students: [] } }).ok, false);
  assert.equal(
    validateDriveBackupPayload({
      snapshot: {
        students: students.slice(0, 1),
        users: users.filter((u) => u.role !== 'SUPER_ADMIN'),
      },
    }).ok,
    false
  );
});



