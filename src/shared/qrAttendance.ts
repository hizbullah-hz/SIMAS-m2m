import type {
  AttendanceRecord,
  DashboardStats,
  RombelStat,
  Student,
  Tingkat,
} from './types';

export type ParsedQrPayload =
  | { type: 'student'; nis: string; rombelHint?: string }
  | { type: 'class'; rombelAbsen: string; date?: string }
  | { type: 'unknown'; raw: string };

export function encodeStudentQrPayload(student: Pick<Student, 'nis' | 'rombelAbsen'>): string {
  return `M2M|${student.nis.trim()}|${student.rombelAbsen.trim()}`;
}

export function encodeClassQrPayload(rombelAbsen: string, date: string): string {
  return `M2M-KELAS|${rombelAbsen.trim()}|${date.trim()}`;
}

export function parseQrPayload(rawText: string): ParsedQrPayload {
  const raw = rawText.trim();
  if (!raw) {
    return { type: 'unknown', raw };
  }

  if (raw.startsWith('M2M-KELAS|')) {
    const parts = raw.split('|');
    if (parts[1]) {
      return {
        type: 'class',
        rombelAbsen: parts[1].trim(),
        date: parts[2]?.trim(),
      };
    }
  }

  if (raw.startsWith('M2M|')) {
    const parts = raw.split('|');
    if (parts[1]) {
      return {
        type: 'student',
        nis: parts[1].trim(),
        rombelHint: parts[2]?.trim(),
      };
    }
  }

  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { nis?: string; rombelAbsen?: string };
      if (parsed.nis) {
        return {
          type: 'student',
          nis: String(parsed.nis).trim(),
          rombelHint: parsed.rombelAbsen?.trim(),
        };
      }
    } catch {
      // fall through to plain text matching
    }
  }

  if (/^\d{5,12}$/.test(raw)) {
    return { type: 'student', nis: raw };
  }

  return { type: 'unknown', raw };
}

export function getTodayWitaDate(): string {
  // Makassar uses WITA (UTC+8)
  const now = new Date();
  const witaMs = now.getTime() + 8 * 60 * 60 * 1000;
  return new Date(witaMs).toISOString().slice(0, 10);
}

const ROMAN_ORDER: Record<string, number> = {
  X: 10,
  XI: 11,
  XII: 12,
};

export function compareRombelNames(a: string, b: string): number {
  const parseParts = (name: string) => {
    const upper = name.toUpperCase().trim();
    const match = upper.match(/^(XII|XI|X)[\s-]*(.+)$/);
    if (!match) {
      return { grade: 99, suffix: upper };
    }
    return { grade: ROMAN_ORDER[match[1]] ?? 99, suffix: match[2].trim() };
  };

  const pa = parseParts(a);
  const pb = parseParts(b);
  if (pa.grade !== pb.grade) return pa.grade - pb.grade;
  if (pa.suffix === 'SKS' && pb.suffix !== 'SKS') return -1;
  if (pb.suffix === 'SKS' && pa.suffix !== 'SKS') return 1;
  return pa.suffix.localeCompare(pb.suffix, 'id');
}

export function computeDashboardStats(
  students: Student[],
  attendanceForDate: AttendanceRecord[]
): DashboardStats {
  const attendanceByNis = new Map<string, AttendanceRecord>();
  for (const record of attendanceForDate) {
    attendanceByNis.set(record.nis, record);
  }

  const byGrade: Record<Tingkat, { total: number; male: number; female: number; hadir: number }> = {
    '10': { total: 0, male: 0, female: 0, hadir: 0 },
    '11': { total: 0, male: 0, female: 0, hadir: 0 },
    '12': { total: 0, male: 0, female: 0, hadir: 0 },
  };

  const rombelMap = new Map<
    string,
    {
      tingkat: Tingkat;
      totalActive: number;
      maleCount: number;
      femaleCount: number;
      hadirCount: number;
      izinCount: number;
      sakitCount: number;
      alpaCount: number;
    }
  >();

  let totalActive = 0;
  let totalInactive = 0;
  let maleActive = 0;
  let femaleActive = 0;
  let hadirTotal = 0;
  let izinTotal = 0;
  let sakitTotal = 0;
  let alpaTotal = 0;

  for (const student of students) {
    if (student.status !== 'Aktif') {
      totalInactive += 1;
      continue;
    }

    totalActive += 1;
    if (student.jenisKelamin === 'L') {
      maleActive += 1;
      byGrade[student.tingkat].male += 1;
    } else {
      femaleActive += 1;
      byGrade[student.tingkat].female += 1;
    }
    byGrade[student.tingkat].total += 1;

    const rombelKey = student.rombelAbsen;
    let rombelEntry = rombelMap.get(rombelKey);
    if (!rombelEntry) {
      rombelEntry = {
        tingkat: student.tingkat,
        totalActive: 0,
        maleCount: 0,
        femaleCount: 0,
        hadirCount: 0,
        izinCount: 0,
        sakitCount: 0,
        alpaCount: 0,
      };
      rombelMap.set(rombelKey, rombelEntry);
    }

    rombelEntry.totalActive += 1;
    if (student.jenisKelamin === 'L') {
      rombelEntry.maleCount += 1;
    } else {
      rombelEntry.femaleCount += 1;
    }

    const att = attendanceByNis.get(student.nis);
    if (att) {
      if (att.status === 'Hadir') {
        hadirTotal += 1;
        rombelEntry.hadirCount += 1;
        byGrade[student.tingkat].hadir += 1;
      } else if (att.status === 'Izin') {
        izinTotal += 1;
        rombelEntry.izinCount += 1;
      } else if (att.status === 'Sakit') {
        sakitTotal += 1;
        rombelEntry.sakitCount += 1;
      } else if (att.status === 'Alpa') {
        alpaTotal += 1;
        rombelEntry.alpaCount += 1;
      }
    }
  }

  const rombels: RombelStat[] = Array.from(rombelMap.entries())
    .sort(([a], [b]) => compareRombelNames(a, b))
    .map(([rombelAbsen, entry]) => {
      const recorded = entry.hadirCount + entry.izinCount + entry.sakitCount + entry.alpaCount;
      const belumAbsenCount = Math.max(0, entry.totalActive - recorded);
      const attendanceRate =
        entry.totalActive > 0 ? Math.round((entry.hadirCount / entry.totalActive) * 1000) / 10 : 0;
      return {
        rombelAbsen,
        tingkat: entry.tingkat,
        totalActive: entry.totalActive,
        maleCount: entry.maleCount,
        femaleCount: entry.femaleCount,
        hadirCount: entry.hadirCount,
        izinCount: entry.izinCount,
        sakitCount: entry.sakitCount,
        alpaCount: entry.alpaCount,
        belumAbsenCount,
        attendanceRate,
      };
    });

  const recordedTotal = hadirTotal + izinTotal + sakitTotal + alpaTotal;
  const belumAbsenTotal = Math.max(0, totalActive - recordedTotal);
  const overallRate = totalActive > 0 ? Math.round((hadirTotal / totalActive) * 1000) / 10 : 0;

  return {
    totalStudents: students.length,
    totalActive,
    totalInactive,
    maleActive,
    femaleActive,
    byGrade,
    attendanceToday: {
      hadir: hadirTotal,
      izin: izinTotal,
      sakit: sakitTotal,
      alpa: alpaTotal,
      belumAbsen: belumAbsenTotal,
      rate: overallRate,
    },
    rombels,
  };
}
