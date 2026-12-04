import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { buildTingkatRombel, extractTingkat, validateStudentInput } from '../shared/csvSync';
import type { Gender, Student, StudentFormInput, StudentStatus } from '../shared/types';

interface StudentFormModalProps {
  isOpen: boolean;
  editingStudent: Student | null;
  existingStudents: Student[];
  availableRombels: string[];
  onClose: () => void;
  onSave: (input: StudentFormInput, editingNis?: string) => Promise<{ ok: boolean; errors?: Record<string, string> }>;
}

const EMPTY_FORM: StudentFormInput = {
  namaLengkap: '',
  nis: '',
  nisn: '',
  nik: '',
  tempatLahir: 'Makassar',
  tanggalLahir: '',
  tingkatRombel: 'Kelas 10 - X-A',
  rombelAbsen: 'X-A',
  jenisKelamin: 'L',
  status: 'Aktif',
};

export function StudentFormModal({
  isOpen,
  editingStudent,
  existingStudents,
  availableRombels,
  onClose,
  onSave,
}: StudentFormModalProps) {
  const [form, setForm] = useState<StudentFormInput>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    if (editingStudent) {
      setForm({
        namaLengkap: editingStudent.namaLengkap,
        nis: editingStudent.nis,
        nisn: editingStudent.nisn,
        nik: editingStudent.nik,
        tempatLahir: editingStudent.tempatLahir,
        tanggalLahir: editingStudent.tanggalLahir,
        tingkatRombel: editingStudent.tingkatRombel,
        rombelAbsen: editingStudent.rombelAbsen,
        jenisKelamin: editingStudent.jenisKelamin,
        status: editingStudent.status,
      });
    } else {
      const defaultRombel = availableRombels[0] || 'X-A';
      setForm({
        ...EMPTY_FORM,
        rombelAbsen: defaultRombel,
        tingkatRombel: buildTingkatRombel(extractTingkat('', defaultRombel), defaultRombel),
      });
    }
  }, [isOpen, editingStudent, availableRombels]);

  if (!isOpen) return null;

  const handleRombelChange = (newRombel: string) => {
    const inferredTingkat = extractTingkat('', newRombel);
    setForm((prev) => ({
      ...prev,
      rombelAbsen: newRombel,
      tingkatRombel: buildTingkatRombel(inferredTingkat, newRombel),
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clientErrors = validateStudentInput(form, existingStudents, editingStudent?.nis);
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }

    setSubmitting(true);
    const res = await onSave(form, editingStudent?.nis);
    setSubmitting(false);

    if (!res.ok) {
      setErrors(res.errors || { form: 'Gagal menyimpan data siswa.' });
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="student-modal-title" className="text-lg font-bold text-slate-900">
              {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Perubahan langsung tersinkronisasi secara real-time ke seluruh dasbor dan absensi QR.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup formulir siswa"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5" noValidate>
          {errors.form && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {errors.form}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="field-nama" className="mb-1.5 block text-sm font-medium text-slate-700">
                Nama Lengkap <span className="text-red-600">*</span>
              </label>
              <input
                id="field-nama"
                type="text"
                value={form.namaLengkap}
                onChange={(e) => setForm((p) => ({ ...p, namaLengkap: e.target.value }))}
                placeholder="Contoh: Muhammad Fauzi Ramadhan"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
              {errors.namaLengkap && <p className="mt-1 text-xs text-red-600">{errors.namaLengkap}</p>}
            </div>

            <div>
              <label htmlFor="field-nis" className="mb-1.5 block text-sm font-medium text-slate-700">
                NIS <span className="text-red-600">*</span>
              </label>
              <input
                id="field-nis"
                type="text"
                value={form.nis}
                onChange={(e) => setForm((p) => ({ ...p, nis: e.target.value }))}
                placeholder="Contoh: 260501"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
              {errors.nis && <p className="mt-1 text-xs text-red-600">{errors.nis}</p>}
            </div>

            <div>
              <label htmlFor="field-nisn" className="mb-1.5 block text-sm font-medium text-slate-700">
                NISN
              </label>
              <input
                id="field-nisn"
                type="text"
                value={form.nisn}
                onChange={(e) => setForm((p) => ({ ...p, nisn: e.target.value }))}
                placeholder="10 digit NISN"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
              {errors.nisn && <p className="mt-1 text-xs text-red-600">{errors.nisn}</p>}
            </div>

            <div>
              <label htmlFor="field-nik" className="mb-1.5 block text-sm font-medium text-slate-700">
                NIK
              </label>
              <input
                id="field-nik"
                type="text"
                value={form.nik}
                onChange={(e) => setForm((p) => ({ ...p, nik: e.target.value }))}
                placeholder="16 digit NIK"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
              {errors.nik && <p className="mt-1 text-xs text-red-600">{errors.nik}</p>}
            </div>

            <div>
              <label htmlFor="field-jk" className="mb-1.5 block text-sm font-medium text-slate-700">
                Jenis Kelamin <span className="text-red-600">*</span>
              </label>
              <select
                id="field-jk"
                value={form.jenisKelamin}
                onChange={(e) => setForm((p) => ({ ...p, jenisKelamin: e.target.value as Gender }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
              {errors.jenisKelamin && <p className="mt-1 text-xs text-red-600">{errors.jenisKelamin}</p>}
            </div>

            <div>
              <label htmlFor="field-tempat" className="mb-1.5 block text-sm font-medium text-slate-700">
                Tempat Lahir
              </label>
              <input
                id="field-tempat"
                type="text"
                value={form.tempatLahir}
                onChange={(e) => setForm((p) => ({ ...p, tempatLahir: e.target.value }))}
                placeholder="Makassar"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="field-tanggal" className="mb-1.5 block text-sm font-medium text-slate-700">
                Tanggal Lahir
              </label>
              <input
                id="field-tanggal"
                type="date"
                value={form.tanggalLahir}
                onChange={(e) => setForm((p) => ({ ...p, tanggalLahir: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="field-rombel-absen" className="mb-1.5 block text-sm font-medium text-slate-700">
                Rombel Absen <span className="text-red-600">*</span>
              </label>
              <input
                id="field-rombel-absen"
                list="rombel-options"
                value={form.rombelAbsen}
                onChange={(e) => handleRombelChange(e.target.value)}
                placeholder="Contoh: X SKS, XI-A, XII-B"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
              <datalist id="rombel-options">
                {availableRombels.map((rombel) => (
                  <option key={rombel} value={rombel} />
                ))}
              </datalist>
              {errors.rombelAbsen && <p className="mt-1 text-xs text-red-600">{errors.rombelAbsen}</p>}
            </div>

            <div>
              <label htmlFor="field-tingkat-rombel" className="mb-1.5 block text-sm font-medium text-slate-700">
                Tingkat - Rombel
              </label>
              <input
                id="field-tingkat-rombel"
                type="text"
                value={form.tingkatRombel}
                onChange={(e) => setForm((p) => ({ ...p, tingkatRombel: e.target.value }))}
                placeholder="Kelas 10 - X-A"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="field-status" className="mb-1.5 block text-sm font-medium text-slate-700">
                Status Siswa
              </label>
              <select
                id="field-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as StudentStatus }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 focus:outline-none"
              >
                <option value="Aktif">Aktif</option>
                <option value="Mutasi">Mutasi</option>
                <option value="Lulus">Lulus</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? 'Menyimpan...' : editingStudent ? 'Simpan Perubahan' : 'Simpan Siswa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
