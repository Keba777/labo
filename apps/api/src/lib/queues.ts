import { Queue } from 'bullmq';
import { createRedis } from './redis';
import { logger } from './logger';
import { env } from '../config/env';

export interface EmailJob {
  to: string;
  subject: string;
  heading: string;
  body: string;
  cta?: { label: string; url: string };
}

let emailQueue: Queue<EmailJob> | null = null;

function queue() {
  if (env.NODE_ENV === 'test') return null;
  if (!emailQueue) emailQueue = new Queue<EmailJob>('email', { connection: createRedis() });
  return emailQueue;
}

/** Fire-and-forget: email is sent by the worker, never inside the request. */
export function enqueueEmail(job: EmailJob) {
  const q = queue();
  if (!q) return;
  q.add('send', job, { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 500 }).catch((err) =>
    logger.error({ err }, 'failed to enqueue email'),
  );
}
