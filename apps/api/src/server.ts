import http from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { parse as parseCookie } from 'cookie';
import { env } from './config/env';
import { connectDb } from './lib/db';
import { logger } from './lib/logger';
import { createRedis } from './lib/redis';
import { setEmitter } from './lib/realtime';
import { COOKIE, verifyAccess } from './lib/tokens';
import { User } from './models';
import { createApp } from './app';

async function main() {
  await connectDb();
  const app = createApp();
  const server = http.createServer(app);

  /**
   * Socket.io with the Redis adapter, so the worker process (and any
   * additional API replicas) can broadcast to the same rooms.
   */
  const pub = createRedis();
  const sub = pub.duplicate();
  const io = new Server(server, {
    path: '/socket.io',
    cors: { origin: env.WEB_ORIGIN.split(','), credentials: true },
    adapter: createAdapter(pub, sub),
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
      const token = (socket.handshake.auth?.token as string | undefined) ?? cookies[COOKIE.access];
      const claims = token ? verifyAccess(token) : null;
      if (!claims) return next(new Error('unauthorized'));
      const user = await User.findById(claims.sub).select('memberships isSuperAdmin status').lean();
      if (!user || user.status !== 'active') return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.labs = user.memberships.map((m) => String(m.lab));
      socket.data.superAdmin = user.isSuperAdmin;
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    // The client tells us which lab it is looking at; only join labs you belong to.
    socket.on('lab:join', (labId: string) => {
      if (typeof labId !== 'string') return;
      if (!socket.data.superAdmin && !socket.data.labs.includes(labId)) return;
      for (const room of socket.rooms) if (room.startsWith('lab:')) socket.leave(room);
      socket.join(`lab:${labId}`);
    });
  });
  setEmitter(io);

  server.listen(env.PORT, () => logger.info(`labo api listening on :${env.PORT}`));

  const shutdown = (sig: string) => {
    logger.info(`${sig} received, shutting down`);
    io.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});
