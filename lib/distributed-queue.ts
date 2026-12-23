import { createHash, randomUUID } from "node:crypto";
import { getServerEnv } from "@/lib/env";

export type QueueStatus =
  | { type: "queued"; position: number }
  | { type: "dequeued"; position: 0 };

export class QueueOverloadedError extends Error {
  readonly code = "QUEUE_OVERLOADED";
  constructor() {
    super("Modi is busy right now. Your question could not enter the queue; please try again shortly.");
    this.name = "QueueOverloadedError";
  }
}

export class QueueWaitTimeoutError extends Error {
  readonly code = "QUEUE_WAIT_TIMEOUT";
  constructor() {
    super("Modi has reached temporary free capacity for the moment—your question is saved, please try again shortly.");
    this.name = "QueueWaitTimeoutError";
  }
}

export type QueueLease = {
  requestId: string;
  renew: () => Promise<void>;
  release: (status?: "completed" | "failed" | "capacity_exhausted" | "cancelled") => Promise<void>;
};

const SYSTEM_KEY_PREFIX = "modi:v1";
const QUEUE_KEY = `${SYSTEM_KEY_PREFIX}:queue`;
const ACTIVE_KEY = `${SYSTEM_KEY_PREFIX}:active`;
const SEQUENCE_KEY = `${SYSTEM_KEY_PREFIX}:queue-sequence`;
const RATE_KEY = `${SYSTEM_KEY_PREFIX}:queue-rate`;
const REDIS_TIMEOUT_MS = 4_000;

type RedisResult<T> = { result?: T; error?: string };

function redisCredentials(): { url: string; token: string } | null {
  const env = getServerEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) return null;
  return { url: env.UPSTASH_REDIS_REST_URL.replace(/\/$/, ""), token: env.UPSTASH_REDIS_REST_TOKEN };
}

async function redisEval<T>(script: string, keys: string[], args: Array<string | number>): Promise<T> {
  const credentials = redisCredentials();
  if (!credentials) throw new Error("Upstash Redis is not configured.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const response = await fetch(credentials.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["EVAL", script, keys.length, ...keys, ...args]),
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Redis REST returned HTTP ${response.status}.`);
    const payload = await response.json() as RedisResult<T>;
    if (payload.error) throw new Error(`Redis command failed: ${payload.error}`);
    if (payload.result === undefined) throw new Error("Redis did not return a command result.");
    return payload.result;
  } finally {
    clearTimeout(timer);
  }
}

function abortError(): DOMException { return new DOMException("Request aborted", "AbortError"); }
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// Local fallback is intentionally isolate-local and is not a cross-instance Vercel coordinator.
type MemoryTicket = { id: string; score: number };
const memoryQueue: MemoryTicket[] = [];
const memoryActive = new Map<string, number>();
const memoryStarts: number[] = [];
const memoryStudents = new Map<string, Map<string, number>>();
const memoryBudget = new Map<string, number>();
let memoryGeminiSequence = 0;

function telemetry(event: string, fields: Record<string, string | number | boolean | undefined>) {
  console.info(JSON.stringify({
    component: "modi_queue",
    event,
    at: new Date().toISOString(),
    queueBackend: redisCredentials() ? "upstash_redis" : "memory_isolate",
    ...fields
  }));
}

/**
 * One active stream per student. Redis sorted-set operations are atomic.
 * Without Redis, the fallback only protects concurrent requests within a single Node.js isolate.
 */
export async function acquireStudentSlot(
  ownerId: string,
  requestId: string = randomUUID()
): Promise<{ release: () => Promise<void>; renew: () => Promise<void> } | null> {
  const env = getServerEnv();
  const ownerHash = createHash("sha256").update(ownerId).digest("hex").slice(0, 32);
  const key = `${SYSTEM_KEY_PREFIX}:student:${ownerHash}`;
  const limit = env.MODI_STUDENT_ACTIVE_LIMIT;
  const leaseMs = env.MODI_STUDENT_LEASE_MS;

  if (redisCredentials()) {
    const acquireScript = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if redis.call('ZSCORE', KEYS[1], ARGV[2]) then return 1 end
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
redis.call('ZADD', KEYS[1], tonumber(ARGV[1]) + tonumber(ARGV[4]), ARGV[2])
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[4]) + 30000)
return 1
`;
    const acquired = await redisEval<number>(acquireScript, [key], [Date.now(), requestId, limit, leaseMs]);
    if (acquired !== 1) return null;
    const renewScript = `
if redis.call('ZSCORE', KEYS[1], ARGV[1]) then
  redis.call('ZADD', KEYS[1], tonumber(ARGV[2]) + tonumber(ARGV[3]), ARGV[1])
  redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[3]) + 30000)
  return 1
end
return 0
`;
    const releaseScript = `return redis.call('ZREM', KEYS[1], ARGV[1])`;
    return {
      renew: async () => { await redisEval<number>(renewScript, [key], [requestId, Date.now(), leaseMs]); },
      release: async () => { await redisEval<number>(releaseScript, [key], [requestId]); }
    };
  }

  const now = Date.now();
  const leases = memoryStudents.get(ownerId) ?? new Map<string, number>();
  for (const [id, expiresAt] of leases) if (expiresAt <= now) leases.delete(id);
  if (leases.size >= limit) return null;
  leases.set(requestId, now + leaseMs);
  memoryStudents.set(ownerId, leases);
  return {
    renew: async () => {
      const current = memoryStudents.get(ownerId);
      if (current?.has(requestId)) current.set(requestId, Date.now() + leaseMs);
    },
    release: async () => {
      const current = memoryStudents.get(ownerId);
      current?.delete(requestId);
      if (current?.size === 0) memoryStudents.delete(ownerId);
    }
  };
}

