import mongoose, { ClientSession } from 'mongoose';
import { env } from '../config/env';
import { logger } from './logger';

mongoose.set('strictQuery', true);

export async function connectDb(url = env.MONGO_URL) {
  await mongoose.connect(url, { serverSelectionTimeoutMS: 15000 });
  logger.info({ db: mongoose.connection.name }, 'mongo connected');
}

/**
 * Run `fn` inside a MongoDB multi-document transaction.
 * `withTransaction` retries on TransientTransactionError (write conflicts),
 * which is exactly what makes concurrent bookings safe.
 */
export async function inTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}
