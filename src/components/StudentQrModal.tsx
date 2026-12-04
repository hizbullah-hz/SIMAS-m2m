import { Download, Printer, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import { encodeStudentQrPayload } from '../shared/qrAttendance';
import type { Student } from '../shared/types';
import { QrCodeGraphic } from './QrCodeGraphic';

interface StudentQrModalProps {
  student: Student | null;
  onClose: () => void;
  onQuickAttend?: (student: Student) => void;
}

export function StudentQrModal({ student, onClose, onQuickAttend }: StudentQrModalProps) {
  if (!student) return null;

  const payload = encodeStudentQrPayload(student);

  const handleDownloadQr = async () => {
    const url = await QRCode.toDataURL(payload, { width: 512, margin: 2 });
    const link = document.createElement('a');
    link.href = url;
    link.download = `QR_${student.nis}_${student.namaLengkap.replace(/\s+/g, '_')}.png`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-700" />
            <h2 id="qr-modal-title" className="text-base font-bold text-slate-900">
              Kartu Identitas QR Siswa
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kartu QR"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-6">
          <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-xs font-semibold tracking-wider text-emerald-800">
              MAN 2 KOTA MAKASSAR
            </p>
            <h3 className="mt-1 text-base font-bold text-slate-900">{student.namaLengkap}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              <span>{student.rombelAbsen}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">NIS {student.nis}</span>
            </p>

            <div className="mt-4">
              <QrCodeGraphic value={payload} size={184} alt={`Kode QR ${student.namaLengkap}`} />
            </div>

            <p className="mt-3 font-mono text-xs text-slate-600">{payload}</p>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleDownloadQr}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Unduh PNG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              Cetak
            </button>
            {onQuickAttend && (
              <button
                type="button"
                onClick={() => onQuickAttend(student)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                Catat Hadir Sekarang
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