// FIFO tickets use a timestamp plus an atomic Redis sequence to break same-millisecond ties.
const CLAIM_QUEUE_SCRIPT = `
local now = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', (now - tonumber(ARGV[5])) * 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[4], '-inf', now - 1000)
if not redis.call('ZSCORE', KEYS[1], ARGV[2]) then
  local sequence = redis.call('INCR', KEYS[3])
  local score = (now * 1000) + sequence
  redis.call('ZADD', KEYS[1], 'NX', score, ARGV[2])
end
local rank = redis.call('ZRANK', KEYS[1], ARGV[2])
if not rank then return {-1, 0, 0} end
local active = redis.call('ZCARD', KEYS[2])
local starts = redis.call('ZCARD', KEYS[4])
if rank == 0 and active < tonumber(ARGV[3]) then
  if starts < tonumber(ARGV[6]) then
    redis.call('ZREM', KEYS[1], ARGV[2])
    redis.call('ZADD', KEYS[2], now + tonumber(ARGV[4]), ARGV[2])
    redis.call('ZADD', KEYS[4], now, ARGV[2])
    redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[4]) + 30000)
    redis.call('PEXPIRE', KEYS[4], 3000)
    return {1, 0, 0}
  end
  local oldest = redis.call('ZRANGE', KEYS[4], 0, 0, 'WITHSCORES')
  local waitMs = 50
  if oldest[2] then waitMs = math.max(50, tonumber(oldest[2]) + 1000 - now) end
  return {0, 1, waitMs}
end
return {0, rank + 1, 50}
`;
const RENEW_QUEUE_SCRIPT = `
if redis.call('ZSCORE', KEYS[1], ARGV[1]) then
  redis.call('ZADD', KEYS[1], tonumber(ARGV[2]) + tonumber(ARGV[3]), ARGV[1])
  redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[3]) + 30000)
  return 1
end
return 0
`;
const RELEASE_QUEUE_SCRIPT = `redis.call('ZREM', KEYS[1], ARGV[1]); redis.call('ZREM', KEYS[2], ARGV[1]); return 1`;

