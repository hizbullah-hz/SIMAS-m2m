import type {
  Gender,
  Student,
  StudentFormInput,
  StudentStatus,
  SyncDiffSummary,
  SyncMode,
  Tingkat,
} from './types';

export interface CsvParseError {
  row: number;
  reason: string;
}

export interface CsvParseResult {
  students: Student[];
  errors: CsvParseError[];
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function extractTingkat(tingkatRombel: string, rombelAbsen: string): Tingkat {
  const combined = `${tingkatRombel} ${rombelAbsen}`.toUpperCase();
  if (combined.includes('KELAS 12') || /\bXII\b/.test(combined) || combined.includes('XII-')) {
    return '12';
  }
  if (combined.includes('KELAS 11') || /\bXI\b/.test(combined) || combined.includes('XI-')) {
    return '11';
  }
  return '10';
}

export function buildTingkatRombel(tingkat: Tingkat, rombelAbsen: string): string {
  const cleanRombel = rombelAbsen.trim();
  if (!cleanRombel) {
    return `Kelas ${tingkat}`;
  }
  if (tingkat === '12' && cleanRombel.toUpperCase() === 'XII SKS') {
    return 'Kelas 12 - XII-LP';
  }
  return `Kelas ${tingkat} - ${cleanRombel}`;
}

function normalizeGender(raw: string): Gender {
  const upper = raw.trim().toUpperCase();
  if (upper === 'P' || upper === 'PEREMPUAN' || upper === 'F') {
    return 'P';
  }
  return 'L';
}

function normalizeStatus(raw: string): StudentStatus {
  const clean = raw.trim().toLowerCase();
  if (clean === 'mutasi') return 'Mutasi';
  if (clean === 'lulus') return 'Lulus';
  if (clean === 'nonaktif' || clean === 'tidak aktif') return 'Nonaktif';
  return 'Aktif';
}

function normalizeHeader(header: string): string {
  return header.replace(/^\uFEFF/, '').trim().toLowerCase();
}

export function parseMasterCsv(
  csvText: string,
  timestamp: string = new Date().toISOString()
): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { students: [], errors: [{ row: 0, reason: 'File CSV kosong.' }] };
  }

  const headerCells = parseCsvLine(lines[0]).map(normalizeHeader);
  const colIndex = {
    no: headerCells.findIndex((h) => h === 'no'),
    nama: headerCells.findIndex((h) => h.includes('nama')),
    nis: headerCells.findIndex((h) => h === 'nis'),
    nisn: headerCells.findIndex((h) => h === 'nisn'),
    nik: headerCells.findIndex((h) => h === 'nik'),
    tempatLahir: headerCells.findIndex((h) => h.includes('tempat')),
    tanggalLahir: headerCells.findIndex((h) => h.includes('tanggal')),
    tingkatRombel: headerCells.findIndex((h) => h.includes('tingkat')),
    rombelAbsen: headerCells.findIndex((h) => h.includes('rombel absen') || h === 'rombel' || h === 'kelas'),
    jenisKelamin: headerCells.findIndex((h) => h.includes('kelamin') || h === 'jk'),
    status: headerCells.findIndex((h) => h === 'status'),
  };

  if (colIndex.nama === -1 || colIndex.nis === -1) {
    return {
      students: [],
      errors: [{ row: 1, reason: 'Header CSV wajib memiliki kolom "Nama Lengkap" dan "NIS".' }],
    };
  }

  const students: Student[] = [];
  const errors: CsvParseError[] = [];
  const seenNis = new Set<string>();

  for (let i = 1; i < lines.length; i += 1) {
    const rowNumber = i + 1;
    const cells = parseCsvLine(lines[i]);
    const namaLengkap = (cells[colIndex.nama] ?? '').trim();
    const nis = (cells[colIndex.nis] ?? '').trim();

    if (!namaLengkap || !nis) {
      errors.push({ row: rowNumber, reason: 'Nama Lengkap atau NIS kosong.' });
      continue;
    }

    if (seenNis.has(nis)) {
      errors.push({ row: rowNumber, reason: `NIS duplikat (${nis}) pada baris CSV.` });
      continue;
    }
    seenNis.add(nis);

    const noRaw = colIndex.no >= 0 ? Number.parseInt(cells[colIndex.no] ?? '', 10) : i;
    const nisn = colIndex.nisn >= 0 ? (cells[colIndex.nisn] ?? '').trim() : '';
    const nik = colIndex.nik >= 0 ? (cells[colIndex.nik] ?? '').trim() : '';
    const tempatLahir = colIndex.tempatLahir >= 0 ? (cells[colIndex.tempatLahir] ?? '').trim() : '';
    const tanggalLahir = colIndex.tanggalLahir >= 0 ? (cells[colIndex.tanggalLahir] ?? '').trim() : '';
    const tingkatRombelRaw =
      colIndex.tingkatRombel >= 0 ? (cells[colIndex.tingkatRombel] ?? '').trim() : '';
    const rombelAbsenRaw =
      colIndex.rombelAbsen >= 0 ? (cells[colIndex.rombelAbsen] ?? '').trim() : '';
    const rombelAbsen = rombelAbsenRaw || tingkatRombelRaw || 'Belum Ditentukan';
    const tingkat = extractTingkat(tingkatRombelRaw, rombelAbsen);
    const tingkatRombel = tingkatRombelRaw || buildTingkatRombel(tingkat, rombelAbsen);
    const jenisKelamin = normalizeGender(
      colIndex.jenisKelamin >= 0 ? (cells[colIndex.jenisKelamin] ?? 'L') : 'L'
    );
    const status = normalizeStatus(colIndex.status >= 0 ? (cells[colIndex.status] ?? 'Aktif') : 'Aktif');

    students.push({
      id: nis,
      no: Number.isFinite(noRaw) ? noRaw : i,
      namaLengkap,
      nis,
      nisn,
      nik,
      tempatLahir,
      tanggalLahir,
      tingkatRombel,
      rombelAbsen,
      tingkat,
      jenisKelamin,
      status,
      updatedAt: timestamp,
    });
  }

  return { students, errors };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function studentsToCsv(students: Student[]): string {
  const header = [
    'NO',
    'Nama Lengkap',
    'NIS',
    'NISN',
    'NIK',
    'Tempat Lahir',
    'Tanggal Lahir',
    'Tingkat - Rombel',
    'Rombel Absen',
    'Jenis Kelamin',
    'Status',
  ].join(',');

  const rows = students.map((student, idx) =>
    [
      idx + 1,
      student.namaLengkap,
      student.nis,
      student.nisn,
      student.nik,
      student.tempatLahir,
      student.tanggalLahir,
      student.tingkatRombel,
      student.rombelAbsen,
      student.jenisKelamin,
      student.status,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [header, ...rows].join('\n');
}

const SYNC_COMPARE_FIELDS: Array<{ key: keyof Student; label: string }> = [
  { key: 'namaLengkap', label: 'Nama Lengkap' },
  { key: 'nisn', label: 'NISN' },
  { key: 'nik', label: 'NIK' },
  { key: 'tempatLahir', label: 'Tempat Lahir' },
  { key: 'tanggalLahir', label: 'Tanggal Lahir' },
  { key: 'tingkatRombel', label: 'Tingkat - Rombel' },
  { key: 'rombelAbsen', label: 'Rombel Absen' },
  { key: 'jenisKelamin', label: 'Jenis Kelamin' },
  { key: 'status', label: 'Status' },
];

export function computeSyncDiff(
  currentStudents: Student[],
  incomingStudents: Student[],
  mode: SyncMode,
  timestamp: string = new Date().toISOString()
): { summary: SyncDiffSummary; mergedStudents: Student[] } {
  const currentByNis = new Map<string, Student>();
  for (const s of currentStudents) {
    currentByNis.set(s.nis, s);
  }

  const incomingByNis = new Map<string, Student>();
  for (const s of incomingStudents) {
    incomingByNis.set(s.nis, s);
  }

  const added: Student[] = [];
  const updated: Array<{ before: Student; after: Student; changedFields: string[] }> = [];
  const archived: Student[] = [];
  let unchangedCount = 0;

  const mergedMap = new Map<string, Student>();

  for (const incoming of incomingStudents) {
    const existing = currentByNis.get(incoming.nis);
    if (!existing) {
      const created: Student = { ...incoming, id: incoming.nis, updatedAt: timestamp };
      added.push(created);
      mergedMap.set(created.nis, created);
    } else {
      const changedFields: string[] = [];
      for (const field of SYNC_COMPARE_FIELDS) {
        if (String(existing[field.key] ?? '') !== String(incoming[field.key] ?? '')) {
          changedFields.push(field.label);
        }
      }
      if (changedFields.length > 0) {
        const merged: Student = {
          ...incoming,
          id: existing.id || incoming.nis,
          updatedAt: timestamp,
        };
        updated.push({ before: existing, after: merged, changedFields });
        mergedMap.set(merged.nis, merged);
      } else {
        unchangedCount += 1;
        mergedMap.set(existing.nis, existing);
      }
    }
  }

  for (const existing of currentStudents) {
    if (!incomingByNis.has(existing.nis)) {
      if (mode === 'replace_archive') {
        if (existing.status !== 'Nonaktif') {
          const archivedStudent: Student = {
            ...existing,
            status: 'Nonaktif',
            updatedAt: timestamp,
          };
          archived.push(archivedStudent);
          mergedMap.set(archivedStudent.nis, archivedStudent);
        } else {
          mergedMap.set(existing.nis, existing);
        }
      } else {
        mergedMap.set(existing.nis, existing);
      }
    }
  }

  const mergedStudents = Array.from(mergedMap.values()).map((student, idx) => ({
    ...student,
    no: idx + 1,
  }));

  return {
    summary: {
      totalIncoming: incomingStudents.length,
      addedCount: added.length,
      updatedCount: updated.length,
      unchangedCount,
      archivedCount: archived.length,
      added,
      updated,
      archived,
    },
    mergedStudents,
  };
}

export function validateStudentInput(
  input: Partial<StudentFormInput>,
  existingStudents: Student[],
  editingNis?: string
): Record<string, string> {
  const errors: Record<string, string> = {};
  const nama = (input.namaLengkap ?? '').trim();
  const nis = (input.nis ?? '').trim();
  const nisn = (input.nisn ?? '').trim();
  const nik = (input.nik ?? '').trim();
  const rombelAbsen = (input.rombelAbsen ?? '').trim();

  if (!nama || nama.length < 2) {
    errors.namaLengkap = 'Nama lengkap wajib diisi minimal 2 karakter.';
  }

  if (!nis) {
    errors.nis = 'NIS wajib diisi.';
  } else if (!/^[A-Za-z0-9-]+$/.test(nis)) {
    errors.nis = 'NIS hanya boleh berisi huruf, angka, atau tanda hubung.';
  } else {
    const duplicate = existingStudents.find((s) => s.nis === nis && s.nis !== editingNis);
    if (duplicate) {
      errors.nis = `NIS ${nis} sudah terdaftar atas nama ${duplicate.namaLengkap}.`;
    }
  }

  if (nisn && !/^\d{8,12}$/.test(nisn)) {
    errors.nisn = 'NISN harus berupa 8-12 digit angka.';
  }

  if (nik && !/^\d{6,16}$/.test(nik)) {
    errors.nik = 'NIK harus berupa digit angka yang valid.';
  }

  if (!rombelAbsen) {
    errors.rombelAbsen = 'Rombel absen wajib dipilih atau diisi.';
  }

  if (input.jenisKelamin !== 'L' && input.jenisKelamin !== 'P') {
    errors.jenisKelamin = 'Jenis kelamin wajib dipilih (L/P).';
  }

  return errors;
}
