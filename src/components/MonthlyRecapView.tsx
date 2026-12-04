import { useMemo, useState } from 'react';
import { CalendarDays, Download, QrCode, Search, Table2, Users } from 'lucide-react';
import { formatMonthLabelId } from '../shared/monthlyRecap';
import type { AttendanceStatus, MonthlyRecapResult, PublicUser, Tingkat } from '../shared/types';

interface MonthlyRecapViewProps {
  currentUser: PublicUser;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  gradeFilter: 'all' | Tingkat;
  onChangeGradeFilter: (grade: 'all' | Tingkat) => void;
  rombelFilter: string;
  onChangeRombelFilter: (rombel: string) => void;
  availableRombels: string[];
  recap: MonthlyRecapResult | null;
  loading: boolean;
  onOpenClassQr: (rombelAbsen: string) => void;
  onExportCsv: () => Promise<void>;
}

type RecapMode = 'students' | 'matrix' | 'classes';
const PAGE_SIZE = 25;
const numberFmt = new Intl.NumberFormat('id-ID');

function statusShortCode(status?: AttendanceStatus): string {
  if (!status) return '·';
  if (status === 'Hadir') return 'H';
  if (status === 'Izin') return 'I';
  if (status === 'Sakit') return 'S';
  return 'A';
}

function statusCellClass(status?: AttendanceStatus): string {
  if (!status) return 'text-slate-300';
  if (status === 'Hadir') return 'bg-emerald-50 font-semibold text-emerald-700';
  if (status === 'Izin') return 'bg-amber-50 font-semibold text-amber-700';
  if (status === 'Sakit') return 'bg-sky-50 font-semibold text-sky-700';
  return 'bg-red-50 font-semibold text-red-600';
}

