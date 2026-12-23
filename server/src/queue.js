// Email queue. With REDIS_URL set (local Docker or Upstash) jobs go through
// BullMQ and a worker sends them. Without Redis, jobs are logged to console
// so the Vercel demo and local runs without Docker still work end to end.
let queue = null;
function getQueue() {
  if (queue !== null) return queue;
  if (!process.env.REDIS_URL) { queue = false; return queue; }
  try {
    const { Queue, Worker } = require('bullmq');
    const IORedis = require('ioredis');
    const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
    queue = new Queue('emails', { connection });
    if (!process.env.VERCEL) {
      new Worker('emails', async (job) => {
        console.log('[email worker]', job.name, JSON.stringify(job.data));
        // Plug Resend or Nodemailer here for real sending.
        return { sent: true };
      }, { connection });
    }
  } catch (e) { console.warn('BullMQ unavailable, console queue:', e.message); queue = false; }
  return queue;
}
async function enqueueEmail(name, data) {
  const q = getQueue();
  if (q) { await q.add(name, data); return { queued: true, via: 'bullmq' }; }
  console.log('[email console fallback]', name, JSON.stringify(data));
  return { queued: true, via: 'console' };
}
module.exports = { enqueueEmail };
