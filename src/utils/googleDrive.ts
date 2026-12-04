import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { DriveBackupFileMeta, SchoolDatabaseBackupEnvelope } from '../shared/types';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class GoogleDriveAuthExpiredError extends Error {
  constructor(message = 'Sesi akses Google Drive telah berakhir. Silakan masuk ulang dengan Google.') {
    super(message);
    this.name = 'GoogleDriveAuthExpiredError';
  }
}

export function initGoogleDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthNeeded?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
      return;
    }
    if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthNeeded?.();
    }
  });
}

export async function signInWithGoogleForDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Google Drive tidak tersedia dari respons autentikasi.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      user: result.user,
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearInMemoryDriveToken(): void {
  cachedAccessToken = null;
}

export async function disconnectGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

async function parseGoogleDriveError(res: Response): Promise<never> {
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new GoogleDriveAuthExpiredError();
  }
  let detail = `Permintaan Google Drive gagal (HTTP ${res.status}).`;
  try {
    const data = (await res.json()) as {
      error?: { message?: string };
    };
    if (data?.error?.message) {
      detail = `Google Drive: ${data.error.message}`;
    }
  } catch {
    // ignore non-JSON body
  }
  throw new Error(detail);
}

export async function listDriveBackups(
  accessToken: string
): Promise<DriveBackupFileMeta[]> {
  const query = encodeURIComponent(
    "mimeType = 'application/json' and trashed = false"
  );
  const fields = encodeURIComponent(
    'files(id,name,modifiedTime,size,webViewLink)'
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=20&fields=${fields}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseGoogleDriveError(res);
  }

  const data = (await res.json()) as { files?: DriveBackupFileMeta[] };
  return Array.isArray(data.files) ? data.files : [];
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  jsonContent: string
): { body: string; contentType: string } {
  const boundary = `simas_m2m_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  return {
    body,
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

export async function createDriveBackupFile(params: {
  accessToken: string;
  fileName: string;
  envelope: SchoolDatabaseBackupEnvelope;
}): Promise<DriveBackupFileMeta> {
  const metadata = {
    name: params.fileName,
    mimeType: 'application/json',
    description: `Cadangan database SIMAS MAN 2 Kota Makassar (${params.envelope.summary.totalStudents} murid, ${params.envelope.summary.totalAttendance} absensi)`,
  };
  const { body, contentType } = buildMultipartBody(
    metadata,
    JSON.stringify(params.envelope, null, 2)
  );

  const fields = encodeURIComponent('id,name,modifiedTime,size,webViewLink');
  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${fields}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': contentType,
      },
      body,
    }
  );

  if (!res.ok) {
    await parseGoogleDriveError(res);
  }

  return (await res.json()) as DriveBackupFileMeta;
}

export async function updateDriveBackupFile(params: {
  accessToken: string;
  fileId: string;
  fileName: string;
  envelope: SchoolDatabaseBackupEnvelope;
}): Promise<DriveBackupFileMeta> {
  const metadata = {
    name: params.fileName,
    mimeType: 'application/json',
    description: `Cadangan database SIMAS MAN 2 Kota Makassar (${params.envelope.summary.totalStudents} murid, ${params.envelope.summary.totalAttendance} absensi)`,
  };
  const { body, contentType } = buildMultipartBody(
    metadata,
    JSON.stringify(params.envelope, null, 2)
  );

  const fields = encodeURIComponent('id,name,modifiedTime,size,webViewLink');
  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
      params.fileId
    )}?uploadType=multipart&fields=${fields}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': contentType,
      },
      body,
    }
  );

  if (!res.ok) {
    await parseGoogleDriveError(res);
  }

  return (await res.json()) as DriveBackupFileMeta;
}

export async function downloadDriveBackupFile(params: {
  accessToken: string;
  fileId: string;
}): Promise<unknown> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      params.fileId
    )}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseGoogleDriveError(res);
  }

  return await res.json();
}

export async function deleteDriveBackupFile(params: {
  accessToken: string;
  fileId: string;
}): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      params.fileId
    )}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
      },
    }
  );

  if (!res.ok && res.status !== 204) {
    await parseGoogleDriveError(res);
  }
}
