import { compareRombelNames } from './qrAttendance';
import type {
  AttendanceRecord,
  AttendanceStatus,
  MonthlyRecapResult,
  MonthlyRombelRecap,
  MonthlyStudentRecap,
  Student,
  Tingkat,
} from './types';

export function getDaysInMonth(month: string): number {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match) return 31;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]);
  if (monthIdx < 1 || monthIdx > 12) return 31;
  return new Date(year, monthIdx, 0).getDate();
}

export function formatMonthLabelId(month: string): string {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match) return month;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const date = new Date(Date.UTC(year, monthIdx, 1));
  return date.toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function computeMonthlyRecap(
  students: Student[],
  allAttendance: AttendanceRecord[],
  month: string,
  filters?: {
    tingkat?: 'all' | Tingkat;
    rombelAbsen?: string;
  }
): MonthlyRecapResult {
  const cleanMonth = /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7);
  const daysInMonth = getDaysInMonth(cleanMonth);
  const gradeFilter = filters?.tingkat ?? 'all';
  const rombelFilter = filters?.rombelAbsen ?? 'all';

  // Filter active students matching scope
  const scopedStudents = students
    .filter((s) => s.status === 'Aktif')
    .filter((s) => (gradeFilter === 'all' ? true : s.tingkat === gradeFilter))
    .filter((s) => (rombelFilter === 'all' ? true : s.rombelAbsen === rombelFilter))
    .sort((a, b) => {
      const rombelCmp = compareRombelNames(a.rombelAbsen, b.rombelAbsen);
      if (rombelCmp !== 0) return rombelCmp;
      return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
    });

  const scopedNisSet = new Set(scopedStudents.map((s) => s.nis));

  // Filter attendance records belonging to the selected month and scoped students
  const monthAttendance = allAttendance.filter(
    (rec) => rec.date.startsWith(`${cleanMonth}-`) && scopedNisSet.has(rec.nis)
  );

  // Track distinct active dates globally (within scope) and per rombel
  const activeDatesSet = new Set<string>();
  const rombelActiveDates = new Map<string, Set<string>>();
  const studentDailyMap = new Map<string, Record<string, AttendanceStatus>>();

  const studentCurrentRombel = new Map<string, string>();
  for (const s of scopedStudents) {
    studentCurrentRombel.set(s.nis, s.rombelAbsen);
  }

  for (const rec of monthAttendance) {
    const dayKey = rec.date.slice(8, 10);
    activeDatesSet.add(rec.date);

    const currentRombel = studentCurrentRombel.get(rec.nis) || rec.rombelAbsen;
    let rDates = rombelActiveDates.get(currentRombel);
    if (!rDates) {
      rDates = new Set<string>();
      rombelActiveDates.set(currentRombel, rDates);
    }
    rDates.add(rec.date);

    let daily = studentDailyMap.get(rec.nis);
    if (!daily) {
      daily = {};
      studentDailyMap.set(rec.nis, daily);
    }
    daily[dayKey] = rec.status;
  }

  const activeDates = Array.from(activeDatesSet).sort();

  const rombelStatsMap = new Map<
    string,
    {
      tingkat: Tingkat;
      totalActive: number;
      hadir: number;
      izin: number;
      sakit: number;
      alpa: number;
    }
  >();

  let totalHadir = 0;
  let totalIzin = 0;
  let totalSakit = 0;
  let totalAlpa = 0;

  const studentRecaps: MonthlyStudentRecap[] = scopedStudents.map((student) => {
    const dailyStatuses = studentDailyMap.get(student.nis) ?? {};
    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alpa = 0;

    for (const status of Object.values(dailyStatuses)) {
      if (status === 'Hadir') hadir += 1;
      else if (status === 'Izin') izin += 1;
      else if (status === 'Sakit') sakit += 1;
      else if (status === 'Alpa') alpa += 1;
    }

    const totalRecorded = hadir + izin + sakit + alpa;
    const activeDaysInRombel = rombelActiveDates.get(student.rombelAbsen)?.size ?? 0;
    const denominator = Math.max(activeDaysInRombel, totalRecorded);
    const attendanceRate =
      denominator > 0 ? Math.round((hadir / denominator) * 1000) / 10 : 0;

    totalHadir += hadir;
    totalIzin += izin;
    totalSakit += sakit;
    totalAlpa += alpa;

    let rStat = rombelStatsMap.get(student.rombelAbsen);
    if (!rStat) {
      rStat = {
        tingkat: student.tingkat,
        totalActive: 0,
        hadir: 0,
        izin: 0,
        sakit: 0,
        alpa: 0,
      };
      rombelStatsMap.set(student.rombelAbsen, rStat);
    }
    rStat.totalActive += 1;
    rStat.hadir += hadir;
    rStat.izin += izin;
    rStat.sakit += sakit;
    rStat.alpa += alpa;

    return {
      nis: student.nis,
      namaLengkap: student.namaLengkap,
      rombelAbsen: student.rombelAbsen,
      tingkat: student.tingkat,
      jenisKelamin: student.jenisKelamin,
      hadir,
      izin,
      sakit,
      alpa,
      totalRecorded,
      activeDaysInRombel,
      attendanceRate,
      dailyStatuses,
    };
  });

  const rombels: MonthlyRombelRecap[] = Array.from(rombelStatsMap.entries())
    .sort(([a], [b]) => compareRombelNames(a, b))
    .map(([rombelAbsen, stat]) => {
      const activeDays = rombelActiveDates.get(rombelAbsen)?.size ?? 0;
      const expectedTotal = stat.totalActive * activeDays;
      const attendanceRate =
        expectedTotal > 0 ? Math.round((stat.hadir / expectedTotal) * 1000) / 10 : 0;
      return {
        rombelAbsen,
        tingkat: stat.tingkat,
        totalActive: stat.totalActive,
        activeDays,
        hadir: stat.hadir,
        izin: stat.izin,
        sakit: stat.sakit,
        alpa: stat.alpa,
        attendanceRate,
      };
    });

  const totalExpected = rombels.reduce((acc, r) => acc + r.totalActive * r.activeDays, 0);
  const overallRate =
    totalExpected > 0 ? Math.round((totalHadir / totalExpected) * 1000) / 10 : 0;

  return {
    month: cleanMonth,
    daysInMonth,
    activeDates,
    totals: {
      totalStudents: scopedStudents.length,
      hadir: totalHadir,
      izin: totalIzin,
      sakit: totalSakit,
      alpa: totalAlpa,
      activeDays: activeDates.length,
      attendanceRate: overallRate,
    },
    students: studentRecaps,
    rombels,
  };
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function monthlyRecapToCsv(recap: MonthlyRecapResult): string {
  const dayCols = Array.from({ length: recap.daysInMonth }, (_, i) =>
    String(i + 1).padStart(2, '0')
  );
  const headers = [
    'No',
    'NIS',
    'Nama Lengkap',
    'Rombel Absen',
    'L/P',
    'Hadir',
    'Izin',
    'Sakit',
    'Alpa',
    'Persentase Hadir (%)',
    ...dayCols.map((d) => `Tgl ${d}`),
  ];

  const rows = recap.students.map((s, idx) => {
    const dailyCells = dayCols.map((d) => {
      const st = s.dailyStatuses[d];
      if (!st) return '-';
      return st[0]; // H, I, S, A
    });

    return [
      idx + 1,
      s.nis,
      s.namaLengkap,
      s.rombelAbsen,
      s.jenisKelamin,
      s.hadir,
      s.izin,
      s.sakit,
      s.alpa,
      `${s.attendanceRate}%`,
      ...dailyCells,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
