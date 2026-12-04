import { compareRombelNames } from './qrAttendance';
import type { PublicUser, SchoolUserRecord, Student, UserFormInput } from './types';

export function slugifyClassUsername(rombelAbsen: string): string {
  const normalized = rombelAbsen
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `admin.${normalized || 'kelas'}`;
}

export function extractDistinctRombels(students: Student[]): string[] {
  const rombelSet = new Set<string>();
  for (const s of students) {
    if (s.rombelAbsen && s.rombelAbsen.trim()) {
      rombelSet.add(s.rombelAbsen.trim());
    }
  }
  return Array.from(rombelSet).sort(compareRombelNames);
}

export function toPublicUser(user: SchoolUserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    namaLengkap: user.namaLengkap,
    email: user.email,
    role: user.role,
    assignedRombel: user.assignedRombel,
    status: user.status,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function buildDefaultUsersForRombels(
  rombels: string[],
  existingUsers: SchoolUserRecord[] = [],
  nowIso: string = new Date().toISOString()
): { users: SchoolUserRecord[]; addedCount: number } {
  const result = existingUsers.map((u) => ({ ...u }));
  let addedCount = 0;

  const hasSuperAdmin = result.some((u) => u.role === 'SUPER_ADMIN');
  if (!hasSuperAdmin) {
    result.unshift({
      id: 'usr-superadmin',
      username: 'superadmin',
      namaLengkap: 'Super Admin MAN 2 Kota Makassar',
      email: 'hizbullah@man2kotamakassar.sch.id',
      role: 'SUPER_ADMIN',
      status: 'Aktif',
      passwordHash: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    addedCount += 1;
  }

  const existingClassRombels = new Set(
    result
      .filter((u) => u.role === 'CLASS_ADMIN' && u.assignedRombel)
      .map((u) => u.assignedRombel!.trim().toLowerCase())
  );

  const usedUsernames = new Set(result.map((u) => u.username.toLowerCase()));

  const sortedRombels = [...rombels].sort(compareRombelNames);
  for (const rombel of sortedRombels) {
    const cleanRombel = rombel.trim();
    if (!cleanRombel || existingClassRombels.has(cleanRombel.toLowerCase())) {
      continue;
    }

    const baseUsername = slugifyClassUsername(cleanRombel);
    let candidate = baseUsername;
    let suffix = 2;
    while (usedUsernames.has(candidate.toLowerCase())) {
      candidate = `${baseUsername}-${suffix}`;
      suffix += 1;
    }
    usedUsernames.add(candidate.toLowerCase());
    existingClassRombels.add(cleanRombel.toLowerCase());

    const emailSlug = candidate.replace(/^admin\./, 'kelas-');
    result.push({
      id: `usr-${candidate.replace(/[^a-z0-9_-]/gi, '-')}`,
      username: candidate,
      namaLengkap: `Admin Kelas ${cleanRombel}`,
      email: `${emailSlug}@man2kotamakassar.sch.id`,
      role: 'CLASS_ADMIN',
      assignedRombel: cleanRombel,
      status: 'Aktif',
      passwordHash: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    addedCount += 1;
  }

  // Keep Super Admin first, then Class Admins sorted by rombel order, then any extra users
  result.sort((a, b) => {
    if (a.role !== b.role) {
      return a.role === 'SUPER_ADMIN' ? -1 : 1;
    }
    if (a.role === 'CLASS_ADMIN' && b.role === 'CLASS_ADMIN') {
      return compareRombelNames(a.assignedRombel || a.username, b.assignedRombel || b.username);
    }
    return a.username.localeCompare(b.username, 'id');
  });

  return { users: result, addedCount };
}

export function validateUserFormInput(
  input: Partial<UserFormInput>,
  existingUsers: SchoolUserRecord[],
  availableRombels: string[],
  options: { editingUserId?: string; requirePassword?: boolean } = {}
): Record<string, string> {
  const errors: Record<string, string> = {};

  const username = (input.username ?? '').trim().toLowerCase();
  const namaLengkap = (input.namaLengkap ?? '').trim();
  const email = (input.email ?? '').trim();
  const role = input.role;
  const assignedRombel = (input.assignedRombel ?? '').trim();
  const password = input.password ?? '';

  if (!username) {
    errors.username = 'Username wajib diisi.';
  } else if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    errors.username = 'Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung (3–40 karakter).';
  } else {
    const duplicate = existingUsers.find(
      (u) => u.username.toLowerCase() === username && u.id !== options.editingUserId
    );
    if (duplicate) {
      errors.username = `Username "${username}" sudah digunakan.`;
    }
  }

  if (!namaLengkap || namaLengkap.length < 2) {
    errors.namaLengkap = 'Nama lengkap wajib diisi (minimal 2 karakter).';
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Format email tidak valid.';
  }

  if (role !== 'SUPER_ADMIN' && role !== 'CLASS_ADMIN') {
    errors.role = 'Role pengguna tidak valid.';
  }

  if (role === 'CLASS_ADMIN') {
    if (!assignedRombel) {
      errors.assignedRombel = 'Kelas tugas wajib dipilih untuk akun Admin Kelas.';
    } else if (
      availableRombels.length > 0 &&
      !availableRombels.some((r) => r.toLowerCase() === assignedRombel.toLowerCase())
    ) {
      errors.assignedRombel = `Kelas "${assignedRombel}" tidak terdaftar pada daftar rombel sekolah.`;
    }
  }

  if (options.requirePassword && !password) {
    errors.password = 'Password awal wajib diisi (minimal 6 karakter).';
  } else if (password && password.length < 6) {
    errors.password = 'Password minimal 6 karakter.';
  }

  return errors;
}

export function validateClassAdminAttendanceAccess(params: {
  user: Pick<PublicUser, 'role' | 'assignedRombel' | 'status'>;
  requestedDate?: string;
  todayWitaDate: string;
  targetRombel?: string;
}): { ok: true; effectiveDate: string } | { ok: false; message: string } {
  const { user, requestedDate, todayWitaDate, targetRombel } = params;

  if (user.status !== 'Aktif') {
    return {
      ok: false,
      message: 'Akun Anda berstatus Nonaktif dan tidak dapat mencatat absensi.',
    };
  }

  if (user.role === 'SUPER_ADMIN') {
    const effectiveDate =
      requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate.trim())
        ? requestedDate.trim()
        : todayWitaDate;
    return { ok: true, effectiveDate };
  }

  // CLASS_ADMIN enforcement:
  if (!user.assignedRombel) {
    return {
      ok: false,
      message: 'Akun Admin Kelas belum memiliki kelas tugas yang valid.',
    };
  }

  const trimmedDate = requestedDate?.trim();
  if (trimmedDate && trimmedDate !== todayWitaDate) {
    return {
      ok: false,
      message: `Akun Admin Kelas ${user.assignedRombel} hanya dapat melakukan absensi pada tanggal hari ini (${todayWitaDate}), bukan tanggal ${trimmedDate}.`,
    };
  }

  if (
    targetRombel &&
    targetRombel.trim().toLowerCase() !== user.assignedRombel.trim().toLowerCase()
  ) {
    return {
      ok: false,
      message: `Akun Admin Kelas ${user.assignedRombel} tidak memiliki akses absensi untuk kelas ${targetRombel}.`,
    };
  }

  return { ok: true, effectiveDate: todayWitaDate };
}
