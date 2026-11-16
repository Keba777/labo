import express, { Router } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { env } from './config/env';
import { logger } from './lib/logger';
import { authenticate } from './middleware/auth';
import { requireCsrfHeader, sanitizeBody } from './middleware/security';
import { errorHandler, notFoundHandler } from './middleware/error';
import { authRouter } from './modules/auth.routes';
import { usersRouter } from './modules/users.routes';
import { labsRouter, locationsRouter } from './modules/labs.routes';
import { bookingsRouter, equipmentRouter } from './modules/equipment.routes';
import { certificationsRouter } from './modules/training.routes';
import { inventoryRouter } from './modules/inventory.routes';
import { samplesRouter } from './modules/samples.routes';
import { incidentsRouter, maintenanceRouter } from './modules/ops.routes';
import { projectsRouter } from './modules/projects.routes';
import { auditRouter, notificationsRouter, scanRouter, searchRouter } from './modules/misc.routes';
import { dashboardRouter, reportsRouter } from './modules/reports.routes';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind nginx

  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string) || randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
    }),
  );
  app.use(sanitizeBody);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'up' : 'down', uptime: Math.round(process.uptime()) });
  });

  const api = Router();
  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: env.NODE_ENV === 'test' ? 100_000 : 600,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Slow down a little' } }),
    }),
  );
  api.use(requireCsrfHeader);
  api.use('/auth', authRouter);

  // Everything below requires a signed-in user.
  api.use(authenticate);
  api.use('/users', usersRouter);
  api.use('/labs', labsRouter);
  api.use('/locations', locationsRouter);
  api.use('/equipment', equipmentRouter);
  api.use('/bookings', bookingsRouter);
  api.use('/certifications', certificationsRouter);
  api.use('/inventory', inventoryRouter);
  api.use('/samples', samplesRouter);
  api.use('/projects', projectsRouter);
  api.use('/maintenance', maintenanceRouter);
  api.use('/incidents', incidentsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/audit', auditRouter);
  api.use('/search', searchRouter);
  api.use('/scan', scanRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/reports', reportsRouter);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
