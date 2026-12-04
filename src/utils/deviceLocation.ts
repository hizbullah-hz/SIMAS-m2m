import type { DeviceGpsLocation } from '../shared/types';

export type DeviceGpsResult =
  | { ok: true; location: DeviceGpsLocation }
  | {
      ok: false;
      reason: 'unsupported' | 'denied' | 'unavailable' | 'timeout';
      message: string;
    };

export function requestDeviceGpsLocation(options?: {
  timeoutMs?: number;
  maximumAgeMs?: number;
}): Promise<DeviceGpsResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({
      ok: false,
      reason: 'unsupported',
      message: 'Browser atau perangkat ini tidak mendukung fitur lokasi GPS.',
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          ok: true,
          location: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: Number.isFinite(position.coords.accuracy)
              ? Math.round(position.coords.accuracy)
              : undefined,
            capturedAt: new Date(position.timestamp || Date.now()).toISOString(),
          },
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            ok: false,
            reason: 'denied',
            message:
              'Izin akses lokasi GPS ditolak. Izinkan akses lokasi pada browser untuk mencatat absensi di area MAN 2 Kota Makassar.',
          });
          return;
        }
        if (err.code === err.TIMEOUT) {
          resolve({
            ok: false,
            reason: 'timeout',
            message:
              'Waktu pengambilan sinyal GPS habis. Pastikan GPS perangkat aktif lalu tekan Cek Ulang GPS.',
          });
          return;
        }
        resolve({
          ok: false,
          reason: 'unavailable',
          message:
            'Sinyal lokasi GPS perangkat belum tersedia. Pastikan layanan lokasi (Location) perangkat aktif.',
        });
      },
      {
        enableHighAccuracy: true,
        timeout: options?.timeoutMs ?? 12000,
        maximumAge: options?.maximumAgeMs ?? 0,
      }
    );
  });
}