export async function acquireDistributedQueueSlot(
  ownerId: string,
  requestId: string,
  onStatus?: (status: QueueStatus) => void | Promise<void>,
  signal?: AbortSignal
): Promise<QueueLease> {
  const env = getServerEnv();
  const startedAt = Date.now();
  const concurrency = env.MODI_QUEUE_GLOBAL_CONCURRENCY;
  const leaseMs = env.MODI_QUEUE_LEASE_MS;
  const maxTickets = env.MODI_QUEUE_MAX_TICKETS;
  let lastPosition = -1;

  if (redisCredentials()) {
    const queuedCount = await redisEval<number>(`return redis.call('ZCARD', KEYS[1])`, [QUEUE_KEY], []);
    if (queuedCount >= maxTickets) throw new QueueOverloadedError();
    let admitted = false;
    try {
      while (Date.now() - startedAt < env.MODI_QUEUE_MAX_WAIT_MS) {
        if (signal?.aborted) throw abortError();
        const [claimed, position, requestedWaitMs] = await redisEval<[number, number, number]>(
          CLAIM_QUEUE_SCRIPT,
          [QUEUE_KEY, ACTIVE_KEY, SEQUENCE_KEY, RATE_KEY],
          [Date.now(), requestId, concurrency, leaseMs, env.MODI_QUEUE_MAX_WAIT_MS + 30_000, env.MODI_QUEUE_GLOBAL_RPS]
        );
        if (claimed === 1) {
          admitted = true;
          await onStatus?.({ type: "dequeued", position: 0 });
          telemetry("queue_dequeued", { userHash: createHash("sha256").update(ownerId).digest("hex").slice(0, 8), waitMs: Date.now() - startedAt, globalRpsLimit: env.MODI_QUEUE_GLOBAL_RPS });
          break;
        }
        if (position !== lastPosition) {
          lastPosition = position;
          await onStatus?.({ type: "queued", position });
        }
        const waitMs = requestedWaitMs > 0 ? Math.min(env.MODI_QUEUE_POLL_MS, requestedWaitMs) : env.MODI_QUEUE_POLL_MS;
        await sleep(Math.max(50, waitMs) + Math.floor(Math.random() * 40), signal);
      }
      if (!admitted) throw new QueueWaitTimeoutError();
    } catch (error) {
      await redisEval<number>(RELEASE_QUEUE_SCRIPT, [QUEUE_KEY, ACTIVE_KEY], [requestId]).catch(() => undefined);
      throw error;
    }

    return {
      requestId,
      renew: async () => { await redisEval<number>(RENEW_QUEUE_SCRIPT, [ACTIVE_KEY], [requestId, Date.now(), leaseMs]); },
      release: async () => { await redisEval<number>(RELEASE_QUEUE_SCRIPT, [QUEUE_KEY, ACTIVE_KEY], [requestId]); }
    };
  }

  if (memoryQueue.length >= maxTickets) throw new QueueOverloadedError();
  memoryQueue.push({ id: requestId, score: Date.now() });
  let admitted = false;
  try {
    while (Date.now() - startedAt < env.MODI_QUEUE_MAX_WAIT_MS) {
      if (signal?.aborted) throw abortError();
      const ordered = memoryQueue.slice().sort((a, b) => a.score - b.score || a.id.localeCompare(b.id));
      const index = ordered.findIndex((ticket) => ticket.id === requestId);
      if (index < 0) throw new Error("Queue ticket was lost in the local queue.");
      const position = index + 1;
      if (position !== lastPosition) {
        lastPosition = position;
        await onStatus?.({ type: "queued", position });
      }
      const now = Date.now();
      for (const [id, expiresAt] of memoryActive) if (expiresAt <= now) memoryActive.delete(id);
      while (memoryStarts.length && memoryStarts[0] <= now - 1_000) memoryStarts.shift();
      if (index === 0 && memoryActive.size < concurrency && memoryStarts.length < env.MODI_QUEUE_GLOBAL_RPS) {
        const ticketIndex = memoryQueue.findIndex((ticket) => ticket.id === requestId);
        if (ticketIndex >= 0) memoryQueue.splice(ticketIndex, 1);
        memoryStarts.push(now);
        memoryActive.set(requestId, now + leaseMs);
        admitted = true;
        await onStatus?.({ type: "dequeued", position: 0 });
        break;
      }
      const rateWait = memoryStarts.length >= env.MODI_QUEUE_GLOBAL_RPS
        ? Math.max(50, memoryStarts[0] + 1_000 - now)
        : env.MODI_QUEUE_POLL_MS;
      await sleep(Math.max(50, Math.min(env.MODI_QUEUE_POLL_MS, rateWait)) + Math.floor(Math.random() * 40), signal);
    }
    if (!admitted) throw new QueueWaitTimeoutError();
  } catch (error) {
    const ticketIndex = memoryQueue.findIndex((ticket) => ticket.id === requestId);
    if (ticketIndex >= 0) memoryQueue.splice(ticketIndex, 1);
    throw error;
  }

  return {
    requestId,
    renew: async () => { if (memoryActive.has(requestId)) memoryActive.set(requestId, Date.now() + leaseMs); },
    release: async () => { memoryActive.delete(requestId); }
  };
}


/** Atomically selects the next Gemini key across Vercel instances when Upstash is configured. */
export async function reserveGeminiKeyIndex(keyCount: number): Promise<number> {
  if (!Number.isInteger(keyCount) || keyCount < 1) throw new Error("Gemini key count must be a positive integer.");
  if (keyCount === 1) return 0;
  if (redisCredentials()) {
    const sequence = await redisEval<number>("return redis.call('INCR', KEYS[1])", [`${SYSTEM_KEY_PREFIX}:gemini:key-sequence`], []);
    return (sequence - 1) % keyCount;
  }
  const sequence = memoryGeminiSequence;
  memoryGeminiSequence += 1;
  return sequence % keyCount;
}

