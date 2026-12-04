import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  LocateFixed,
  Lock,
  MapPin,
  Printer,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
} from 'lucide-react';
import {
  formatDistanceMeters,
  verifyDeviceWithinCampusGeofence,
} from '../shared/geofence';
import { encodeClassQrPayload, encodeStudentQrPayload } from '../shared/qrAttendance';
import type {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  CampusGeofenceConfig,
  DeviceGpsLocation,
  PublicUser,
  Student,
} from '../shared/types';
import { QrCodeGraphic } from './QrCodeGraphic';

interface QrAttendanceViewProps {
  currentUser: PublicUser;
  todayWitaDate: string;
  geofence: CampusGeofenceConfig;
  deviceLocation: DeviceGpsLocation | null;
  gpsStatus: 'idle' | 'loading' | 'ready' | 'error';
  gpsError: string | null;
  onRefreshGps: () => Promise<DeviceGpsLocation | null>;
  students: Student[];
  attendance: AttendanceRecord[];
  availableRombels: string[];
  selectedDate: string;
  selectedRombel: string;
  onChangeDate: (date: string) => void;
  onChangeRombel: (rombel: string) => void;
  onScanSubmit: (params: {
    payload: string;
    expectedRombel?: string;
    strictClassMatch?: boolean;
    date: string;
    status?: AttendanceStatus;
    method?: AttendanceMethod;
    location?: DeviceGpsLocation;
  }) => Promise<{
    ok: boolean;
    kind: string;
    message: string;
    rombelAbsen?: string;
    alreadyRecorded?: boolean;
  }>;
}

interface ScanFeedback {
  type: 'success' | 'warning' | 'error';
  message: string;
  timestamp: string;
}

