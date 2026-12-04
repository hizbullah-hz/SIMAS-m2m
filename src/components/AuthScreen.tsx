import { useState, type FormEvent } from 'react';
import { CalendarCheck2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { PublicUser } from '../shared/types';

interface AuthScreenProps {
  needsBootstrap: boolean;
  todayWitaDate: string;
  onAuthenticated: (params: {
    token: string;
    user: PublicUser;
    todayWitaDate: string;
  }) => void;
}

export function AuthScreen({
  needsBootstrap,
  todayWitaDate,
  onAuthenticated,
}: AuthScreenProps) {
  const [username, setUsername] = useState('superadmin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('Super Admin MAN 2 Kota Makassar');
  const [email, setEmail] = useState('hizbullah@man2kotamakassar.sch.id');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleBootstrapSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('Password Super Admin minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, namaLengkap, email }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        message?: string;
        token?: string;
        user?: PublicUser;
        todayWitaDate?: string;
      };
      if (!res.ok || !body.ok || !body.token || !body.user) {
        setError(body.message || 'Gagal mengaktifkan akun Super Admin.');
        return;
      }
      onAuthenticated({
        token: body.token,
        user: body.user,
        todayWitaDate: body.todayWitaDate || todayWitaDate,
      });
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        message?: string;
        token?: string;
        user?: PublicUser;
        todayWitaDate?: string;
      };
      if (!res.ok || !body.ok || !body.token || !body.user) {
        setError(body.message || 'Username atau password tidak sesuai.');
        return;
      }
      onAuthenticated({
        token: body.token,
        user: body.user,
        todayWitaDate: body.todayWitaDate || todayWitaDate,
      });
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900">
            SIMAS MAN 2 Kota Makassar
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sistem Informasi Manajemen Murid &amp; Absensi QR Per Kelas
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
          {needsBootstrap ? (
            <form onSubmit={handleBootstrapSubmit} className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
                <p className="font-semibold">Aktivasi Awal Akun Super Admin</p>
                <p className="mt-1 text-emerald-800">
                  Buat password Super Admin untuk membuka akses penuh pengelolaan data murid, daftar akun admin setiap kelas, dan rekap absensi.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Username Super Admin
                </label>
                <input
                  type="text"
                  value="superadmin"
                  disabled
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-600"
                />
              </div>

              <div>
                <label htmlFor="bootstrap-name" className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Pengelola
                </label>
                <input
                  id="bootstrap-name"
                  type="text"
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bootstrap-email" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Sekolah
                </label>
                <input
                  id="bootstrap-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bootstrap-password" className="mb-1 block text-xs font-semibold text-slate-700">
                  Password Super Admin (min. 6 karakter)
                </label>
                <div className="relative">
                  <input
                    id="bootstrap-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password..."
                    required
                    minLength={6}
                    className="w-full rounded-lg border border-slate-300 py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="bootstrap-confirm" className="mb-1 block text-xs font-semibold text-slate-700">
                  Konfirmasi Password
                </label>
                <input
                  id="bootstrap-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password..."
                  required
                  minLength={6}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Mengaktifkan...' : 'Aktifkan & Masuk sebagai Super Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Masuk ke Akun Sekolah</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Gunakan akun <span className="font-mono font-semibold text-slate-700">superadmin</span> atau akun{' '}
                  <span className="font-mono font-semibold text-slate-700">admin.&lt;kelas&gt;</span>
                </p>
              </div>

              <div>
                <label htmlFor="login-username" className="mb-1 block text-xs font-semibold text-slate-700">
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: superadmin atau admin.x-sks"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-1 block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password..."
                    required
                    className="w-full rounded-lg border border-slate-300 py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {submitting ? 'Memverifikasi...' : 'Masuk'}
              </button>
            </form>
          )}
        </section>

        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <CalendarCheck2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>Kebijakan Hak Akses Peran</span>
          </div>
          <p>
            <span className="font-semibold text-slate-800">Super Admin:</span> Mengelola master murid, daftar user setiap kelas, sinkronisasi CSV, serta absensi lintas kelas &amp; tanggal.
          </p>
          <p>
            <span className="font-semibold text-slate-800">Admin Kelas:</span> Khusus mencatat absensi kelasnya sendiri pada tanggal hari ini (
            <span className="font-mono font-medium text-slate-800">{todayWitaDate}</span> WITA) dan wajib berada di area lokasi GPS MAN 2 Kota Makassar.
          </p>
        </div>
      </div>
    </div>
  );
}