export function MonthlyRecapView({
  currentUser,
  selectedMonth,
  onChangeMonth,
  gradeFilter,
  onChangeGradeFilter,
  rombelFilter,
  onChangeRombelFilter,
  availableRombels,
  recap,
  loading,
  onOpenClassQr,
  onExportCsv,
}: MonthlyRecapViewProps) {
  const isClassAdmin = currentUser.role === 'CLASS_ADMIN';
  const [viewMode, setViewMode] = useState<RecapMode>('students');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const monthLabel = formatMonthLabelId(selectedMonth);

  const filteredStudents = useMemo(() => {
    if (!recap) return [];
    const q = search.trim().toLowerCase();
    if (!q) return recap.students;
    return recap.students.filter(
      (s) =>
        s.namaLengkap.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.rombelAbsen.toLowerCase().includes(q)
    );
  }, [recap, search]);

  const filteredRombels = useMemo(() => {
    if (!recap) return [];
    const q = search.trim().toLowerCase();
    if (!q) return recap.rombels;
    return recap.rombels.filter((r) => r.rombelAbsen.toLowerCase().includes(q));
  }, [recap, search]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pagedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  const dayColumns = useMemo(() => {
    const days = recap?.daysInMonth ?? 31;
    return Array.from({ length: days }, (_, i) => String(i + 1).padStart(2, '0'));
  }, [recap?.daysInMonth]);

  const startIdx = filteredStudents.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(safePage * PAGE_SIZE, filteredStudents.length);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section aria-label="Ringkasan Rekap Bulanan" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Hadir ({monthLabel})</p>
          <p className="mt-2 font-display text-3xl font-bold text-emerald-700 tabular-nums">
            {numberFmt.format(recap?.totals.hadir ?? 0)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {numberFmt.format(recap?.totals.totalStudents ?? 0)} murid pada cakupan filter
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Izin & Sakit</p>
          <p className="mt-2 font-display text-3xl font-bold text-amber-700 tabular-nums">
            {numberFmt.format((recap?.totals.izin ?? 0) + (recap?.totals.sakit ?? 0))}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            <span>Izin: {numberFmt.format(recap?.totals.izin ?? 0)}</span>
            <span aria-hidden="true"> · </span>
            <span>Sakit: {numberFmt.format(recap?.totals.sakit ?? 0)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Alpa</p>
          <p className="mt-2 font-display text-3xl font-bold text-red-600 tabular-nums">
            {numberFmt.format(recap?.totals.alpa ?? 0)}
          </p>
          <p className="mt-2 text-xs text-slate-500">Tanpa keterangan pada bulan terpilih</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Hari Tercatat & Kehadiran</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-display text-3xl font-bold text-slate-900 tabular-nums">
              {recap?.totals.attendanceRate ?? 0}%
            </p>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              ({recap?.totals.activeDays ?? 0} hari aktif)
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Sinkron otomatis dengan scan QR & manual
          </p>
        </div>
      </section>

      {/* Filter & View Mode Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
            <div>
              <label htmlFor="monthly-month-input" className="mb-1 block text-xs font-semibold text-slate-600">
                Bulan Rekap
              </label>
              <input
                id="monthly-month-input"
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) {
                    onChangeMonth(e.target.value);
                    setPage(1);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none sm:w-40"
              />
            </div>

            <div>
              <label htmlFor="monthly-grade-select" className="mb-1 block text-xs font-semibold text-slate-600">
                Tingkat
              </label>
              <select
                id="monthly-grade-select"
                value={gradeFilter}
                disabled={isClassAdmin}
                onChange={(e) => {
                  onChangeGradeFilter(e.target.value as 'all' | Tingkat);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 sm:w-36"
              >
                <option value="all">Semua Tingkat</option>
                <option value="10">Kelas 10</option>
                <option value="11">Kelas 11</option>
                <option value="12">Kelas 12</option>
              </select>
            </div>

            <div>
              <label htmlFor="monthly-rombel-select" className="mb-1 block text-xs font-semibold text-slate-600">
                Rombel Absen
              </label>
              <select
                id="monthly-rombel-select"
                value={isClassAdmin && currentUser.assignedRombel ? currentUser.assignedRombel : rombelFilter}
                disabled={isClassAdmin}
                onChange={(e) => {
                  onChangeRombelFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 sm:w-36"
              >
                {!isClassAdmin && <option value="all">Semua Rombel</option>}
                {(isClassAdmin && currentUser.assignedRombel
                  ? [currentUser.assignedRombel]
                  : availableRombels
                ).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:w-64">
              <label htmlFor="monthly-search-input" className="mb-1 block text-xs font-semibold text-slate-600">
                Cari Murid / Kelas
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="monthly-search-input"
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari nama, NIS, atau kelas..."
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setViewMode('students')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'students'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Per Murid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'matrix'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Matriks Tanggal
              </button>
              <button
                type="button"
                onClick={() => setViewMode('classes')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'classes'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Per Kelas
              </button>
            </div>

            <button
              type="button"
              onClick={() => void onExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor CSV Bulanan
            </button>
          </div>
        </div>
      </section>

      {/* Main Content Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {viewMode === 'classes'
                ? `Rekap Kehadiran Per Kelas — ${monthLabel}`
                : viewMode === 'matrix'
                  ? `Matriks Kehadiran Harian — ${monthLabel}`
                  : `Rekap Kehadiran Murid — ${monthLabel}`}
            </h2>
            <p className="text-xs text-slate-500">
              Tersinkronisasi otomatis dengan semua proses pemindaian QR dan pencatatan absensi manual.
            </p>
          </div>
          {viewMode !== 'classes' && (
            <p className="text-xs text-slate-500 tabular-nums">
              Menampilkan <span className="font-semibold text-slate-900">{startIdx}–{endIdx}</span> dari{' '}
              <span className="font-semibold text-slate-900">{numberFmt.format(filteredStudents.length)}</span> murid
            </p>
          )}
        </div>

        {loading && !recap ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat rekap absen bulanan...</div>
        ) : viewMode === 'classes' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Rombel Absen</th>
                  <th className="px-3 py-3 text-right">Murid Aktif</th>
                  <th className="px-3 py-3 text-right">Hari Tercatat</th>
                  <th className="px-3 py-3 text-right">Hadir</th>
                  <th className="px-3 py-3 text-right">Izin</th>
                  <th className="px-3 py-3 text-right">Sakit</th>
                  <th className="px-3 py-3 text-right">Alpa</th>
                  <th className="px-4 py-3">Persentase</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRombels.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-10 text-center text-sm text-slate-500">
                      Tidak ada rombel kelas yang sesuai dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredRombels.map((row) => (
                    <tr key={row.rombelAbsen} className="hover:bg-slate-50/80">
                      <td className="px-5 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                        {row.rombelAbsen}
                        <span className="ml-2 text-xs font-normal text-slate-400">Kls {row.tingkat}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {row.totalActive}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {row.activeDays}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                        {row.hadir}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-amber-700 tabular-nums">
                        {row.izin}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-sky-700 tabular-nums">
                        {row.sakit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-red-600 tabular-nums">
                        {row.alpa}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full bg-emerald-600 transition-all"
                              style={{ width: `${row.attendanceRate}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs text-slate-700 tabular-nums">
                            {row.attendanceRate}%
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onChangeRombelFilter(row.rombelAbsen);
                              setPage(1);
                              setViewMode('matrix');
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Matriks
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenClassQr(row.rombelAbsen)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            QR
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : viewMode === 'matrix' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="sticky left-0 z-10 min-w-[200px] border-r border-slate-200 bg-slate-50 px-4 py-2.5">
                    Murid
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-2.5 whitespace-nowrap">Rombel</th>
                  {dayColumns.map((day) => (
                    <th key={day} className="min-w-[28px] px-1 py-2.5 text-center font-mono">
                      {Number(day)}
                    </th>
                  ))}
                  <th className="border-l border-slate-200 px-2.5 py-2.5 text-right text-emerald-700">H</th>
                  <th className="px-2 py-2.5 text-right text-amber-700">I</th>
                  <th className="px-2 py-2.5 text-right text-sky-700">S</th>
                  <th className="px-2.5 py-2.5 text-right text-red-600">A</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={dayColumns.length + 6} className="px-5 py-10 text-center text-sm text-slate-500">
                      Tidak ada data murid yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  pagedStudents.map((s) => (
                    <tr key={s.nis} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2">
                        <p className="truncate font-medium text-slate-900 max-w-[210px]">{s.namaLengkap}</p>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums">{s.nis}</p>
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-2 font-medium text-slate-700 whitespace-nowrap">
                        {s.rombelAbsen}
                      </td>
                      {dayColumns.map((day) => {
                        const st = s.dailyStatuses[day];
                        return (
                          <td
                            key={day}
                            title={st ? `${s.namaLengkap} (${day}): ${st}` : undefined}
                            className={`border-r border-slate-100 px-1 py-2 text-center font-mono ${statusCellClass(
                              st
                            )}`}
                          >
                            {statusShortCode(st)}
                          </td>
                        );
                      })}
                      <td className="border-l border-slate-200 px-2.5 py-2 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {s.hadir}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-amber-700 tabular-nums">{s.izin}</td>
                      <td className="px-2 py-2 text-right font-mono text-sky-700 tabular-nums">{s.sakit}</td>
                      <td className="px-2.5 py-2 text-right font-mono text-red-600 tabular-nums">{s.alpa}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3 text-right">No</th>
                  <th className="px-4 py-3">Nama Murid</th>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">Rombel</th>
                  <th className="px-3 py-3 text-right">Hadir</th>
                  <th className="px-3 py-3 text-right">Izin</th>
                  <th className="px-3 py-3 text-right">Sakit</th>
                  <th className="px-3 py-3 text-right">Alpa</th>
                  <th className="px-4 py-3">Kehadiran</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-5 py-10 text-center text-sm text-slate-500">
                      Tidak ada murid yang sesuai dengan kata kunci pencarian.
                    </td>
                  </tr>
                ) : (
                  pagedStudents.map((s, idx) => (
                    <tr key={s.nis} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {(safePage - 1) * PAGE_SIZE + idx + 1}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{s.namaLengkap}</p>
                        <p className="text-xs text-slate-400">{s.jenisKelamin === 'L' ? 'Putra' : 'Putri'}</p>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {s.nis}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                        {s.rombelAbsen}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                        {s.hadir}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-amber-700 tabular-nums">
                        {s.izin}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-sky-700 tabular-nums">
                        {s.sakit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-red-600 tabular-nums">
                        {s.alpa}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full bg-emerald-600 transition-all"
                              style={{ width: `${s.attendanceRate}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs text-slate-700 tabular-nums">
                            {s.attendanceRate}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenClassQr(s.rombelAbsen)}
                          aria-label={`Buka absensi QR untuk ${s.namaLengkap}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR Kelas
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {viewMode !== 'classes' && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
            <span className="text-xs text-slate-500 tabular-nums">
              Halaman {safePage} dari {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
