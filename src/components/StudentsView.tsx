import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Gender, Student, StudentStatus, Tingkat } from '../shared/types';

interface StudentsViewProps {
  students: Student[];
  availableRombels: string[];
  initialRombelFilter?: string;
  canManageStudents: boolean;
  onEditStudent: (student: Student) => void;
  onViewQr: (student: Student) => void;
  onDeleteStudent: (nis: string) => Promise<boolean>;
  onExportCsv: () => Promise<void>;
}

const PAGE_SIZE = 25;
const numberFmt = new Intl.NumberFormat('id-ID');

export function StudentsView({
  students,
  availableRombels,
  initialRombelFilter = 'all',
  canManageStudents,
  onEditStudent,
  onViewQr,
  onDeleteStudent,
  onExportCsv,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'all' | Tingkat>('all');
  const [rombelFilter, setRombelFilter] = useState<string>(initialRombelFilter);
  const [genderFilter, setGenderFilter] = useState<'all' | Gender>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StudentStatus>('all');
  const [page, setPage] = useState(1);
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialRombelFilter && initialRombelFilter !== 'all') {
      setRombelFilter(initialRombelFilter);
      setGradeFilter('all');
      setPage(1);
    }
  }, [initialRombelFilter]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (gradeFilter !== 'all' && s.tingkat !== gradeFilter) return false;
      if (rombelFilter !== 'all' && s.rombelAbsen !== rombelFilter) return false;
      if (genderFilter !== 'all' && s.jenisKelamin !== genderFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.namaLengkap} ${s.nis} ${s.nisn} ${s.nik} ${s.rombelAbsen} ${s.tempatLahir}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, search, gradeFilter, rombelFilter, genderFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pagedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  const hasActiveFilters =
    search.trim() !== '' ||
    gradeFilter !== 'all' ||
    rombelFilter !== 'all' ||
    genderFilter !== 'all' ||
    statusFilter !== 'all';

  const handleResetFilters = () => {
    setSearch('');
    setGradeFilter('all');
    setRombelFilter('all');
    setGenderFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteStudent) return;
    setDeleting(true);
    await onDeleteStudent(confirmDeleteStudent.nis);
    setDeleting(false);
    setConfirmDeleteStudent(null);
  };

  const startIdx = filteredStudents.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(safePage * PAGE_SIZE, filteredStudents.length);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative flex-1 xl:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama, NIS, NISN, atau kelas..."
              aria-label="Cari data siswa"
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Tingkat"
              value={gradeFilter}
              onChange={(e) => {
                setGradeFilter(e.target.value as 'all' | Tingkat);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">Semua Tingkat</option>
              <option value="10">Kelas 10</option>
              <option value="11">Kelas 11</option>
              <option value="12">Kelas 12</option>
            </select>

            <select
              aria-label="Filter Rombel Absen"
              value={rombelFilter}
              onChange={(e) => {
                setRombelFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">Semua Rombel</option>
              {availableRombels.map((rombel) => (
                <option key={rombel} value={rombel}>
                  {rombel}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Jenis Kelamin"
              value={genderFilter}
              onChange={(e) => {
                setGenderFilter(e.target.value as 'all' | Gender);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">L & P</option>
              <option value="L">Laki-laki (L)</option>
              <option value="P">Perempuan (P)</option>
            </select>

            <select
              aria-label="Filter Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | StudentStatus);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Mutasi">Mutasi</option>
              <option value="Lulus">Lulus</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}

            {canManageStudents && (
              <button
                type="button"
                onClick={() => void onExportCsv()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Ekspor CSV
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Data Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <p className="text-xs text-slate-600 tabular-nums">
            Menampilkan <span className="font-semibold text-slate-900">{startIdx}–{endIdx}</span> dari{' '}
            <span className="font-semibold text-slate-900">
              {numberFmt.format(filteredStudents.length)}
            </span>{' '}
            siswa
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            Total master: {numberFmt.format(students.length)} data
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3 text-right">No</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">NIS</th>
                <th className="px-4 py-3">NISN</th>
                <th className="px-4 py-3">Rombel Absen</th>
                <th className="px-4 py-3">L/P</th>
                <th className="px-4 py-3">Tempat, Tgl Lahir</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedStudents.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      Data siswa tidak ditemukan.
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Ubah kata kunci pencarian atau tambah siswa baru secara langsung.
                    </p>
                  </td>
                </tr>
              ) : (
                pagedStudents.map((student, idx) => (
                  <tr key={student.nis} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {(safePage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{student.namaLengkap}</p>
                      <p className="font-mono text-xs text-slate-400 tabular-nums">
                        NIK {student.nik || '-'}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                      {student.nis}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {student.nisn || '-'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{student.rombelAbsen}</span>
                      <span className="block text-xs text-slate-400">{student.tingkatRombel}</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                      {student.jenisKelamin}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      <span>{student.tempatLahir || '-'}</span>
                      {student.tanggalLahir && (
                        <span className="block font-mono text-slate-400 tabular-nums">
                          {student.tanggalLahir}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          student.status === 'Aktif'
                            ? 'text-emerald-700'
                            : student.status === 'Mutasi'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }
                      >
                        {student.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onViewQr(student)}
                          aria-label={`Lihat QR ${student.namaLengkap}`}
                          title="Kartu QR"
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-emerald-700"
                        >
                          <QrCode className="h-4 w-4" />
                        </button>
                        {canManageStudents && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditStudent(student)}
                              aria-label={`Edit ${student.namaLengkap}`}
                              title="Edit Data"
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStudent(student)}
                              aria-label={`Hapus ${student.namaLengkap}`}
                              title="Hapus Data"
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
          <span className="text-xs text-slate-500 tabular-nums">
            Halaman {safePage} dari {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Halaman sebelumnya"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="h-4 w-4" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Halaman berikutnya"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              Berikutnya
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Delete Confirmation Modal */}
      {confirmDeleteStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-student-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 id="delete-student-title" className="text-base font-bold text-slate-900">
              Hapus Data Siswa?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Anda akan menghapus data <span className="font-semibold text-slate-900">{confirmDeleteStudent.namaLengkap}</span>{' '}
              (NIS <span className="font-mono">{confirmDeleteStudent.nis}</span>, kelas {confirmDeleteStudent.rombelAbsen}).
              Tindakan ini dapat dipulihkan jika melakukan sinkronisasi ulang dari file master CSV.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteStudent(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Siswa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
