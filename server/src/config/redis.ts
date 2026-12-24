import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";

export interface RedisMatchEnvelope {
  originInstanceId: string;
  matchId: string;
  sequence: number | null;
  payload: Record<string, unknown>;
}

const INSTANCE_ID = randomUUID();
const CHANNEL_PREFIX = "krikbuzz:match:";

let cmdClient: Redis | null = null;
let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let initialized = false;
let matchEventHandler: ((envelope: RedisMatchEnvelope) => void) | null = null;
export type RedisSubscribeStatus = "subscribed" | "unavailable" | "failed";

const subscribedChannels = new Set<string>();
const pendingSubscriptions = new Map<string, Promise<RedisSubscribeStatus>>();
const lastPublishedSeqByMatch = new Map<string, number>();

const redisMetrics = {
  publishAttempts: 0,
  publishSuccesses: 0,
  publishFailures: 0,
  publishSkippedUnavailable: 0,
  subscribeFailures: 0,
  lastPublishError: null as string | null,
  lastPublishErrorAt: null as string | null,
  lastSubscribeError: null as string | null,
  lastSubscribeErrorAt: null as string | null,
};

export function getRedisMetrics() {
  return {
    configured: isRedisConfigured(),
    ready: isRedisReady(),
    subscribedChannels: subscribedChannels.size,
    trackedMatches: lastPublishedSeqByMatch.size,
    ...redisMetrics,
  };
}

export function getInstanceId(): string {
  return INSTANCE_ID;
}

export function isRedisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL?.trim());
}

export function isRedisReady(): boolean {
  return Boolean(
    cmdClient &&
      cmdClient.status === "ready" &&
      pubClient &&
      pubClient.status === "ready" &&
      subClient &&
      subClient.status === "ready",
  );
}

export function initRedis(
  onMatchEvent?: (envelope: RedisMatchEnvelope) => void,
): void {
  if (onMatchEvent) {
    matchEventHandler = onMatchEvent;
  }
  if (initialized) return;

  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    initialized = true;
    return;
  }

  initialized = true;
  const options = {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: false,
  };

  cmdClient = new Redis(url, options);
  pubClient = new Redis(url, options);
  subClient = new Redis(url, options);

  const attachErrorLog = (label: string, client: Redis) => {
    client.on("error", (err: Error) => {
      console.warn(`[Redis:${label}] ${err.message}`);
    });
  };

  attachErrorLog("cmd", cmdClient);
  attachErrorLog("pub", pubClient);
  attachErrorLog("sub", subClient);

  // Re-subscribe all active match channels automatically after a Redis reconnect/restart
  subClient.on("ready", () => {
    if (subscribedChannels.size === 0 || !subClient) return;
    const channels = Array.from(subscribedChannels);
    void subClient.subscribe(...channels).catch((err) => {
      console.warn("[Redis:sub] Failed to resubscribe:", err instanceof Error ? err.message : err);
    });
  });

  subClient.on("message", (channel: string, rawMessage: string) => {
    if (!channel.startsWith(CHANNEL_PREFIX) || !matchEventHandler) return;
    try {
      const envelope = JSON.parse(rawMessage) as RedisMatchEnvelope;
      // Ignore messages originated by this same process (already delivered locally)
      if (envelope.originInstanceId === INSTANCE_ID) return;
      matchEventHandler(envelope);
    } catch {
      // Ignore malformed pub/sub frames
    }
  });

  console.log("Redis pub/sub & distributed rate limiter initialized.");
}

export async function subscribeMatchChannel(
  matchId: string,
): Promise<RedisSubscribeStatus> {
  if (!isRedisConfigured() || !subClient) return "unavailable";
  const channel = `${CHANNEL_PREFIX}${matchId}`;
  if (subscribedChannels.has(channel)) return "subscribed";

  const inFlight = pendingSubscriptions.get(channel);
  if (inFlight) {
    return inFlight;
  }

  if (subClient.status !== "ready") {
    console.warn(
      `[Redis:sub] Client not ready (${subClient.status}) while subscribing to ${channel}.`,
    );
    return "unavailable";
  }

  const subPromise: Promise<RedisSubscribeStatus> = (async () => {
    try {
      await subClient.subscribe(channel);
      subscribedChannels.add(channel);
      return "subscribed";
    } catch (err) {
      subscribedChannels.delete(channel);
      redisMetrics.subscribeFailures += 1;
      const msg = err instanceof Error ? err.message : String(err);
      redisMetrics.lastSubscribeError = msg;
      redisMetrics.lastSubscribeErrorAt = new Date().toISOString();
      console.warn(`[Redis:sub] Failed to subscribe to ${channel}: ${msg}`);
      return "failed";
    } finally {
      pendingSubscriptions.delete(channel);
    }
  })();

  pendingSubscriptions.set(channel, subPromise);
  return subPromise;
}

