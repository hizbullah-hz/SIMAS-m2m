import { useMemo, useState } from 'react';
import { ArrowRight, QrCode, RefreshCw, Search, Users } from 'lucide-react';
import type { AttendanceRecord, DashboardStats, PublicUser, Tingkat } from '../shared/types';

interface DashboardViewProps {
  currentUser: PublicUser;
  stats: DashboardStats;
  attendance: AttendanceRecord[];
  lastMasterSyncAt: string;
  masterSourceName: string;
  selectedDate: string;
  onNavigateToClassQr: (rombelAbsen: string) => void;
  onNavigateToClassStudents: (rombelAbsen: string) => void;
  onNavigateToSync: () => void;
}

const numberFmt = new Intl.NumberFormat('id-ID');

function formatWitaTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: 'Asia/Makassar',
    });
  } catch {
    return iso;
  }
}

function formatWitaDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Makassar',
    });
  } catch {
    return iso;
  }
}

export function DashboardView({
  currentUser,
  stats,
  attendance,
  lastMasterSyncAt,
  masterSourceName,
  selectedDate,
  onNavigateToClassQr,
  onNavigateToClassStudents,
  onNavigateToSync,
}: DashboardViewProps) {
  const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';
  const [gradeFilter, setGradeFilter] = useState<'all' | Tingkat>('all');
  const [rombelSearch, setRombelSearch] = useState('');

  const filteredRombels = useMemo(() => {
    const q = rombelSearch.trim().toLowerCase();
    return stats.rombels.filter((r) => {
      if (gradeFilter !== 'all' && r.tingkat !== gradeFilter) return false;
      if (q && !r.rombelAbsen.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stats.rombels, gradeFilter, rombelSearch]);

  const malePct =
    stats.totalActive > 0 ? Math.round((stats.maleActive / stats.totalActive) * 1000) / 10 : 0;
  const femalePct =
    stats.totalActive > 0 ? Math.round((stats.femaleActive / stats.totalActive) * 1000) / 10 : 0;

  return (
    <div className="space-y-6">
      {/* 4-column KPI Strip */}
      <section aria-label="Ringkasan Data Utama" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Siswa Aktif</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {numberFmt.format(stats.totalActive)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            <span>X: {numberFmt.format(stats.byGrade['10'].total)}</span>
            <span aria-hidden="true"> · </span>
            <span>XI: {numberFmt.format(stats.byGrade['11'].total)}</span>
            <span aria-hidden="true"> · </span>
            <span>XII: {numberFmt.format(stats.byGrade['12'].total)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Kehadiran Hari Ini ({selectedDate})</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-display text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
              {numberFmt.format(stats.attendanceToday.hadir)}
            </p>
            <span className="font-mono text-sm font-medium text-slate-500 tabular-nums">
              / {numberFmt.format(stats.totalActive)} ({stats.attendanceToday.rate}%)
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            <span>Izin: {stats.attendanceToday.izin}</span>
            <span aria-hidden="true"> · </span>
            <span>Sakit: {stats.attendanceToday.sakit}</span>
            <span aria-hidden="true"> · </span>
            <span>Alpa: {stats.attendanceToday.alpa}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Sebaran Gender Siswa</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {numberFmt.format(stats.maleActive)} L · {numberFmt.format(stats.femaleActive)} P
            </span>
          </div>
          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-slate-800 transition-all"
              style={{ width: `${malePct}%` }}
              title={`Laki-laki ${malePct}%`}
            />
            <div
              className="bg-emerald-600 transition-all"
              style={{ width: `${femalePct}%` }}
              title={`Perempuan ${femalePct}%`}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            <span>Putra {malePct}%</span>
            <span aria-hidden="true"> · </span>
            <span>Putri {femalePct}%</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Acuan Master Sinkronisasi</p>
          <p className="mt-2 truncate text-sm font-semibold text-slate-900" title={masterSourceName}>
            {masterSourceName}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {formatWitaDateTime(lastMasterSyncAt)} WITA
          </p>
          {isSuperAdmin ? (
            <button
              type="button"
              onClick={onNavigateToSync}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Kelola Sinkronisasi CSV
            </button>
          ) : (
            <p className="mt-3 text-xs font-medium text-emerald-700">
              Kelas Binaan: {currentUser.assignedRombel}
            </p>
          )}
        </div>
      </section>

      {/* Main Split: Rombel Capacity & Attendance Matrix + Live Feed */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Rombel Matrix */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Pemantauan Rombel & Kehadiran Per Kelas
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {filteredRombels.length} rombongan belajar aktif di MAN 2 Kota Makassar
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['all', '10', '11', '12'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGradeFilter(g)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      gradeFilter === g
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {g === 'all' ? 'Semua' : `Kelas ${g}`}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-44">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={rombelSearch}
                  onChange={(e) => setRombelSearch(e.target.value)}
                  placeholder="Cari kelas..."
                  aria-label="Cari kelas rombel"
                  className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Rombel</th>
                  <th className="px-3 py-3 text-right">Siswa</th>
                  <th className="px-3 py-3 text-right">L / P</th>
                  <th className="px-3 py-3 text-right">Hadir</th>
                  <th className="px-3 py-3 text-right">Belum</th>
                  <th className="px-4 py-3">Progres Hadir</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRombels.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                      Tidak ada kelas yang cocok dengan filter "{rombelSearch}".
                    </td>
                  </tr>
                ) : (
                  filteredRombels.map((rombel) => (
                    <tr key={rombel.rombelAbsen} className="hover:bg-slate-50/80">
                      <td className="px-5 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                        {rombel.rombelAbsen}
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          Kls {rombel.tingkat}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                        {rombel.totalActive}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {rombel.maleCount} / {rombel.femaleCount}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                        {rombel.hadirCount}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {rombel.belumAbsenCount}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full bg-emerald-600 transition-all"
                              style={{ width: `${rombel.attendanceRate}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs text-slate-600 tabular-nums">
                            {rombel.attendanceRate}%
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onNavigateToClassStudents(rombel.rombelAbsen)}
                            aria-label={`Lihat siswa kelas ${rombel.rombelAbsen}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <Users className="h-3.5 w-3.5" />
                            Siswa
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigateToClassQr(rombel.rombelAbsen)}
                            aria-label={`Buka absensi QR kelas ${rombel.rombelAbsen}`}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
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
        </section>

        {/* Live Attendance Feed & Grade Summary */}
        <aside className="space-y-6 lg:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">Ringkasan Per Tingkat</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Distribusi siswa aktif dan kehadiran hari ini
            </p>
            <div className="mt-4 divide-y divide-slate-100">
              {(['10', '11', '12'] as const).map((grade) => {
                const g = stats.byGrade[grade];
                const rate = g.total > 0 ? Math.round((g.hadir / g.total) * 1000) / 10 : 0;
                return (
                  <div key={grade} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-slate-900">Kelas {grade}</span>
                      <span className="font-mono text-xs text-slate-600 tabular-nums">
                        {numberFmt.format(g.hadir)} hadir / {numberFmt.format(g.total)} siswa
                      </span>
                    </div>
                    <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="bg-emerald-600 transition-all"
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                      Putra {numberFmt.format(g.male)} · Putri {numberFmt.format(g.female)} · Hadir{' '}
                      {rate}%
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Aktivitas Absensi Terkini</h2>
                <p className="text-xs text-slate-500">Pembaruan otomatis secara real-time</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToClassQr(stats.rombels[0]?.rombelAbsen || 'X SKS')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
              >
                Scan QR
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {attendance.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Belum ada catatan kehadiran hari ini
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Mulai pemindaian kode QR di salah satu kelas untuk memantau kehadiran secara real-time.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateToClassQr(stats.rombels[0]?.rombelAbsen || 'X SKS')}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <QrCode className="h-4 w-4" />
                  Buka Scanner QR Kelas
                </button>
              </div>
            ) : (
              <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                {attendance.slice(0, 15).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.namaLengkap}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        <span>{item.rombelAbsen}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">NIS {item.nis}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-xs font-semibold ${
                          item.status === 'Hadir'
                            ? 'text-emerald-700'
                            : item.status === 'Alpa'
                              ? 'text-red-600'
                              : 'text-amber-700'
                        }`}
                      >
                        {item.status}
                      </span>
                      <p className="font-mono text-xs text-slate-400 tabular-nums">
                        {formatWitaTime(item.scannedAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