function formatTime(iso: string): string {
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

export function QrAttendanceView({
  currentUser,
  todayWitaDate,
  geofence,
  deviceLocation,
  gpsStatus,
  gpsError,
  onRefreshGps,
  students,
  attendance,
  availableRombels,
  selectedDate,
  selectedRombel,
  onChangeDate,
  onChangeRombel,
  onScanSubmit,
}: QrAttendanceViewProps) {
  const isClassAdmin = currentUser.role === 'CLASS_ADMIN';
  const effectiveRombel = isClassAdmin && currentUser.assignedRombel
    ? currentUser.assignedRombel
    : selectedRombel;
  const effectiveDate = isClassAdmin ? todayWitaDate : selectedDate;

  const gpsCheck = useMemo(
    () =>
      verifyDeviceWithinCampusGeofence({
        role: currentUser.role,
        geofence,
        location: deviceLocation,
      }),
    [currentUser.role, geofence, deviceLocation]
  );

  const attendanceLockedByGps = isClassAdmin && geofence.enabled && !gpsCheck.ok;

  const [scanInput, setScanInput] = useState('');
  const [strictClassMatch, setStrictClassMatch] = useState(true);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [showQrDeck, setShowQrDeck] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  const classStudents = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'Aktif' && s.rombelAbsen === effectiveRombel)
      .filter((s) => !q || s.namaLengkap.toLowerCase().includes(q) || s.nis.includes(q))
      .sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap, 'id'));
  }, [students, effectiveRombel, rosterSearch]);

  const attendanceByNis = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const rec of attendance) {
      map.set(rec.nis, rec);
    }
    return map;
  }, [attendance]);

  const classSummary = useMemo(() => {
    const allClassStudents = students.filter(
      (s) => s.status === 'Aktif' && s.rombelAbsen === effectiveRombel
    );
    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alpa = 0;
    for (const s of allClassStudents) {
      const rec = attendanceByNis.get(s.nis);
      if (rec?.status === 'Hadir') hadir += 1;
      else if (rec?.status === 'Izin') izin += 1;
      else if (rec?.status === 'Sakit') sakit += 1;
      else if (rec?.status === 'Alpa') alpa += 1;
    }
    const total = allClassStudents.length;
    const belum = Math.max(0, total - hadir - izin - sakit - alpa);
    return { total, hadir, izin, sakit, alpa, belum };
  }, [students, effectiveRombel, attendanceByNis]);

  const processScan = async (
    payload: string,
    method: AttendanceMethod,
    status: AttendanceStatus = 'Hadir'
  ) => {
    let activeLocation = deviceLocation ?? undefined;
    if (isClassAdmin && geofence.enabled) {
      if (!activeLocation) {
        activeLocation = (await onRefreshGps()) ?? undefined;
      }
      const liveCheck = verifyDeviceWithinCampusGeofence({
        role: currentUser.role,
        geofence,
        location: activeLocation,
      });
      if (!liveCheck.ok) {
        setFeedback({
          type: 'error',
          message: gpsError && !activeLocation ? gpsError : liveCheck.message,
          timestamp: new Date().toISOString(),
        });
        return;
      }
    }

    const res = await onScanSubmit({
      payload,
      expectedRombel: effectiveRombel,
      strictClassMatch: isClassAdmin ? true : strictClassMatch,
      date: effectiveDate,
      status,
      method,
      location: activeLocation,
    });

    if (res.kind === 'class_selected' && res.rombelAbsen) {
      onChangeRombel(res.rombelAbsen);
      setFeedback({
        type: 'success',
        message: res.message,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (!res.ok) {
      setFeedback({
        type: 'error',
        message: res.message,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    setFeedback({
      type: res.alreadyRecorded ? 'warning' : 'success',
      message: res.message,
      timestamp: new Date().toISOString(),
    });
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    setScanInput('');
    await processScan(code, 'QR_SCANNER', 'Hadir');
    inputRef.current?.focus();
  };

  const startCamera = async () => {
    setCameraError(null);
    try {
      const html5Qr = new Html5Qrcode('qr-reader-region');
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const now = Date.now();
          if (
            lastScannedRef.current.code === decodedText &&
            now - lastScannedRef.current.time < 2500
          ) {
            return;
          }
          lastScannedRef.current = { code: decodedText, time: now };
          void processScan(decodedText, 'QR_CAMERA', 'Hadir');
        },
        () => {
          // ignore frame read misses
        }
      );
      setCameraActive(true);
    } catch {
      setCameraActive(false);
      setCameraError(
        'Kamera tidak tersedia atau izin kamera ditolak. Gunakan input pemindai QR/barcode atau pilih siswa pada daftar kelas.'
      );
    }
  };

  const stopCamera = async () => {
    const current = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    if (current) {
      try {
        await current.stop();
        current.clear();
      } catch {
        // ignore cleanup errors
      }
    }
  };

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
      }
    };
  }, []);

  const classQrPayload = encodeClassQrPayload(effectiveRombel, effectiveDate);

  return (
    <div className="space-y-6">
      {isClassAdmin && (
        <div className="no-print space-y-3">
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <p className="font-semibold">
                Mode Admin Kelas {effectiveRombel} — Terkunci Tanggal Hari Ini ({todayWitaDate}) &amp; Lokasi GPS {geofence.schoolName}
              </p>
              <p className="mt-0.5 text-emerald-800">
                Akun Admin Kelas hanya diperbolehkan mencatat absensi siswa kelas {effectiveRombel} pada tanggal hari ini dan wajib berada di area kampus {geofence.schoolName} (radius {geofence.radiusMeters} m).
              </p>
            </div>
          </div>

          {geofence.enabled && (
            <section
              aria-label="Status Lokasi GPS Kampus"
              className={`flex flex-col gap-3 rounded-xl border px-4 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
                gpsStatus === 'loading'
                  ? 'border-slate-200 bg-white text-slate-700'
                  : gpsCheck.ok
                    ? 'border-emerald-200 bg-white text-slate-800'
                    : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    gpsStatus === 'loading'
                      ? 'bg-slate-100 text-slate-600'
                      : gpsCheck.ok
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-red-100 text-red-700'
                  }`}
                >
                  {gpsStatus === 'loading' ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : gpsCheck.ok ? (
                    <MapPin className="h-4 w-4" />
                  ) : (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                </div>

                <div>
                  {gpsStatus === 'loading' ? (
                    <>
                      <p className="font-semibold text-slate-900">
                        Memverifikasi lokasi GPS perangkat...
                      </p>
                      <p className="mt-0.5 text-slate-500">
                        Pastikan izin lokasi pada browser diaktifkan untuk area {geofence.schoolName}.
                      </p>
                    </>
                  ) : gpsCheck.ok ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-emerald-800">
                          Lokasi GPS Terverifikasi di Area {geofence.schoolName}
                        </p>
                        {typeof gpsCheck.distanceMeters === 'number' && (
                          <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                            Jarak {formatDistanceMeters(gpsCheck.distanceMeters)} / {geofence.radiusMeters} m
                          </span>
                        )}
                      </div>
                      {deviceLocation && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          Koordinat perangkat: {deviceLocation.latitude.toFixed(6)},{' '}
                          {deviceLocation.longitude.toFixed(6)}
                          {typeof deviceLocation.accuracyMeters === 'number'
                            ? ` · Akurasi ±${deviceLocation.accuracyMeters} m`
                            : ''}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-red-800">
                        Absensi Terkunci — Lokasi GPS Perangkat Tidak Memenuhi Syarat
                      </p>
                      <p className="mt-0.5 text-red-700">
                        {gpsError && !deviceLocation ? gpsError : gpsCheck.message}
                      </p>
                      {deviceLocation && (
                        <p className="mt-1 font-mono text-[11px] text-red-700/90">
                          Titik perangkat: {deviceLocation.latitude.toFixed(6)},{' '}
                          {deviceLocation.longitude.toFixed(6)} · Titik kampus: {geofence.latitude},{' '}
                          {geofence.longitude}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={gpsStatus === 'loading'}
                onClick={() => {
                  void onRefreshGps();
                }}
                aria-label="Cek ulang lokasi GPS perangkat"
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:self-center whitespace-nowrap shrink-0"
              >
                <LocateFixed className="h-3.5 w-3.5 text-emerald-700" />
                {gpsStatus === 'loading' ? 'Mengecek...' : 'Cek Ulang GPS'}
              </button>
            </section>
          )}
        </div>
      )}

      {/* Top Session Controls */}
      <section className="no-print rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:flex lg:items-end lg:gap-4">
            <div>
              <label htmlFor="qr-rombel-select" className="mb-1.5 block text-xs font-semibold text-slate-600">
                Kelas / Rombel Absen
              </label>
              <select
                id="qr-rombel-select"
                value={effectiveRombel}
                disabled={isClassAdmin}
                onChange={(e) => onChangeRombel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
              >
                {(availableRombels.length > 0 ? availableRombels : [effectiveRombel]).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qr-date-input" className="mb-1.5 block text-xs font-semibold text-slate-600">
                Tanggal Sesi {isClassAdmin ? '(Terkunci Hari Ini)' : ''}
              </label>
              <input
                id="qr-date-input"
                type="date"
                value={effectiveDate}
                disabled={isClassAdmin}
                min={isClassAdmin ? todayWitaDate : undefined}
                max={isClassAdmin ? todayWitaDate : undefined}
                onChange={(e) => {
                  if (!isClassAdmin) {
                    onChangeDate(e.target.value);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>

            <label
              className={`flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 ${
                isClassAdmin ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={isClassAdmin ? true : strictClassMatch}
                disabled={isClassAdmin}
                onChange={(e) => {
                  if (!isClassAdmin) {
                    setStrictClassMatch(e.target.checked);
                  }
                }}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              Validasi khusus kelas terpilih
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowQrDeck((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <QrCode className="h-4 w-4 text-emerald-700" />
              {showQrDeck ? 'Tutup Kartu QR Kelas' : `Kartu QR Kelas (${classSummary.total} Siswa)`}
            </button>
            {showQrDeck && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Printer className="h-4 w-4" />
                Cetak Kartu QR
              </button>
            )}
          </div>
        </div>

        {/* Class Progress Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-5">
          <div>
            <p className="text-xs text-slate-500">Siswa Kelas</p>
            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">{classSummary.total}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Hadir</p>
            <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums">{classSummary.hadir}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Izin / Sakit</p>
            <p className="font-mono text-lg font-bold text-amber-700 tabular-nums">
              {classSummary.izin + classSummary.sakit}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Alpa</p>
            <p className="font-mono text-lg font-bold text-red-600 tabular-nums">{classSummary.alpa}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Belum Absen</p>
            <p className="font-mono text-lg font-bold text-slate-600 tabular-nums">{classSummary.belum}</p>
          </div>
        </div>
      </section>

      {/* Printable Class QR Deck (toggleable) */}
      {showQrDeck && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="no-print mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Kartu QR Siap Pindai — Kelas {effectiveRombel}
              </h2>
              <p className="text-xs text-slate-500">
                Setiap kartu memuat kode QR unik siswa. Klik "Uji Scan" pada kartu untuk menyimulasikan pemindaian otomatis.
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <QrCodeGraphic value={classQrPayload} size={56} alt={`QR Kelas ${effectiveRombel}`} />
              <div>
                <p className="text-xs font-semibold text-slate-900">QR Sesi Kelas {effectiveRombel}</p>
                <p className="font-mono text-xs text-slate-500">{classQrPayload}</p>
              </div>
            </div>
          </div>

          <div className="print-only-grid grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {classStudents.map((student) => {
              const payload = encodeStudentQrPayload(student);
              return (
                <div
                  key={student.nis}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                >
                  <QrCodeGraphic value={payload} size={76} alt={`QR ${student.namaLengkap}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-900">{student.namaLengkap}</p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums">{student.nis}</p>
                    <p className="text-xs text-slate-500">{student.rombelAbsen}</p>
                    <button
                      type="button"
                      disabled={attendanceLockedByGps}
                      onClick={() => processScan(payload, 'QR_SCANNER', 'Hadir')}
                      className="no-print mt-1.5 rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Uji Scan
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Scanner & Live Class Roster */}
      <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Scanner Column */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Pemindai Kode QR Kelas</h2>
              <p className="text-xs text-slate-500">
                Pindai kartu QR siswa menggunakan kamera atau scanner USB/input manual
              </p>
            </div>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
              >
                <CameraOff className="h-4 w-4" />
                Matikan Kamera
              </button>
            ) : (
              <button
                type="button"
                disabled={attendanceLockedByGps}
                onClick={startCamera}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                <Camera className="h-4 w-4" />
                Aktifkan Kamera
              </button>
            )}
          </div>

          <div
            id="qr-reader-region"
            className={`overflow-hidden rounded-lg border border-slate-200 ${
              cameraActive
                ? 'min-h-[240px] bg-slate-900'
                : 'flex min-h-[160px] items-center justify-center bg-slate-50'
            }`}
          >
            {!cameraActive && (
              <div className="px-4 py-6 text-center">
                <ScanLine className="mx-auto h-8 w-8 text-slate-500" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  Kamera pemindai belum aktif
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Klik "Aktifkan Kamera" atau gunakan kolom input scanner di bawah.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-slate-100 pt-4">
            <label htmlFor="qr-payload-input" className="block text-xs font-semibold text-slate-700">
              Input Scanner QR / Barcode / NIS Siswa
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                id="qr-payload-input"
                type="text"
                disabled={attendanceLockedByGps}
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder={
                  attendanceLockedByGps
                    ? `Terkunci di luar area ${geofence.schoolName}`
                    : 'Contoh: M2M|260004|X SKS atau 260004'
                }
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100"
              />
              <button
                type="submit"
                disabled={attendanceLockedByGps}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Catat Hadir
              </button>
            </div>
          </form>

          {feedback && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : feedback.type === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <p className="font-semibold">{feedback.message}</p>
                <p className="mt-0.5 font-mono text-[11px] opacity-80">
                  {formatTime(feedback.timestamp)} WITA
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Class Attendance Table */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Daftar Kehadiran Kelas {effectiveRombel}
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {classStudents.length} siswa aktif pada rombel {effectiveRombel}
              </p>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Cari siswa di kelas..."
                aria-label="Cari siswa di kelas"
                className="w-48 rounded-lg border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Waktu Scan</th>
                  <th className="px-4 py-3 text-right">Ubah / Scan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-sm text-slate-500">
                      Tidak ada siswa aktif pada kelas {effectiveRombel}.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((student) => {
                    const rec = attendanceByNis.get(student.nis);
                    const statusLabel = rec?.status || 'Belum Absen';
                    return (
                      <tr key={student.nis} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">{student.namaLengkap}</p>
                          <p className="font-mono text-xs text-slate-400 tabular-nums">
                            NIS {student.nis}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              statusLabel === 'Hadir'
                                ? 'text-emerald-700'
                                : statusLabel === 'Izin' || statusLabel === 'Sakit'
                                  ? 'text-amber-700'
                                  : statusLabel === 'Alpa'
                                    ? 'text-red-600'
                                    : 'text-slate-400'
                            }
                          >
                            {statusLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {rec ? `${formatTime(rec.scannedAt)}` : '-'}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {(['Hadir', 'Izin', 'Sakit', 'Alpa'] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={attendanceLockedByGps}
                                onClick={() =>
                                  processScan(
                                    encodeStudentQrPayload(student),
                                    'MANUAL',
                                    st
                                  )
                                }
                                aria-label={`Set ${st} untuk ${student.namaLengkap}`}
                                className={`rounded border px-2 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                                  rec?.status === st
                                    ? 'border-emerald-700 bg-emerald-700 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
