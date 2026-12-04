import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { issueSessionToken, revokeSessionToken, verifySessionToken } from './src/server/auth';
import { SchoolStore } from './src/server/store';
import { getTodayWitaDate } from './src/shared/qrAttendance';
import type {
  AttendanceMethod,
  AttendanceStatus,
  CampusGeofenceConfig,
  DeviceGpsLocation,
  PublicUser,
  StudentFormInput,
  SyncMode,
  Tingkat,
  UserFormInput,
} from './src/shared/types';

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  authToken?: string;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const store = new SchoolStore();

  app.use(express.json({ limit: '25mb' }));

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ ok: false, message: 'Sesi login diperlukan untuk mengakses data.' });
      return;
    }

    const decoded = verifySessionToken(token);
    if (!decoded) {
      res.status(401).json({ ok: false, message: 'Sesi login tidak valid atau telah kedaluwarsa.' });
      return;
    }

    const user = store.getUserById(decoded.sub);
    if (!user || user.status !== 'Aktif') {
      res.status(401).json({ ok: false, message: 'Akun tidak ditemukan atau berstatus Nonaktif.' });
      return;
    }

    req.authUser = user;
    req.authToken = token;
    next();
  };

  const requireSuperAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || req.authUser.role !== 'SUPER_ADMIN') {
      res.status(403).json({
        ok: false,
        message: 'Akses ditolak. Fitur ini hanya tersedia untuk akun Super Admin.',
      });
      return;
    }
    next();
  };

  // --- Public Authentication Routes ---
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      needsBootstrap: store.needsBootstrap(),
      todayWitaDate: getTodayWitaDate(),
      schoolName: 'MAN 2 Kota Makassar',
    });
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const body = req.body as {
      password?: string;
      namaLengkap?: string;
      email?: string;
    };
    const result = store.bootstrapSuperAdmin({
      password: body.password ?? '',
      namaLengkap: body.namaLengkap,
      email: body.email,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }

    const token = issueSessionToken(result.user);
    res.status(201).json({
      ok: true,
      token,
      user: result.user,
      todayWitaDate: getTodayWitaDate(),
      geofence: store.getGeofence(),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { username?: string; password?: string };
    const result = store.authenticateUser(body.username ?? '', body.password ?? '');
    if (!result.ok) {
      res.status(401).json(result);
      return;
    }
    const token = issueSessionToken(result.user);
    res.json({
      ok: true,
      token,
      user: result.user,
      todayWitaDate: getTodayWitaDate(),
      geofence: store.getGeofence(),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authToken) {
      revokeSessionToken(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      ok: true,
      user: req.authUser,
      todayWitaDate: getTodayWitaDate(),
      geofence: store.getGeofence(),
    });
  });

  // Server-Sent Events for real-time dashboard & QR attendance updates (authenticated via Bearer header)
  app.get('/api/events', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(
      `data: ${JSON.stringify({ type: 'connected', version: store.getState(undefined, req.authUser).version })}\n\n`
    );

    const unsubscribe = store.subscribe((event) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // --- Protected Application Data Routes ---
  app.get('/api/state', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const todayWita = getTodayWitaDate();
    const dateParam =
      user.role === 'CLASS_ADMIN'
        ? todayWita
        : typeof req.query.date === 'string'
          ? req.query.date
          : todayWita;
    res.json({
      ...store.getState(dateParam, user),
      todayWitaDate: todayWita,
    });
  });

  app.post('/api/students', requireAuth, requireSuperAdmin, (req, res) => {
    const body = req.body as StudentFormInput;
    const result = store.addStudent(body);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.status(201).json(result);
  });

  app.put('/api/students/:nis', requireAuth, requireSuperAdmin, (req, res) => {
    const targetNis = decodeURIComponent(req.params.nis);
    const body = req.body as StudentFormInput;
    const result = store.updateStudent(targetNis, body);
    if (!result.ok) {
      res.status(result.notFound ? 404 : 400).json(result);
      return;
    }
    res.json(result);
  });

  app.delete('/api/students/:nis', requireAuth, requireSuperAdmin, (req, res) => {
    const targetNis = decodeURIComponent(req.params.nis);
    const deleted = store.deleteStudent(targetNis);
    if (!deleted) {
      res.status(404).json({ ok: false, message: 'Siswa tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/attendance/scan', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      payload?: string;
      expectedRombel?: string;
      strictClassMatch?: boolean;
      date?: string;
      status?: AttendanceStatus;
      method?: AttendanceMethod;
      note?: string;
      location?: DeviceGpsLocation;
    };

    if (!body.payload || !body.payload.trim()) {
      res.status(400).json({
        ok: false,
        kind: 'error',
        message: 'Payload QR atau NIS tidak boleh kosong.',
      });
      return;
    }

    const result = store.recordAttendanceScan(
      {
        payload: body.payload,
        expectedRombel: body.expectedRombel,
        strictClassMatch: body.strictClassMatch,
        date: body.date,
        status: body.status,
        method: body.method,
        note: body.note,
        location: body.location,
      },
      req.authUser
    );

    if (!result.ok) {
      const status = result.forbidden
        ? 403
        : result.classMismatch
          ? 409
          : 404;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/attendance/monthly', requireAuth, (req: AuthenticatedRequest, res) => {
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const tingkatParam = typeof req.query.tingkat === 'string' ? req.query.tingkat : 'all';
    const rombelParam = typeof req.query.rombel === 'string' ? req.query.rombel : 'all';
    const tingkat: 'all' | Tingkat =
      tingkatParam === '10' || tingkatParam === '11' || tingkatParam === '12'
        ? tingkatParam
        : 'all';

    res.json(
      store.getMonthlyRecap(
        month,
        {
          tingkat,
          rombelAbsen: rombelParam || 'all',
        },
        req.authUser
      )
    );
  });

  app.get('/api/attendance/monthly/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : undefined;
    const tingkatParam = typeof req.query.tingkat === 'string' ? req.query.tingkat : 'all';
    const rombelParam = typeof req.query.rombel === 'string' ? req.query.rombel : 'all';
    const tingkat: 'all' | Tingkat =
      tingkatParam === '10' || tingkatParam === '11' || tingkatParam === '12'
        ? tingkatParam
        : 'all';

    const csv = store.exportMonthlyRecapCsv(
      month,
      {
        tingkat,
        rombelAbsen: rombelParam || 'all',
      },
      req.authUser
    );
    const safeMonth = month || 'bulanan';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Rekap_Absen_MAN2_Makassar_${safeMonth}.csv"`
    );
    res.send(csv);
  });

  app.post('/api/sync/preview', requireAuth, requireSuperAdmin, (req, res) => {
    const body = req.body as {
      csvText?: string;
      useDefaultMaster?: boolean;
      mode?: SyncMode;
    };
    const result = store.previewSync({
      csvText: body.csvText,
      useDefaultMaster: Boolean(body.useDefaultMaster),
      mode: body.mode || 'upsert',
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/sync/apply', requireAuth, requireSuperAdmin, (req, res) => {
    const body = req.body as {
      csvText?: string;
      useDefaultMaster?: boolean;
      sourceName?: string;
      mode?: SyncMode;
    };
    const result = store.applySync({
      csvText: body.csvText,
      useDefaultMaster: Boolean(body.useDefaultMaster),
      sourceName: body.sourceName,
      mode: body.mode || 'upsert',
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/export/csv', requireAuth, requireSuperAdmin, (_req, res) => {
    const csv = store.exportCurrentCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Data_Siswa_MAN_2_Makassar_Sync.csv"');
    res.send(csv);
  });

  // --- Super Admin User Directory Routes ---
  app.get('/api/users', requireAuth, requireSuperAdmin, (_req, res) => {
    res.json(store.listUsers());
  });

  app.post('/api/users', requireAuth, requireSuperAdmin, (req, res) => {
    const body = req.body as UserFormInput;
    const result = store.createUser(body);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.status(201).json(result);
  });

  app.put('/api/users/:id', requireAuth, requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const id = decodeURIComponent(req.params.id);
    const body = req.body as Partial<UserFormInput>;
    const result = store.updateUser(id, body, req.authUser!.id);
    if (!result.ok) {
      res.status(result.notFound ? 404 : 400).json(result);
      return;
    }
    res.json(result);
  });

  app.delete('/api/users/:id', requireAuth, requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const id = decodeURIComponent(req.params.id);
    const result = store.deleteUser(id, req.authUser!.id);
    if (!result.ok) {
      res.status(result.notFound ? 404 : 400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/users/sync-classes', requireAuth, requireSuperAdmin, (_req, res) => {
    res.json({ ok: true, ...store.syncClassUsersAction() });
  });

  app.post('/api/users/bulk-class-password', requireAuth, requireSuperAdmin, (req, res) => {
    const body = req.body as { password?: string; overwriteExisting?: boolean };
    const result = store.bulkSetClassAdminPasswords({
      password: body.password ?? '',
      overwriteExisting: Boolean(body.overwriteExisting),
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // --- Campus GPS Geofence Configuration Routes ---
  app.get('/api/geofence', requireAuth, (_req, res) => {
    res.json({ ok: true, geofence: store.getGeofence() });
  });

  app.put('/api/geofence', requireAuth, requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body as Partial<CampusGeofenceConfig>;
    const result = store.updateGeofence(body, req.authUser?.username);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // --- Super Admin Database Snapshot Backup & Restore Routes (for Google Drive & Local JSON) ---
  app.get('/api/backup/snapshot', requireAuth, requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const backup = store.exportDatabaseBackup(
      req.authUser?.email || req.authUser?.username
    );
    res.json({ ok: true, backup });
  });

  app.post('/api/backup/restore', requireAuth, requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const result = store.restoreDatabaseBackup(
      req.body,
      req.authUser?.username || req.authUser?.email
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({
      ok: true,
      summary: result.envelope.summary,
      version: result.version,
      restoredAt: new Date().toISOString(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MAN 2 Kota Makassar server listening on http://0.0.0.0:${port}`);
  });
}

startServer();

