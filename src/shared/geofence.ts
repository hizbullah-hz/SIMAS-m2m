import type { CampusGeofenceConfig, DeviceGpsLocation, UserRole } from './types';

// Official Kemendikdasmen coordinates for MAN 2 Kota Makassar
// (Jl. Sultan Alauddin No. 105 / Area Jl. A.P. Pettarani, Kota Makassar)
export const DEFAULT_CAMPUS_COORDS = {
  schoolName: 'MAN 2 Kota Makassar',
  address: 'Jl. Sultan Alauddin No. 105, Kota Makassar',
  latitude: -5.173183,
  longitude: 119.431244,
  radiusMeters: 250,
  maxAccuracyMeters: 300,
} as const;

export function createDefaultCampusGeofence(
  nowIso: string = new Date().toISOString()
): CampusGeofenceConfig {
  return {
    enabled: true,
    schoolName: DEFAULT_CAMPUS_COORDS.schoolName,
    address: DEFAULT_CAMPUS_COORDS.address,
    latitude: DEFAULT_CAMPUS_COORDS.latitude,
    longitude: DEFAULT_CAMPUS_COORDS.longitude,
    radiusMeters: DEFAULT_CAMPUS_COORDS.radiusMeters,
    maxAccuracyMeters: DEFAULT_CAMPUS_COORDS.maxAccuracyMeters,
    updatedAt: nowIso,
  };
}

export function validateCoordinates(latitude: unknown, longitude: unknown): boolean {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return false;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return false;
  }
  // Reject uninitialized Null Island (0, 0)
  if (latitude === 0 && longitude === 0) {
    return false;
  }
  return true;
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates using Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const earthRadiusMeters = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusMeters * c;
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '-';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2).replace('.', ',')} km (${Math.round(meters).toLocaleString('id-ID')} m)`;
  }
  return `${Math.round(meters).toLocaleString('id-ID')} m`;
}

export function validateGeofenceConfigInput(input: {
  enabled?: unknown;
  schoolName?: unknown;
  address?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  radiusMeters?: unknown;
  maxAccuracyMeters?: unknown;
}):
  | {
      ok: true;
      config: Omit<CampusGeofenceConfig, 'updatedAt' | 'updatedBy'>;
    }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : true;
  const schoolName =
    typeof input.schoolName === 'string' && input.schoolName.trim()
      ? input.schoolName.trim()
      : DEFAULT_CAMPUS_COORDS.schoolName;
  const address =
    typeof input.address === 'string' && input.address.trim()
      ? input.address.trim()
      : DEFAULT_CAMPUS_COORDS.address;

  const latitude = Number(input.latitude);
  const longitude = Number(input.longitude);
  const radiusMeters = Number(input.radiusMeters);
  const maxAccuracyMeters = Number(input.maxAccuracyMeters);

  if (!validateCoordinates(latitude, longitude)) {
    errors.coordinates = 'Koordinat lintang dan bujur lokasi sekolah tidak valid.';
  }

  if (!Number.isFinite(radiusMeters) || radiusMeters < 30 || radiusMeters > 5000) {
    errors.radiusMeters = 'Radius area kampus harus antara 30 sampai 5.000 meter.';
  }

  if (!Number.isFinite(maxAccuracyMeters) || maxAccuracyMeters < 20 || maxAccuracyMeters > 2000) {
    errors.maxAccuracyMeters = 'Batas toleransi akurasi GPS harus antara 20 sampai 2.000 meter.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    config: {
      enabled,
      schoolName,
      address,
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      radiusMeters: Math.round(radiusMeters),
      maxAccuracyMeters: Math.round(maxAccuracyMeters),
    },
  };
}

export interface GeofenceCheckResult {
  ok: boolean;
  bypassed?: boolean;
  reason?: 'missing_gps' | 'invalid_coordinates' | 'low_accuracy' | 'outside_campus';
  distanceMeters?: number;
  radiusMeters: number;
  message: string;
}

export function verifyDeviceWithinCampusGeofence(params: {
  role: UserRole;
  geofence: CampusGeofenceConfig;
  location?: Partial<DeviceGpsLocation> | null;
}): GeofenceCheckResult {
  const { role, geofence, location } = params;
  const hasCoords =
    location != null &&
    typeof location.latitude === 'number' &&
    typeof location.longitude === 'number' &&
    validateCoordinates(location.latitude, location.longitude);

  const computedDistance = hasCoords
    ? Math.round(
        haversineDistanceMeters(
          location!.latitude!,
          location!.longitude!,
          geofence.latitude,
          geofence.longitude
        )
      )
    : undefined;

  if (role === 'SUPER_ADMIN') {
    return {
      ok: true,
      bypassed: true,
      distanceMeters: computedDistance,
      radiusMeters: geofence.radiusMeters,
      message: 'Super Admin diizinkan mencatat absensi dari lokasi mana saja.',
    };
  }

  if (!geofence.enabled) {
    return {
      ok: true,
      bypassed: true,
      distanceMeters: computedDistance,
      radiusMeters: geofence.radiusMeters,
      message: 'Pembatasan GPS lokasi kampus sedang dinonaktifkan oleh Super Admin.',
    };
  }

  if (
    !location ||
    location.latitude === undefined ||
    location.longitude === undefined ||
    location.latitude === null ||
    location.longitude === null
  ) {
    return {
      ok: false,
      reason: 'missing_gps',
      radiusMeters: geofence.radiusMeters,
      message: `Lokasi GPS perangkat wajib aktif agar Admin Kelas dapat melakukan absensi di area ${geofence.schoolName}.`,
    };
  }

  if (!validateCoordinates(location.latitude, location.longitude)) {
    return {
      ok: false,
      reason: 'invalid_coordinates',
      radiusMeters: geofence.radiusMeters,
      message: 'Koordinat GPS perangkat tidak valid. Aktifkan ulang layanan lokasi pada perangkat Anda.',
    };
  }

  if (
    typeof location.accuracyMeters === 'number' &&
    Number.isFinite(location.accuracyMeters) &&
    location.accuracyMeters > geofence.maxAccuracyMeters
  ) {
    return {
      ok: false,
      reason: 'low_accuracy',
      distanceMeters: computedDistance,
      radiusMeters: geofence.radiusMeters,
      message: `Akurasi GPS perangkat terlalu rendah (±${Math.round(location.accuracyMeters)} m, batas maksimal ±${geofence.maxAccuracyMeters} m). Pastikan GPS berakurasi tinggi aktif.`,
    };
  }

  const distance = computedDistance!;
  if (distance > geofence.radiusMeters) {
    return {
      ok: false,
      reason: 'outside_campus',
      distanceMeters: distance,
      radiusMeters: geofence.radiusMeters,
      message: `Perangkat berada di luar area ${geofence.schoolName} (${formatDistanceMeters(distance)} dari titik kampus, batas radius ${geofence.radiusMeters} m).`,
    };
  }

  return {
    ok: true,
    distanceMeters: distance,
    radiusMeters: geofence.radiusMeters,
    message: `Lokasi perangkat terverifikasi di dalam area ${geofence.schoolName} (${formatDistanceMeters(distance)} dari pusat kampus).`,
  };
}
