import { useEffect, useState, type FormEvent } from 'react';
import { Lock, X } from 'lucide-react';
import { slugifyClassUsername } from '../shared/userDirectory';
import type { PublicUser, UserAccountStatus, UserFormInput, UserRole } from '../shared/types';

interface UserFormModalProps {
  isOpen: boolean;
  editingUser: PublicUser | null;
  availableRombels: string[];
  onClose: () => void;
  onSave: (
    input: UserFormInput,
    editingUserId?: string
  ) => Promise<{ ok: boolean; errors?: Record<string, string> }>;
}

export function UserFormModal({
  isOpen,
  editingUser,
  availableRombels,
  onClose,
  onSave,
}: UserFormModalProps) {
  const [role, setRole] = useState<UserRole>('CLASS_ADMIN');
  const [assignedRombel, setAssignedRombel] = useState<string>(availableRombels[0] || '');
  const [username, setUsername] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<UserAccountStatus>('Aktif');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setPassword('');
    if (editingUser) {
      setRole(editingUser.role);
      setAssignedRombel(editingUser.assignedRombel || availableRombels[0] || '');
      setUsername(editingUser.username);
      setNamaLengkap(editingUser.namaLengkap);
      setEmail(editingUser.email);
      setStatus(editingUser.status);
    } else {
      const firstRombel = availableRombels[0] || 'X SKS';
      setRole('CLASS_ADMIN');
      setAssignedRombel(firstRombel);
      setUsername(slugifyClassUsername(firstRombel));
      setNamaLengkap(`Admin Kelas ${firstRombel}`);
      setEmail(`kelas-${firstRombel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@man2kotamakassar.sch.id`);
      setStatus('Aktif');
    }
  }, [isOpen, editingUser, availableRombels]);

  if (!isOpen) return null;

  const handleRombelChange = (nextRombel: string) => {
    setAssignedRombel(nextRombel);
    if (!editingUser && role === 'CLASS_ADMIN') {
      const nextUser = slugifyClassUsername(nextRombel);
      setUsername(nextUser);
      setNamaLengkap(`Admin Kelas ${nextRombel}`);
      setEmail(`${nextUser.replace(/^admin\./, 'kelas-')}@man2kotamakassar.sch.id`);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});

    const payload: UserFormInput = {
      username: username.trim().toLowerCase(),
      namaLengkap: namaLengkap.trim(),
      email: email.trim(),
      role,
      assignedRombel: role === 'CLASS_ADMIN' ? assignedRombel : undefined,
      status,
      password: password.trim() ? password : undefined,
    };

    const result = await onSave(payload, editingUser?.id);
    setSubmitting(false);
    if (!result.ok) {
      setErrors(result.errors || { username: 'Gagal menyimpan akun pengguna.' });
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-form-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="user-form-modal-title" className="text-base font-bold text-slate-900">
              {editingUser ? `Edit & Password — ${editingUser.username}` : 'Tambah Akun Pengguna Baru'}
            </h2>
            <p className="text-xs text-slate-500">
              Kelola peran Super Admin atau Admin Kelas MAN 2 Kota Makassar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal user"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="user-role-select" className="mb-1 block text-xs font-semibold text-slate-700">
                Role Akun
              </label>
              <select
                id="user-role-select"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="CLASS_ADMIN">Admin Kelas</option>
              </select>
              {errors.role && <p className="mt-1 text-xs text-red-600">{errors.role}</p>}
            </div>

            <div>
              <label htmlFor="user-status-select" className="mb-1 block text-xs font-semibold text-slate-700">
                Status Akun
              </label>
              <select
                id="user-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as UserAccountStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
              {errors.status && <p className="mt-1 text-xs text-red-600">{errors.status}</p>}
            </div>
          </div>

          {role === 'CLASS_ADMIN' && (
            <div>
              <label htmlFor="user-rombel-select" className="mb-1 block text-xs font-semibold text-slate-700">
                Kelas Tugas (Rombel Absen)
              </label>
              <select
                id="user-rombel-select"
                value={assignedRombel}
                onChange={(e) => handleRombelChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {availableRombels.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {errors.assignedRombel && (
                <p className="mt-1 text-xs text-red-600">{errors.assignedRombel}</p>
              )}
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>
                  Akun Admin Kelas otomatis dibatasi hanya dapat melakukan absensi pada kelas ini dan di tanggal hari ini saat absensi dilakukan.
                </span>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="user-username-input" className="mb-1 block text-xs font-semibold text-slate-700">
              Username Login
            </label>
            <input
              id="user-username-input"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: admin.x-sks"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            {errors.username && <p className="mt-1 text-xs text-red-600">{errors.username}</p>}
          </div>

          <div>
            <label htmlFor="user-name-input" className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Lengkap
            </label>
            <input
              id="user-name-input"
              type="text"
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              placeholder="Contoh: Admin Kelas X SKS"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            {errors.namaLengkap && <p className="mt-1 text-xs text-red-600">{errors.namaLengkap}</p>}
          </div>

          <div>
            <label htmlFor="user-email-input" className="mb-1 block text-xs font-semibold text-slate-700">
              Email
            </label>
            <input
              id="user-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@man2kotamakassar.sch.id"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="user-password-input" className="mb-1 block text-xs font-semibold text-slate-700">
              {editingUser
                ? editingUser.hasPassword
                  ? 'Reset Password Baru (kosongkan jika tidak diubah)'
                  : 'Atur Password Awal (minimal 6 karakter)'
                : 'Password Awal (minimal 6 karakter)'}
            </label>
            <input
              id="user-password-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingUser ? 'Isi minimal 6 karakter untuk mengatur password...' : 'Minimal 6 karakter...'}
              required={!editingUser}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : editingUser ? 'Simpan Perubahan' : 'Buat Akun User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
