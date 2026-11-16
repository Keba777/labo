import IORedis from 'ioredis';
import { env } from '../config/env';

/** BullMQ requires maxRetriesPerRequest: null on its connections. */
export function createRedis() {
  return new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false });
}
