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
const subscribedChannels = new Set<string>();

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

export async function subscribeMatchChannel(matchId: string): Promise<void> {
  if (!subClient) return;
  const channel = `${CHANNEL_PREFIX}${matchId}`;
  if (subscribedChannels.has(channel)) return;
  subscribedChannels.add(channel);
  try {
    await subClient.subscribe(channel);
  } catch (err) {
    subscribedChannels.delete(channel);
    console.warn("[Redis:sub] Failed to subscribe:", err instanceof Error ? err.message : err);
  }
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
  if (!pubClient || pubClient.status !== "ready") return;
  const envelope: RedisMatchEnvelope = {
    originInstanceId: INSTANCE_ID,
    matchId,
    sequence,
    payload,
  };
  void pubClient
    .publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(envelope))
    .catch(() => {
      // Local broadcast already succeeded; log silently without throwing
    });
}

/**
 * Distributed fixed-window chat rate limiter using Redis INCR + PEXPIRE.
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
    const count = await cmdClient.incr(key);
    if (count === 1) {
      await cmdClient.pexpire(key, windowMs);
    }
    if (count > maxMessages) {
      const ttlMs = await cmdClient.pttl(key);
      const retryAfterSeconds = Math.max(1, Math.ceil(Math.max(ttlMs, 1000) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return null;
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
