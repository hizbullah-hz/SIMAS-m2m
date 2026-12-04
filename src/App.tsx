import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarRange,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  QrCode,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CsvSyncView } from './components/CsvSyncView';
import { DashboardView } from './components/DashboardView';
import { MonthlyRecapView } from './components/MonthlyRecapView';
import { QrAttendanceView } from './components/QrAttendanceView';
import { StudentFormModal } from './components/StudentFormModal';
import { StudentQrModal } from './components/StudentQrModal';
import { StudentsView } from './components/StudentsView';
import { UsersView } from './components/UsersView';
import { getTodayWitaDate } from './shared/qrAttendance';
import { createDefaultCampusGeofence } from './shared/geofence';
import { requestDeviceGpsLocation } from './utils/deviceLocation';
import { clearInMemoryDriveToken } from './utils/googleDrive';
import type {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  CampusGeofenceConfig,
  DashboardStats,
  DeviceGpsLocation,
  MonthlyRecapResult,
  PublicUser,
  SchoolDatabaseBackupEnvelope,
  Student,
  StudentFormInput,
  SyncDiffSummary,
  SyncHistoryEntry,
  SyncMode,
  Tingkat,
  UserFormInput,
} from './shared/types';

type NavTab = 'dashboard' | 'students' | 'qr' | 'monthly' | 'users' | 'sync';

interface ApiStateResponse {
  date: string;
  todayWitaDate?: string;
  students: Student[];
  attendance: AttendanceRecord[];
  stats: DashboardStats;
  geofence?: CampusGeofenceConfig;
  syncHistory: SyncHistoryEntry[];
  lastMasterSyncAt: string;
  masterSourceName: string;
  version: number;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  breadcrumb: string;
  icon: typeof LayoutDashboard;
  superAdminOnly?: boolean;
}> = [
  { id: 'dashboard', label: 'Dasbor Utama', breadcrumb: 'Dasbor / Pemantauan Real-Time', icon: LayoutDashboard },
  { id: 'students', label: 'Data Murid', breadcrumb: 'Data Murid / Direktori & Edit', icon: Users },
  { id: 'qr', label: 'Absensi QR Kelas', breadcrumb: 'Absensi / Pemindaian QR Kelas', icon: QrCode },
  { id: 'monthly', label: 'Rekap Absen Bulanan', breadcrumb: 'Absensi / Rekap Kehadiran Bulanan', icon: CalendarRange },
  { id: 'users', label: 'Daftar User', breadcrumb: 'Pengaturan / Daftar User & Admin Kelas', icon: UserCog, superAdminOnly: true },
  { id: 'sync', label: 'Sinkronisasi & Drive', breadcrumb: 'Sistem / Master CSV & Cadangan Google Drive', icon: FileSpreadsheet, superAdminOnly: true },
];

