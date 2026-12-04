import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

interface QrCodeGraphicProps {
  value: string;
  size?: number;
  alt: string;
  className?: string;
}

export function QrCodeGraphic({ value, size = 180, alt, className = '' }: QrCodeGraphicProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [hasError, setHasError] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setHasError(false);

    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
        }
      })
      .catch(() => {
        if (active) {
          setHasError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (hasError || !dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400 ${className}`}
      >
        <QrCode className="h-8 w-8" />
        <span className="mt-1 text-xs font-mono">{hasError ? 'QR Gagal' : 'Memuat QR'}</span>
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`block rounded-md border border-slate-200 bg-white p-1.5 ${className}`}
    />
  );
}
