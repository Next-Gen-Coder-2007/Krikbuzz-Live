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
const SETTINGS_INVALIDATE_CHANNEL = "krikbuzz:settings:invalidate";
const AUDIO_KEY_PREFIX = "krikbuzz:audio:";
const MATCH_CYCLE_SUFFIX = ":cycle";

let cmdClient: Redis | null = null;
let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let initialized = false;
let matchEventHandler: ((envelope: RedisMatchEnvelope) => void) | null = null;
const settingsInvalidationHandlers = new Set<() => void>();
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

  // Re-subscribe all active match channels & settings invalidation channel after a Redis reconnect
  subClient.on("ready", () => {
    if (!subClient) return;
    const channels = [SETTINGS_INVALIDATE_CHANNEL, ...Array.from(subscribedChannels)];
    void subClient.subscribe(...channels).catch((err) => {
      console.warn("[Redis:sub] Failed to resubscribe:", err instanceof Error ? err.message : err);
    });
  });

  subClient.on("message", (channel: string, rawMessage: string) => {
    if (channel === SETTINGS_INVALIDATE_CHANNEL) {
      try {
        const msg = JSON.parse(rawMessage) as { originInstanceId?: string };
        if (msg.originInstanceId === INSTANCE_ID) return;
        for (const handler of settingsInvalidationHandlers) {
          handler();
        }
      } catch {
        // Ignore malformed invalidation frames
      }
      return;
    }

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
 * Registers a callback invoked when another instance updates runtime settings.
 */
export function onSettingsInvalidated(handler: () => void): void {
  settingsInvalidationHandlers.add(handler);
}

/**
 * Publishes a runtime settings cache-invalidation event so peer instances reload from MongoDB.
 */
export function publishSettingsInvalidation(): void {
  if (!isRedisConfigured() || !pubClient || pubClient.status !== "ready") return;
  void pubClient
    .publish(
      SETTINGS_INVALIDATE_CHANNEL,
      JSON.stringify({ originInstanceId: INSTANCE_ID, ts: Date.now() }),
    )
    .catch((err: unknown) => {
      console.warn(
        "[Redis:pub] Failed to publish settings invalidation:",
        err instanceof Error ? err.message : err,
      );
    });
}

/**
 * Generic atomic fixed-window rate limiter using Redis Lua.
 * Returns null if Redis is not configured or unavailable so caller can fall back gracefully.
 */
export async function checkRedisGenericRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<{ allowed: boolean; count: number; retryAfterSeconds: number } | null> {
  if (!cmdClient || cmdClient.status !== "ready") return null;

  try {
    const result = (await cmdClient.eval(
      RATE_LIMIT_LUA,
      1,
      key,
      String(windowMs),
    )) as [number, number];

    const count = Number(result[0]);
    const ttlMs = Number(result[1]);
    const allowed = count <= maxRequests;
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil(Math.max(ttlMs, 1000) / 1000));
    return { allowed, count, retryAfterSeconds };
  } catch {
    return null;
  }
}

/**
 * Distributed atomic fixed-window chat rate limiter using a Redis Lua script.
 * Returns null if Redis is unavailable so caller can gracefully fall back to in-memory.
 */
// Atomic sliding-window rate limiter Lua script using a Redis Sorted Set (ZSET).
// KEYS[1] = key
// ARGV[1] = windowMs
// ARGV[2] = maxRequests
// ARGV[3] = nowMs
// ARGV[4] = uniqueMember (avoids same-millisecond timestamp collisions)
const SLIDING_WINDOW_RATE_LIMIT_LUA = `
local key = KEYS[1]
local windowMs = tonumber(ARGV[1])
local maxReq = tonumber(ARGV[2])
local nowMs = tonumber(ARGV[3])
local member = ARGV[4]
local windowStart = nowMs - windowMs

redis.call("ZREMRANGEBYSCORE", key, "-inf", windowStart)
local current = redis.call("ZCARD", key)

if current >= maxReq then
  local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
  local oldestScore = tonumber(oldest[2]) or nowMs
  local retryAfterMs = math.max(1, (oldestScore + windowMs) - nowMs)
  redis.call("PEXPIRE", key, windowMs)
  return { 0, current, retryAfterMs }
end

redis.call("ZADD", key, nowMs, member)
redis.call("PEXPIRE", key, windowMs)
return { 1, current + 1, 0 }
`;

export async function checkRedisChatRateLimit(
  userId: string,
  matchKey: string,
  maxMessages: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number; count: number } | null> {
  if (!cmdClient || cmdClient.status !== "ready") return null;
  const key = `krikbuzz:rl:chat:${matchKey}:${userId}`;
  const nowMs = Date.now();
  const member = `${nowMs}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const raw = (await cmdClient.eval(
      SLIDING_WINDOW_RATE_LIMIT_LUA,
      1,
      key,
      String(windowMs),
      String(maxMessages),
      String(nowMs),
      member,
    )) as [number, number, number];
    const allowed = Number(raw[0]) === 1;
    const count = Number(raw[1]);
    const retryAfterMs = Number(raw[2]);
    const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil(retryAfterMs / 1000));
    return { allowed, retryAfterSeconds, count };
  } catch (err) {
    console.warn(
      "[Redis:ratelimit] Sliding-window chat limit error:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

export interface RedisAudioClipRecord {
  buffer: Buffer;
  contentType: string;
  commentaryId: string;
  matchId: string;
  eventSequence: number;
  createdAt: number;
}

/**
 * Stores synthesized ElevenLabs MP3 audio and metadata in Redis with TTL.
 */
export async function setRedisAudioClip(
  clip: RedisAudioClipRecord,
  ttlSeconds: number,
): Promise<boolean> {
  if (!cmdClient || cmdClient.status !== "ready") return false;
  const key = `${AUDIO_KEY_PREFIX}${clip.commentaryId}`;
  try {
    await cmdClient.hset(key, {
      matchId: clip.matchId,
      eventSequence: String(clip.eventSequence),
      contentType: clip.contentType,
      createdAt: String(clip.createdAt),
      buffer: clip.buffer,
    });
    await cmdClient.expire(key, Math.max(60, Math.floor(ttlSeconds)));
    return true;
  } catch (err) {
    console.warn(
      `[Redis:audio] Failed to store clip=${clip.commentaryId}:`,
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

/**
 * Retrieves synthesized ElevenLabs MP3 audio and metadata from Redis.
 */
export async function getRedisAudioClip(
  commentaryId: string,
): Promise<RedisAudioClipRecord | null> {
  if (!cmdClient || cmdClient.status !== "ready") return null;
  const key = `${AUDIO_KEY_PREFIX}${commentaryId}`;
  try {
    const [matchId, eventSeqRaw, contentType, createdAtRaw, buffer] = await Promise.all([
      cmdClient.hget(key, "matchId"),
      cmdClient.hget(key, "eventSequence"),
      cmdClient.hget(key, "contentType"),
      cmdClient.hget(key, "createdAt"),
      cmdClient.hgetBuffer(key, "buffer"),
    ]);
    if (!matchId || !buffer || buffer.length === 0) return null;
    return {
      buffer,
      contentType: contentType || "audio/mpeg",
      commentaryId,
      matchId,
      eventSequence: Number.parseInt(eventSeqRaw || "0", 10) || 0,
      createdAt: Number.parseInt(createdAtRaw || String(Date.now()), 10) || Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Stores the current match cycle ID in Redis so all instances/workers share stale-cycle validation.
 */
export async function setRedisMatchCycleId(
  matchId: string,
  cycleId: string,
  ttlSeconds = 86_400,
): Promise<void> {
  if (!cmdClient || cmdClient.status !== "ready") return;
  try {
    await cmdClient.set(
      `${CHANNEL_PREFIX}${matchId}${MATCH_CYCLE_SUFFIX}`,
      cycleId,
      "EX",
      ttlSeconds,
    );
  } catch (err) {
    console.warn(
      `[Redis:cycle] Failed to store cycle for match=${matchId}:`,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * Reads the shared match cycle ID from Redis (returns null if unavailable or unset).
 */
export async function getRedisMatchCycleId(matchId: string): Promise<string | null> {
  if (!cmdClient || cmdClient.status !== "ready") return null;
  try {
    return await cmdClient.get(`${CHANNEL_PREFIX}${matchId}${MATCH_CYCLE_SUFFIX}`);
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
 * - Single-instance mode (Redis NOT configured): returns true.
 * - Multi-instance mode (Redis IS configured but unavailable/error): FAILS CLOSED (returns false).
 */
export async function acquireDistributedLock(
  lockKey: string,
  ttlMs: number,
): Promise<boolean> {
  if (!isRedisConfigured()) return true;
  if (!cmdClient || cmdClient.status !== "ready") return false;
  try {
    const res = await cmdClient.set(lockKey, INSTANCE_ID, "PX", ttlMs, "NX");
    return res === "OK";
  } catch {
    return false;
  }
}

/**
 * Atomically renews a lease ONLY if this instance still owns it.
 * - Single-instance mode (Redis NOT configured): returns true.
 * - Multi-instance mode (Redis IS configured but unavailable/error): FAILS CLOSED (returns false).
 */
export async function renewDistributedLock(
  lockKey: string,
  ttlMs: number,
): Promise<boolean> {
  if (!isRedisConfigured()) return true;
  if (!cmdClient || cmdClient.status !== "ready") return false;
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
    return false;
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

export interface RedisServerInfo {
  available: boolean;
  redisVersion: string | null;
  usedMemoryHuman: string | null;
  connectedClients: number | null;
  uptimeSeconds: number | null;
  totalKeys: number | null;
}

/**
 * Safely inspects lightweight Redis server stats (INFO + DBSIZE) for the Admin inspector modal.
 */
export async function getRedisServerInfo(): Promise<RedisServerInfo> {
  if (!cmdClient || cmdClient.status !== "ready") {
    return {
      available: false,
      redisVersion: null,
      usedMemoryHuman: null,
      connectedClients: null,
      uptimeSeconds: null,
      totalKeys: null,
    };
  }
  try {
    const [infoRaw, totalKeys] = await Promise.all([
      cmdClient.info(),
      cmdClient.dbsize(),
    ]);
    const pick = (key: string): string | null => {
      const m = infoRaw.match(new RegExp(`^${key}:(.+)$`, "m"));
      return m?.[1]?.trim() ?? null;
    };
    const clientsRaw = pick("connected_clients");
    const uptimeRaw = pick("uptime_in_seconds");
    return {
      available: true,
      redisVersion: pick("redis_version"),
      usedMemoryHuman: pick("used_memory_human"),
      connectedClients: clientsRaw ? Number.parseInt(clientsRaw, 10) : null,
      uptimeSeconds: uptimeRaw ? Number.parseInt(uptimeRaw, 10) : null,
      totalKeys,
    };
  } catch {
    return {
      available: false,
      redisVersion: null,
      usedMemoryHuman: null,
      connectedClients: null,
      uptimeSeconds: null,
      totalKeys: null,
    };
  }
}

/**
 * Revokes a JWT hash in Redis until its natural expiration (logout / session invalidation).
 */
export async function revokeRedisToken(tokenHash: string, ttlSeconds: number): Promise<void> {
  if (!cmdClient || cmdClient.status !== "ready" || ttlSeconds <= 0) return;
  try {
    await cmdClient.set(`krikbuzz:auth:revoked:${tokenHash}`, "1", "EX", Math.ceil(ttlSeconds));
  } catch (err) {
    console.warn(
      "[Redis:auth] Failed to store revoked token:",
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * Checks whether a JWT hash has been explicitly revoked in Redis.
 */
export async function isRedisTokenRevoked(tokenHash: string): Promise<boolean> {
  if (!cmdClient || cmdClient.status !== "ready") return false;
  try {
    const val = await cmdClient.exists(`krikbuzz:auth:revoked:${tokenHash}`);
    return val === 1;
  } catch {
    return false;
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