export default function App() {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [todayWitaDate, setTodayWitaDate] = useState<string>(() => getTodayWitaDate());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<PublicUser | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayWitaDate());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayWitaDate().slice(0, 7));
  const [monthlyGradeFilter, setMonthlyGradeFilter] = useState<'all' | Tingkat>('all');
  const [monthlyRombelFilter, setMonthlyRombelFilter] = useState<string>('all');
  const [monthlyRecap, setMonthlyRecap] = useState<MonthlyRecapResult | null>(null);
  const [monthlyLoading, setMonthlyLoading] = useState(false);

  const [selectedRombelForQr, setSelectedRombelForQr] = useState<string>('X SKS');
  const [studentsRombelFilter, setStudentsRombelFilter] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stateData, setStateData] = useState<ApiStateResponse | null>(null);
  const [geofence, setGeofence] = useState<CampusGeofenceConfig>(() =>
    createDefaultCampusGeofence()
  );
  const [deviceLocation, setDeviceLocation] = useState<DeviceGpsLocation | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [usersData, setUsersData] = useState<{ users: PublicUser[]; availableRombels: string[] }>({
    users: [],
    availableRombels: [],
  });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [qrStudent, setQrStudent] = useState<Student | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (res.ok) {
        const data = (await res.json()) as {
          needsBootstrap?: boolean;
          todayWitaDate?: string;
        };
        setNeedsBootstrap(Boolean(data.needsBootstrap));
        if (data.todayWitaDate) {
          setTodayWitaDate(data.todayWitaDate);
        }
      }
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const hasStateRef = useRef(false);
  hasStateRef.current = Boolean(stateData);

  const clearSession = useCallback(() => {
    clearInMemoryDriveToken();
    setAuthToken(null);
    setAuthUser(null);
    setStateData(null);
    setMonthlyRecap(null);
    setUsersData({ users: [], availableRombels: [] });
    setDeviceLocation(null);
    setGpsStatus('idle');
    setGpsError(null);
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const refreshDeviceGps = useCallback(async (): Promise<DeviceGpsLocation | null> => {
    setGpsStatus('loading');
    setGpsError(null);
    const result = await requestDeviceGpsLocation();
    if (result.ok) {
      setDeviceLocation(result.location);
      setGpsStatus('ready');
      setGpsError(null);
      return result.location;
    }
    setGpsStatus('error');
    setGpsError(result.message);
    return null;
  }, []);

  const authedFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      const res = await fetch(input, { ...init, headers });
      if (res.status === 401) {
        clearSession();
      }
      return res;
    },
    [authToken, clearSession]
  );

  const fetchState = useCallback(
    async (date: string) => {
      if (!authToken || !authUser) return;
      if (!hasStateRef.current) {
        setLoading(true);
      }
      try {
        const res = await authedFetch(`/api/state?date=${encodeURIComponent(date)}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as ApiStateResponse;
        setStateData(data);
        if (data.geofence) {
          setGeofence(data.geofence);
        }
        if (data.todayWitaDate) {
          setTodayWitaDate(data.todayWitaDate);
        }
        setLoadError(null);
        if (authUser.role === 'CLASS_ADMIN' && authUser.assignedRombel) {
          setSelectedRombelForQr(authUser.assignedRombel);
        } else if (data.stats.rombels.length > 0) {
          setSelectedRombelForQr((prev) =>
            data.stats.rombels.some((r) => r.rombelAbsen === prev)
              ? prev
              : data.stats.rombels[0].rombelAbsen
          );
        }
      } catch {
        setLoadError('Gagal memuat data sekolah dari server.');
      } finally {
        setLoading(false);
      }
    },
    [authToken, authUser, authedFetch]
  );

  const fetchUsers = useCallback(async () => {
    if (!authToken || authUser?.role !== 'SUPER_ADMIN') return;
    const res = await authedFetch('/api/users');
    if (res.ok) {
      const body = (await res.json()) as {
        users: PublicUser[];
        availableRombels: string[];
      };
      setUsersData(body);
    }
  }, [authToken, authUser?.role, authedFetch]);

  useEffect(() => {
    if (authToken && authUser) {
      void fetchState(authUser.role === 'CLASS_ADMIN' ? todayWitaDate : selectedDate);
    }
  }, [authToken, authUser, selectedDate, todayWitaDate, fetchState]);

  useEffect(() => {
    if (authToken && authUser?.role === 'CLASS_ADMIN' && geofence.enabled) {
      void refreshDeviceGps();
    }
  }, [authToken, authUser?.role, geofence.enabled, refreshDeviceGps]);

  const fetchMonthlyRecap = useCallback(
    async (month: string, tingkat: 'all' | Tingkat, rombel: string) => {
      if (!authToken || !authUser) return;
      setMonthlyLoading(true);
      try {
        const effectiveRombel =
          authUser.role === 'CLASS_ADMIN' && authUser.assignedRombel
            ? authUser.assignedRombel
            : rombel;
        const effectiveTingkat = authUser.role === 'CLASS_ADMIN' ? 'all' : tingkat;
        const res = await authedFetch(
          `/api/attendance/monthly?month=${encodeURIComponent(month)}&tingkat=${encodeURIComponent(
            effectiveTingkat
          )}&rombel=${encodeURIComponent(effectiveRombel)}`
        );
        if (res.ok) {
          const data = (await res.json()) as MonthlyRecapResult;
          setMonthlyRecap(data);
        }
      } finally {
        setMonthlyLoading(false);
      }
    },
    [authToken, authUser, authedFetch]
  );

  const stateVersion = stateData?.version ?? 0;
  useEffect(() => {
    if (authToken && authUser) {
      void fetchMonthlyRecap(selectedMonth, monthlyGradeFilter, monthlyRombelFilter);
      if (authUser.role === 'SUPER_ADMIN') {
        void fetchUsers();
      }
    }
  }, [
    authToken,
    authUser,
    selectedMonth,
    monthlyGradeFilter,
    monthlyRombelFilter,
    stateVersion,
    fetchMonthlyRecap,
    fetchUsers,
  ]);

  // Real-time authenticated SSE subscription using fetch ReadableStream
  useEffect(() => {
    if (!authToken || !authUser) return;
    const controller = new AbortController();

    const startStream = async () => {
      try {
        const res = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() || '';
          for (const chunk of chunks) {
            for (const line of chunk.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              try {
                const parsed = JSON.parse(line.slice(6)) as { type?: string };
                if (parsed.type === 'state_updated') {
                  void fetchState(authUser.role === 'CLASS_ADMIN' ? todayWitaDate : selectedDate);
                }
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      } catch {
        // ignore abort/disconnect on cleanup
      }
    };

    void startStream();
    return () => {
      controller.abort();
    };
  }, [authToken, authUser, selectedDate, todayWitaDate, fetchState]);

  const handleAuthenticated = ({
    token,
    user,
    todayWitaDate: serverToday,
  }: {
    token: string;
    user: PublicUser;
    todayWitaDate: string;
  }) => {
    setTodayWitaDate(serverToday);
    setAuthToken(token);
    setAuthUser(user);
    setNeedsBootstrap(false);
    setLoadError(null);

    if (user.role === 'CLASS_ADMIN') {
      setSelectedDate(serverToday);
      setSelectedMonth(serverToday.slice(0, 7));
      setMonthlyGradeFilter('all');
      setMonthlyRombelFilter(user.assignedRombel || 'all');
      setStudentsRombelFilter(user.assignedRombel || 'all');
      if (user.assignedRombel) {
        setSelectedRombelForQr(user.assignedRombel);
      }
      setActiveTab('qr');
    } else {
      setMonthlyRombelFilter('all');
      setStudentsRombelFilter('all');
      setActiveTab('dashboard');
    }
  };

  const handleLogout = async () => {
    const tokenToRevoke = authToken;
    clearSession();
    if (tokenToRevoke) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        });
      } catch {
        // ignore network error on logout
      }
    }
  };

  const downloadWithAuth = async (url: string, fallbackName: string) => {
    const res = await authedFetch(url);
    if (!res.ok) return;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const availableRombels = useMemo(() => {
    if (usersData.availableRombels.length > 0) {
      return usersData.availableRombels;
    }
    return stateData?.stats.rombels.map((r) => r.rombelAbsen) ?? [];
  }, [usersData.availableRombels, stateData]);

  const handleSaveStudent = async (
    input: StudentFormInput,
    editingNis?: string
  ): Promise<{ ok: boolean; errors?: Record<string, string> }> => {
    const url = editingNis
      ? `/api/students/${encodeURIComponent(editingNis)}`
      : '/api/students';
    const method = editingNis ? 'PUT' : 'POST';

    const res = await authedFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    const body = (await res.json()) as { ok: boolean; errors?: Record<string, string> };
    if (body.ok) {
      await fetchState(selectedDate);
    }
    return body;
  };

  const handleDeleteStudent = async (nis: string): Promise<boolean> => {
    const res = await authedFetch(`/api/students/${encodeURIComponent(nis)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await fetchState(selectedDate);
      return true;
    }
    return false;
  };

  const handleScanSubmit = async (params: {
    payload: string;
    expectedRombel?: string;
    strictClassMatch?: boolean;
    date: string;
    status?: AttendanceStatus;
    method?: AttendanceMethod;
    location?: DeviceGpsLocation;
  }) => {
    const locationToSend = params.location ?? deviceLocation ?? undefined;
    const res = await authedFetch('/api/attendance/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, location: locationToSend }),
    });
    const body = (await res.json()) as {
      ok: boolean;
      kind: string;
      message: string;
      rombelAbsen?: string;
      alreadyRecorded?: boolean;
    };
    if (body.ok) {
      await fetchState(authUser?.role === 'CLASS_ADMIN' ? todayWitaDate : selectedDate);
    }
    return body;
  };

  const handlePreviewSync = async (params: {
    csvText?: string;
    useDefaultMaster?: boolean;
    mode: SyncMode;
  }) => {
    const res = await authedFetch('/api/sync/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return (await res.json()) as {
      ok: boolean;
      errors: Array<{ row: number; reason: string }>;
      summary?: SyncDiffSummary;
    };
  };

  const handleApplySync = async (params: {
    csvText?: string;
    useDefaultMaster?: boolean;
    sourceName?: string;
    mode: SyncMode;
  }) => {
    const res = await authedFetch('/api/sync/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const body = (await res.json()) as {
      ok: boolean;
      errors: Array<{ row: number; reason: string }>;
      summary?: SyncDiffSummary;
    };
    if (body.ok) {
      await fetchState(selectedDate);
    }
    return body;
  };

  const handleCreateUser = async (input: UserFormInput) => {
    const res = await authedFetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as { ok: boolean; errors?: Record<string, string> };
    if (body.ok) {
      await fetchUsers();
    }
    return body;
  };

  const handleUpdateUser = async (userId: string, input: Partial<UserFormInput>) => {
    const res = await authedFetch(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as { ok: boolean; errors?: Record<string, string> };
    if (body.ok) {
      await fetchUsers();
    }
    return body;
  };

  const handleDeleteUser = async (userId: string) => {
    const res = await authedFetch(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    const body = (await res.json()) as { ok: boolean; message?: string };
    if (body.ok) {
      await fetchUsers();
    }
    return body;
  };

  const handleSyncClassUsers = async () => {
    const res = await authedFetch('/api/users/sync-classes', { method: 'POST' });
    const body = (await res.json()) as { ok: boolean; addedCount: number };
    if (body.ok) {
      await fetchUsers();
    }
    return body;
  };

  const handleBulkSetClassPasswords = async (params: {
    password: string;
    overwriteExisting: boolean;
  }) => {
    const res = await authedFetch('/api/users/bulk-class-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const body = (await res.json()) as { ok: boolean; updatedCount?: number; message?: string };
    if (body.ok) {
      await fetchUsers();
    }
    return body;
  };

  const handleUpdateGeofence = async (input: Partial<CampusGeofenceConfig>) => {
    const res = await authedFetch('/api/geofence', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as {
      ok: boolean;
      errors?: Record<string, string>;
      geofence?: CampusGeofenceConfig;
    };
    if (body.ok && body.geofence) {
      setGeofence(body.geofence);
    }
    return body;
  };

  const handleFetchServerBackup = async () => {
    const res = await authedFetch('/api/backup/snapshot');
    return (await res.json()) as {
      ok: boolean;
      backup?: SchoolDatabaseBackupEnvelope;
      message?: string;
    };
  };

  const handleRestoreServerBackup = async (payload: unknown) => {
    const res = await authedFetch('/api/backup/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as {
      ok: boolean;
      message?: string;
      summary?: SchoolDatabaseBackupEnvelope['summary'];
    };
    if (body.ok) {
      await fetchState(selectedDate);
      await fetchUsers();
      await fetchMonthlyRecap(selectedMonth, monthlyGradeFilter, monthlyRombelFilter);
    }
    return body;
  };

  if (authStatusLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Memuat status sistem MAN 2 Kota Makassar...
      </div>
    );
  }

  if (!authToken || !authUser) {
    return (
      <AuthScreen
        needsBootstrap={needsBootstrap}
        todayWitaDate={todayWitaDate}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isSuperAdmin = authUser.role === 'SUPER_ADMIN';
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.superAdminOnly || isSuperAdmin);
  const activeNavMeta =
    visibleNavItems.find((n) => n.id === activeTab) || visibleNavItems[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Sidebar Navigation */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <svg
              width="28"
              height="28"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="32" height="32" rx="8" fill="#047857" />
              <path
                d="M16 6L25 11V17.5C25 22.4 21.1 26.7 16 28C10.9 26.7 7 22.4 7 17.5V11L16 6Z"
                stroke="white"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 16.5L15 19L19.5 13.5"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-display text-sm font-bold tracking-normal text-slate-900 whitespace-nowrap">
              MAN 2 Kota Makassar
            </span>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Navigasi Utama" className="flex-1 space-y-1 p-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-50 text-emerald-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-700' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 px-4 py-4 text-xs text-slate-500 space-y-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              {isSuperAdmin ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              )}
              <span className="truncate">{authUser.namaLengkap}</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-600">
              {isSuperAdmin
                ? 'Super Admin · Semua Kelas'
                : `Admin Kelas ${authUser.assignedRombel} · ${todayWitaDate}`}
            </p>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
          <div>
            <p className="font-semibold text-slate-700">MAN 2 Kota Makassar</p>
            <p className="mt-0.5">Sistem Informasi Manajemen &amp; Absensi QR</p>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header Contract */}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-sm font-semibold text-slate-700 sm:text-base">
              {activeNavMeta.breadcrumb}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isSuperAdmin && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 sm:inline-flex">
                <Lock className="h-3.5 w-3.5" />
                Kelas {authUser.assignedRombel} · {todayWitaDate}
              </span>
            )}

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setEditingStudent(null);
                  setFormModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Tambah Siswa
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {loading && !stateData ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : loadError && !stateData ? (
            <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-red-700">{loadError}</p>
              <button
                type="button"
                onClick={() => fetchState(selectedDate)}
                className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Coba Lagi
              </button>
            </div>
          ) : stateData ? (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  currentUser={authUser}
                  stats={stateData.stats}
                  attendance={stateData.attendance}
                  lastMasterSyncAt={stateData.lastMasterSyncAt}
                  masterSourceName={stateData.masterSourceName}
                  selectedDate={isSuperAdmin ? selectedDate : todayWitaDate}
                  onNavigateToClassQr={(rombel) => {
                    setSelectedRombelForQr(
                      !isSuperAdmin && authUser.assignedRombel ? authUser.assignedRombel : rombel
                    );
                    setActiveTab('qr');
                  }}
                  onNavigateToClassStudents={(rombel) => {
                    setStudentsRombelFilter(
                      !isSuperAdmin && authUser.assignedRombel ? authUser.assignedRombel : rombel
                    );
                    setActiveTab('students');
                  }}
                  onNavigateToSync={() => setActiveTab('sync')}
                />
              )}

              {activeTab === 'students' && (
                <StudentsView
                  students={stateData.students}
                  availableRombels={
                    !isSuperAdmin && authUser.assignedRombel
                      ? [authUser.assignedRombel]
                      : availableRombels
                  }
                  initialRombelFilter={studentsRombelFilter}
                  canManageStudents={isSuperAdmin}
                  onEditStudent={(student) => {
                    setEditingStudent(student);
                    setFormModalOpen(true);
                  }}
                  onViewQr={(student) => setQrStudent(student)}
                  onDeleteStudent={handleDeleteStudent}
                  onExportCsv={() =>
                    downloadWithAuth('/api/export/csv', 'Data_Siswa_MAN_2_Makassar_Sync.csv')
                  }
                />
              )}

              {activeTab === 'qr' && (
                <QrAttendanceView
                  currentUser={authUser}
                  todayWitaDate={todayWitaDate}
                  geofence={geofence}
                  deviceLocation={deviceLocation}
                  gpsStatus={gpsStatus}
                  gpsError={gpsError}
                  onRefreshGps={refreshDeviceGps}
                  students={stateData.students}
                  attendance={stateData.attendance}
                  availableRombels={
                    !isSuperAdmin && authUser.assignedRombel
                      ? [authUser.assignedRombel]
                      : availableRombels
                  }
                  selectedDate={isSuperAdmin ? selectedDate : todayWitaDate}
                  selectedRombel={
                    !isSuperAdmin && authUser.assignedRombel
                      ? authUser.assignedRombel
                      : selectedRombelForQr
                  }
                  onChangeDate={(nextDate) => {
                    if (!isSuperAdmin) return;
                    setSelectedDate(nextDate);
                    if (nextDate && /^\d{4}-\d{2}/.test(nextDate)) {
                      setSelectedMonth(nextDate.slice(0, 7));
                    }
                  }}
                  onChangeRombel={(nextRombel) => {
                    if (!isSuperAdmin) return;
                    setSelectedRombelForQr(nextRombel);
                  }}
                  onScanSubmit={handleScanSubmit}
                />
              )}

              {activeTab === 'monthly' && (
                <MonthlyRecapView
                  currentUser={authUser}
                  selectedMonth={selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  gradeFilter={monthlyGradeFilter}
                  onChangeGradeFilter={setMonthlyGradeFilter}
                  rombelFilter={monthlyRombelFilter}
                  onChangeRombelFilter={setMonthlyRombelFilter}
                  availableRombels={availableRombels}
                  recap={monthlyRecap}
                  loading={monthlyLoading}
                  onOpenClassQr={(rombel) => {
                    setSelectedRombelForQr(
                      !isSuperAdmin && authUser.assignedRombel ? authUser.assignedRombel : rombel
                    );
                    setActiveTab('qr');
                  }}
                  onExportCsv={() =>
                    downloadWithAuth(
                      `/api/attendance/monthly/export?month=${encodeURIComponent(
                        selectedMonth
                      )}&tingkat=${encodeURIComponent(
                        isSuperAdmin ? monthlyGradeFilter : 'all'
                      )}&rombel=${encodeURIComponent(
                        !isSuperAdmin && authUser.assignedRombel
                          ? authUser.assignedRombel
                          : monthlyRombelFilter
                      )}`,
                      `Rekap_Absen_MAN2_Makassar_${selectedMonth}.csv`
                    )
                  }
                />
              )}

              {activeTab === 'users' && isSuperAdmin && (
                <UsersView
                  users={usersData.users}
                  availableRombels={availableRombels}
                  currentUserId={authUser.id}
                  geofence={geofence}
                  onUpdateGeofence={handleUpdateGeofence}
                  onCreateUser={handleCreateUser}
                  onUpdateUser={handleUpdateUser}
                  onDeleteUser={handleDeleteUser}
                  onSyncClassUsers={handleSyncClassUsers}
                  onBulkSetClassPasswords={handleBulkSetClassPasswords}
                />
              )}

              {activeTab === 'sync' && isSuperAdmin && (
                <CsvSyncView
                  syncHistory={stateData.syncHistory}
                  lastMasterSyncAt={stateData.lastMasterSyncAt}
                  masterSourceName={stateData.masterSourceName}
                  totalCurrentStudents={stateData.students.length}
                  onPreviewSync={handlePreviewSync}
                  onApplySync={handleApplySync}
                  onFetchServerBackup={handleFetchServerBackup}
                  onRestoreServerBackup={handleRestoreServerBackup}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Modals */}
      {isSuperAdmin && (
        <StudentFormModal
          isOpen={formModalOpen}
          editingStudent={editingStudent}
          existingStudents={stateData?.students ?? []}
          availableRombels={availableRombels}
          onClose={() => {
            setFormModalOpen(false);
            setEditingStudent(null);
          }}
          onSave={handleSaveStudent}
        />
      )}

      <StudentQrModal
        student={qrStudent}
        onClose={() => setQrStudent(null)}
        onQuickAttend={async (student) => {
          let activeLoc = deviceLocation ?? undefined;
          if (!isSuperAdmin && geofence.enabled && !activeLoc) {
            activeLoc = (await refreshDeviceGps()) ?? undefined;
          }
          await handleScanSubmit({
            payload: `M2M|${student.nis}|${student.rombelAbsen}`,
            date: isSuperAdmin ? selectedDate : todayWitaDate,
            status: 'Hadir',
            method: 'QR_SCANNER',
            location: activeLoc,
          });
          setQrStudent(null);
          setSelectedRombelForQr(
            !isSuperAdmin && authUser.assignedRombel ? authUser.assignedRombel : student.rombelAbsen
          );
          setActiveTab('qr');
        }}
      />
    </div>
  );
}