export async function unsubscribeMatchChannel(matchId: string): Promise<void> {
  if (!subClient) return;
  const channel = `${CHANNEL_PREFIX}${matchId}`;
  if (!subscribedChannels.has(channel)) return;
  subscribedChannels.delete(channel);
  try {
    await subClient.unsubscribe(channel);
  } catch {
    // Best-effort cleanup
  }
}

export function publishMatchEvent(
  matchId: string,
  payload: Record<string, unknown>,
  sequence: number | null,
): void {
  if (!isRedisConfigured()) return;

  if (!pubClient || pubClient.status !== "ready") {
    redisMetrics.publishSkippedUnavailable += 1;
    console.warn(
      `[Redis:pub] Unavailable while publishing match=${matchId} seq=${sequence ?? "none"} (local broadcast already delivered).`,
    );
    return;
  }

  redisMetrics.publishAttempts += 1;
  const envelope: RedisMatchEnvelope = {
    originInstanceId: INSTANCE_ID,
    matchId,
    sequence,
    payload,
  };

  void pubClient
    .publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(envelope))
    .then(() => {
      redisMetrics.publishSuccesses += 1;
      if (sequence !== null) {
        const prev = lastPublishedSeqByMatch.get(matchId) ?? 0;
        if (sequence > prev) {
          lastPublishedSeqByMatch.set(matchId, sequence);
        }
      }
    })
    .catch((err: unknown) => {
      redisMetrics.publishFailures += 1;
      const msg = err instanceof Error ? err.message : String(err);
      redisMetrics.lastPublishError = msg;
      redisMetrics.lastPublishErrorAt = new Date().toISOString();
      console.warn(
        `[Redis:pub] Failed to publish match=${matchId} seq=${sequence ?? "none"}: ${msg}`,
      );
    });
}

// Atomic fixed-window rate limiter Lua script: INCR + conditional PEXPIRE + PTTL in a single step
const RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

/**
 * Distributed atomic fixed-window chat rate limiter using a Redis Lua script.
 * Returns null if Redis is unavailable so caller can gracefully fall back to in-memory.
 */
export async function checkRedisChatRateLimit(
  userId: string,
  matchKey: string,
  maxMessages: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
  if (!cmdClient || cmdClient.status !== "ready") return null;

  const key = `krikbuzz:rl:chat:${matchKey}:${userId}`;
  try {
    const result = (await cmdClient.eval(
      RATE_LIMIT_LUA,
      1,
      key,
      String(windowMs),
    )) as [number, number];

    const count = Number(result[0]);
    const ttlMs = Number(result[1]);

    if (count > maxMessages) {
      const retryAfterSeconds = Math.max(1, Math.ceil(Math.max(ttlMs, 1000) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return null;
  }
}

const RENEW_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
return 0
`;

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

/**
 * Acquires a distributed leader lease with expiry (NX + PX).
 * Returns true in single-instance mode when Redis is not configured.
 */
export async function acquireDistributedLock(
  lockKey: string,
  ttlMs: number,
): Promise<boolean> {
  if (!cmdClient || cmdClient.status !== "ready") return true;
  try {
    const res = await cmdClient.set(lockKey, INSTANCE_ID, "PX", ttlMs, "NX");
    return res === "OK";
  } catch {
    return true;
  }
}

/**
 * Atomically renews a lease ONLY if this instance still owns it.
 */
export async function renewDistributedLock(
  lockKey: string,
  ttlMs: number,
): Promise<boolean> {
  if (!cmdClient || cmdClient.status !== "ready") return true;
  try {
    const res = await cmdClient.eval(
      RENEW_LOCK_LUA,
      1,
      lockKey,
      INSTANCE_ID,
      String(ttlMs),
    );
    return Number(res) === 1;
  } catch {
    return true;
  }
}

/**
 * Atomically releases a lease ONLY if this instance owns it.
 */
export async function releaseDistributedLock(lockKey: string): Promise<void> {
  if (!cmdClient || cmdClient.status !== "ready") return;
  try {
    await cmdClient.eval(RELEASE_LOCK_LUA, 1, lockKey, INSTANCE_ID);
  } catch {
    // Lease will expire naturally via TTL
  }
}

export async function closeRedisConnections(): Promise<void> {
  const clients = [cmdClient, pubClient, subClient].filter(Boolean) as Redis[];
  cmdClient = null;
  pubClient = null;
  subClient = null;
  subscribedChannels.clear();
  initialized = false;
  await Promise.allSettled(clients.map((c) => c.quit()));
}
