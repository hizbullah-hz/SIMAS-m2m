import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LocateFixed,
  Lock,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { DEFAULT_CAMPUS_COORDS } from '../shared/geofence';
import type {
  CampusGeofenceConfig,
  PublicUser,
  UserAccountStatus,
  UserFormInput,
  UserRole,
} from '../shared/types';
import { requestDeviceGpsLocation } from '../utils/deviceLocation';
import { UserFormModal } from './UserFormModal';

interface UsersViewProps {
  users: PublicUser[];
  availableRombels: string[];
  currentUserId: string;
  geofence: CampusGeofenceConfig;
  onUpdateGeofence: (
    input: Partial<CampusGeofenceConfig>
  ) => Promise<{ ok: boolean; errors?: Record<string, string>; geofence?: CampusGeofenceConfig }>;
  onCreateUser: (
    input: UserFormInput
  ) => Promise<{ ok: boolean; errors?: Record<string, string> }>;
  onUpdateUser: (
    userId: string,
    input: Partial<UserFormInput>
  ) => Promise<{ ok: boolean; errors?: Record<string, string> }>;
  onDeleteUser: (userId: string) => Promise<{ ok: boolean; message?: string }>;
  onSyncClassUsers: () => Promise<{ ok: boolean; addedCount: number }>;
  onBulkSetClassPasswords: (params: {
    password: string;
    overwriteExisting: boolean;
  }) => Promise<{ ok: boolean; updatedCount?: number; message?: string }>;
}

function formatWitaDateTime(iso?: string): string {
  if (!iso) return 'Belum pernah login';
  try {
    return (
      new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Makassar',
      }) + ' WITA'
    );
  } catch {
    return iso;
  }
}