/** Conservative Groq Free-plan request reservation, tracked per model and organization. */
export async function reserveGroqBudget(modelId: string): Promise<boolean> {
  const env = getServerEnv();
  const now = new Date();
  const safeModel = createHash("sha256").update(modelId).digest("hex").slice(0, 16);
  const minuteKey = `${SYSTEM_KEY_PREFIX}:groq:${safeModel}:minute:${now.toISOString().slice(0, 16)}`;
  const dayKey = `${SYSTEM_KEY_PREFIX}:groq:${safeModel}:day:${now.toISOString().slice(0, 10)}`;
  const daySeconds = Math.max(1, Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 1000));
  const script = `
local minuteCount = tonumber(redis.call('GET', KEYS[1]) or '0')
local dayCount = tonumber(redis.call('GET', KEYS[2]) or '0')
if minuteCount >= tonumber(ARGV[1]) or dayCount >= tonumber(ARGV[2]) then return 0 end
minuteCount = redis.call('INCR', KEYS[1])
dayCount = redis.call('INCR', KEYS[2])
if minuteCount == 1 then redis.call('EXPIRE', KEYS[1], 60) end
if dayCount == 1 then redis.call('EXPIRE', KEYS[2], ARGV[3]) end
return 1
`;
  if (redisCredentials()) {
    return (await redisEval<number>(script, [minuteKey, dayKey], [env.GROQ_FREE_RPM_LIMIT, env.GROQ_FREE_RPD_LIMIT, daySeconds])) === 1;
  }
  const minuteMemoryKey = `${minuteKey}:${Math.floor(Date.now() / 60_000)}`;
  const dayMemoryKey = `${dayKey}:${now.toISOString().slice(0, 10)}`;
  const minuteCount = (memoryBudget.get(minuteMemoryKey) ?? 0) + 1;
  const dayCount = (memoryBudget.get(dayMemoryKey) ?? 0) + 1;
  if (minuteCount > env.GROQ_FREE_RPM_LIMIT || dayCount > env.GROQ_FREE_RPD_LIMIT) return false;
  memoryBudget.set(minuteMemoryKey, minuteCount);
  memoryBudget.set(dayMemoryKey, dayCount);
  return true;
}

/** Reserve OpenRouter's conservative free-tier request budget; no Appwrite writes occur per token. */
export async function reserveOpenRouterBudget(): Promise<boolean> {
  const env = getServerEnv();
  const now = new Date();
  const minuteKey = `${SYSTEM_KEY_PREFIX}:openrouter:minute:${now.toISOString().slice(0, 16)}`;
  const dayKey = `${SYSTEM_KEY_PREFIX}:openrouter:day:${now.toISOString().slice(0, 10)}`;
  const daySeconds = Math.max(1, Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 1000));
  const script = `
local minuteCount = tonumber(redis.call('GET', KEYS[1]) or '0')
local dayCount = tonumber(redis.call('GET', KEYS[2]) or '0')
if minuteCount >= tonumber(ARGV[1]) or dayCount >= tonumber(ARGV[2]) then return 0 end
minuteCount = redis.call('INCR', KEYS[1])
dayCount = redis.call('INCR', KEYS[2])
if minuteCount == 1 then redis.call('EXPIRE', KEYS[1], 60) end
if dayCount == 1 then redis.call('EXPIRE', KEYS[2], ARGV[3]) end
return 1
`;
  if (redisCredentials()) {
    return (await redisEval<number>(script, [minuteKey, dayKey], [env.OPENROUTER_FREE_RPM_LIMIT, env.OPENROUTER_FREE_RPD_LIMIT, daySeconds])) === 1;
  }
  const minuteMemoryKey = `${minuteKey}:${Math.floor(Date.now() / 60_000)}`;
  const dayMemoryKey = `${dayKey}:${now.toISOString().slice(0, 10)}`;
  const minuteCount = (memoryBudget.get(minuteMemoryKey) ?? 0) + 1;
  const dayCount = (memoryBudget.get(dayMemoryKey) ?? 0) + 1;
  if (minuteCount > env.OPENROUTER_FREE_RPM_LIMIT || dayCount > env.OPENROUTER_FREE_RPD_LIMIT) return false;
  memoryBudget.set(minuteMemoryKey, minuteCount);
  memoryBudget.set(dayMemoryKey, dayCount);
  return true;
}

export function logQueueTelemetry(event: string, fields: Record<string, string | number | boolean | undefined>) {
  telemetry(event, fields);
}

export function createQueueRequestId(): string {
  return randomUUID().replaceAll("-", "");
}