export function UsersView({
  users,
  availableRombels,
  currentUserId,
  geofence,
  onUpdateGeofence,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onSyncClassUsers,
  onBulkSetClassPasswords,
}: UsersViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UserAccountStatus>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<PublicUser | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkPassword, setBulkPassword] = useState('');
  const [bulkOverwrite, setBulkOverwrite] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [geoEditorOpen, setGeoEditorOpen] = useState(false);
  const [geoEnabled, setGeoEnabled] = useState(geofence.enabled);
  const [geoLat, setGeoLat] = useState(String(geofence.latitude));
  const [geoLng, setGeoLng] = useState(String(geofence.longitude));
  const [geoRadius, setGeoRadius] = useState(String(geofence.radiusMeters));
  const [geoMaxAcc, setGeoMaxAcc] = useState(String(geofence.maxAccuracyMeters));
  const [geoAddress, setGeoAddress] = useState(geofence.address);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const stats = useMemo(() => {
    const superAdminCount = users.filter((u) => u.role === 'SUPER_ADMIN').length;
    const classAdminCount = users.filter((u) => u.role === 'CLASS_ADMIN').length;
    const configuredCount = users.filter((u) => u.hasPassword).length;
    const classUnsetCount = users.filter(
      (u) => u.role === 'CLASS_ADMIN' && !u.hasPassword
    ).length;
    return {
      total: users.length,
      superAdminCount,
      classAdminCount,
      configuredCount,
      classUnsetCount,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (q) {
        const hay = `${u.username} ${u.namaLengkap} ${u.email} ${u.assignedRombel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const handleSyncClasses = async () => {
    setSyncBusy(true);
    const res = await onSyncClassUsers();
    setSyncBusy(false);
    setBannerMessage({
      type: 'success',
      text:
        res.addedCount > 0
          ? `${res.addedCount} akun Admin Kelas baru berhasil disinkronkan dari daftar rombel.`
          : `Seluruh ${availableRombels.length} rombel kelas sudah memiliki akun Admin Kelas.`,
    });
  };

  const handleBulkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (bulkPassword.length < 6) {
      setBannerMessage({ type: 'error', text: 'Password massal minimal 6 karakter.' });
      return;
    }
    setBulkBusy(true);
    const res = await onBulkSetClassPasswords({
      password: bulkPassword,
      overwriteExisting: bulkOverwrite,
    });
    setBulkBusy(false);
    if (!res.ok) {
      setBannerMessage({ type: 'error', text: res.message || 'Gagal mengatur password massal.' });
      return;
    }
    setBulkModalOpen(false);
    setBulkPassword('');
    setBannerMessage({
      type: 'success',
      text: `Password berhasil diterapkan ke ${res.updatedCount ?? 0} akun Admin Kelas.`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    const res = await onDeleteUser(deletingUser.id);
    setDeletingUser(null);
    if (!res.ok) {
      setBannerMessage({ type: 'error', text: res.message || 'Gagal menghapus user.' });
    } else {
      setBannerMessage({ type: 'success', text: `Akun ${deletingUser.username} berhasil dihapus.` });
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Ringkasan Daftar User" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Akun Terdaftar</p>
          <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {stats.total}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Mencakup Super Admin &amp; seluruh rombel kelas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Role Super Admin</p>
          <p className="mt-2 font-display text-3xl font-bold text-emerald-700 tabular-nums">
            {stats.superAdminCount}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Akses penuh seluruh kelas, data murid &amp; semua tanggal
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Akun Admin Kelas</p>
          <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {stats.classAdminCount}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Terkunci khusus rombel &amp; tanggal hari ini
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Status Kesiapan Password</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-display text-3xl font-bold text-emerald-700 tabular-nums">
              {stats.configuredCount}
            </p>
            <span className="font-mono text-xs text-slate-500">/ {stats.total} akun</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {stats.classUnsetCount > 0
              ? `${stats.classUnsetCount} akun Admin Kelas belum diatur password`
              : 'Semua akun sudah siap digunakan login'}
          </p>
        </div>
      </section>

      {bannerMessage && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            bannerMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {bannerMessage.text}
          </span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs underline hover:no-underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Campus GPS Geofence Policy Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Batas Lokasi GPS Area {geofence.schoolName}
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    geofence.enabled
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {geofence.enabled ? 'Wajib GPS Aktif' : 'GPS Dinonaktifkan'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Pusat koordinat{' '}
                <span className="font-mono text-slate-700">
                  {geofence.latitude}, {geofence.longitude}
                </span>{' '}
                · Radius maksimal{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {geofence.radiusMeters} m
                </span>{' '}
                (berlaku khusus akun Admin Kelas)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!geoEditorOpen) {
                setGeoEnabled(geofence.enabled);
                setGeoLat(String(geofence.latitude));
                setGeoLng(String(geofence.longitude));
                setGeoRadius(String(geofence.radiusMeters));
                setGeoMaxAcc(String(geofence.maxAccuracyMeters));
                setGeoAddress(geofence.address);
                setGeoError(null);
              }
              setGeoEditorOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LocateFixed className="h-3.5 w-3.5 text-emerald-700" />
            {geoEditorOpen ? 'Tutup Pengaturan GPS' : 'Atur Lokasi & Radius GPS'}
          </button>
        </div>

        {geoEditorOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setGeoError(null);
              setGeoBusy(true);
              const res = await onUpdateGeofence({
                enabled: geoEnabled,
                schoolName: geofence.schoolName,
                address: geoAddress,
                latitude: Number(geoLat),
                longitude: Number(geoLng),
                radiusMeters: Number(geoRadius),
                maxAccuracyMeters: Number(geoMaxAcc),
              });
              setGeoBusy(false);
              if (!res.ok) {
                const firstErr = res.errors ? Object.values(res.errors)[0] : null;
                setGeoError(firstErr || 'Gagal menyimpan pengaturan lokasi GPS.');
                return;
              }
              setGeoEditorOpen(false);
              setBannerMessage({
                type: 'success',
                text: `Pengaturan GPS area ${geofence.schoolName} (radius ${geoRadius} m) berhasil diperbarui.`,
              });
            }}
            className="mt-4 space-y-4 border-t border-slate-100 pt-4"
          >
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={geoEnabled}
                onChange={(e) => setGeoEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              Wajibkan Admin Kelas berada di dalam radius GPS {geofence.schoolName} saat mencatat absensi
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="geo-lat-input" className="mb-1 block text-xs font-semibold text-slate-600">
                  Latitude (Lintang)
                </label>
                <input
                  id="geo-lat-input"
                  type="number"
                  step="any"
                  value={geoLat}
                  onChange={(e) => setGeoLat(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="geo-lng-input" className="mb-1 block text-xs font-semibold text-slate-600">
                  Longitude (Bujur)
                </label>
                <input
                  id="geo-lng-input"
                  type="number"
                  step="any"
                  value={geoLng}
                  onChange={(e) => setGeoLng(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="geo-radius-input" className="mb-1 block text-xs font-semibold text-slate-600">
                  Radius Kampus (meter)
                </label>
                <input
                  id="geo-radius-input"
                  type="number"
                  min={30}
                  max={5000}
                  value={geoRadius}
                  onChange={(e) => setGeoRadius(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="geo-acc-input" className="mb-1 block text-xs font-semibold text-slate-600">
                  Maks. Akurasi GPS (m)
                </label>
                <input
                  id="geo-acc-input"
                  type="number"
                  min={20}
                  max={2000}
                  value={geoMaxAcc}
                  onChange={(e) => setGeoMaxAcc(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="geo-address-input" className="mb-1 block text-xs font-semibold text-slate-600">
                  Alamat / Titik Patokan
                </label>
                <input
                  id="geo-address-input"
                  type="text"
                  value={geoAddress}
                  onChange={(e) => setGeoAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {geoError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {geoError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setGeoError(null);
                    const res = await requestDeviceGpsLocation();
                    if (!res.ok) {
                      setGeoError(res.message);
                      return;
                    }
                    setGeoLat(String(Number(res.location.latitude.toFixed(6))));
                    setGeoLng(String(Number(res.location.longitude.toFixed(6))));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <LocateFixed className="h-3.5 w-3.5 text-emerald-700" />
                  Gunakan GPS Perangkat Ini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGeoLat(String(DEFAULT_CAMPUS_COORDS.latitude));
                    setGeoLng(String(DEFAULT_CAMPUS_COORDS.longitude));
                    setGeoRadius(String(DEFAULT_CAMPUS_COORDS.radiusMeters));
                    setGeoMaxAcc(String(DEFAULT_CAMPUS_COORDS.maxAccuracyMeters));
                    setGeoAddress(DEFAULT_CAMPUS_COORDS.address);
                    setGeoEnabled(true);
                    setGeoError(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Reset Koordinat Default Sekolah
                </button>
              </div>

              <button
                type="submit"
                disabled={geoBusy}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {geoBusy ? 'Menyimpan...' : 'Simpan Lokasi Kampus'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari username, nama, atau kelas..."
                aria-label="Cari daftar user"
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter Role User"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">Semua Role ({stats.total})</option>
              <option value="SUPER_ADMIN">Super Admin ({stats.superAdminCount})</option>
              <option value="CLASS_ADMIN">Admin Kelas ({stats.classAdminCount})</option>
            </select>

            <select
              aria-label="Filter Status User"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | UserAccountStatus)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncBusy}
              onClick={handleSyncClasses}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
              Sinkronkan Akun Kelas
            </button>

            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Atur Password Massal Kelas
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingUser(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah User
            </button>
          </div>
        </div>
      </section>

      {/* Users Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daftar User Pengelola &amp; Admin Setiap Kelas
            </h2>
            <p className="text-xs text-slate-500">
              Setiap akun Admin Kelas hanya dapat mencatat absensi untuk kelasnya sendiri pada tanggal hari ini.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {filteredUsers.length} akun ditampilkan
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-3 py-3 text-right">No</th>
                <th className="px-3 py-3">Pengguna</th>
                <th className="px-3 py-3">Username</th>
                <th className="px-3 py-3">Role &amp; Batasan Tanggal</th>
                <th className="px-3 py-3">Password</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Login Terakhir</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    Tidak ada akun user yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user, idx) => (
                  <tr key={user.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{user.namaLengkap}</p>
                      <p className="text-xs text-slate-500">{user.email}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {user.username}
                    </td>
                    <td className="px-3 py-2.5">
                      {user.role === 'SUPER_ADMIN' ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 whitespace-nowrap">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                            Super Admin
                          </span>
                          <p className="text-[11px] text-slate-500 whitespace-nowrap">
                            Semua kelas &amp; bebas pilih tanggal
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                            <UserCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            Admin Kelas {user.assignedRombel}
                          </span>
                          <p className="flex items-center gap-1 text-[11px] text-amber-700 whitespace-nowrap">
                            <Lock className="h-3 w-3 shrink-0" />
                            Hanya tanggal hari ini
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      {user.hasPassword ? (
                        <span className="font-medium text-emerald-700">Siap Login</span>
                      ) : (
                        <span className="font-medium text-amber-700">Belum Diatur</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          user.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-400'
                        }
                      >
                        {user.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatWitaDateTime(user.lastLoginAt)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUser(user);
                            setFormOpen(true);
                          }}
                          aria-label={`Edit atau atur password ${user.username}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit / Password
                        </button>
                        {user.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => setDeletingUser(user)}
                            aria-label={`Hapus user ${user.username}`}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create/Edit User Modal */}
      <UserFormModal
        isOpen={formOpen}
        editingUser={editingUser}
        availableRombels={availableRombels}
        onClose={() => {
          setFormOpen(false);
          setEditingUser(null);
        }}
        onSave={async (input, id) => {
          if (id) {
            return onUpdateUser(id, input);
          }
          return onCreateUser(input);
        }}
      />

      {/* Bulk Class Password Modal */}
      {bulkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-password-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 id="bulk-password-title" className="text-base font-bold text-slate-900">
              Atur Password Massal Admin Kelas
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Terapkan password awal untuk akun Admin Kelas secara serentak agar wali/admin kelas bisa langsung login.
            </p>

            <form onSubmit={handleBulkSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="bulk-class-password-input" className="mb-1 block text-xs font-semibold text-slate-700">
                  Password Baru (min. 6 karakter)
                </label>
                <input
                  id="bulk-class-password-input"
                  type="password"
                  value={bulkPassword}
                  onChange={(e) => setBulkPassword(e.target.value)}
                  placeholder="Masukkan password untuk Admin Kelas..."
                  required
                  minLength={6}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={bulkOverwrite}
                  onChange={(e) => setBulkOverwrite(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                />
                <span>
                  Timpa juga akun Admin Kelas yang sudah memiliki password (jika tidak dicentang, hanya mengisi akun yang masih "Belum Diatur").
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={bulkBusy}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {bulkBusy ? 'Menerapkan...' : 'Terapkan Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deletingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 id="delete-user-title" className="text-base font-bold text-slate-900">
              Hapus Akun User?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Anda akan menghapus akun <span className="font-mono font-semibold text-slate-900">{deletingUser.username}</span> ({deletingUser.namaLengkap}). Akun tersebut tidak lagi dapat login.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Ya, Hapus Akun
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
