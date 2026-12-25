/**
 * Heavy capacity, Pub/Sub latency, binary cache, and security boundary tests.
 * Usage: node tests/heavy.audit.mjs (requires server + MongoDB + Redis running)
 */
import "dotenv/config";
import WebSocket from "ws";
import { Redis } from "ioredis";
import { randomBytes } from "node:crypto";

const HTTP_BASE = process.env.HTTP_BASE || "http://localhost:5000";
const WS_URL = process.env.WS_URL || "ws://localhost:5000/ws?matchId=demo";

// 1. Keep 115 WS sockets open simultaneously to prove MAX_CONNECTIONS_PER_IP = 100
async function wsCapEnforcementTest() {
  const total = 115;
  let accepted = 0;
  let rejected1008 = 0;
  let otherErrors = 0;
  const sockets = [];

  await Promise.all(
    Array.from({ length: total }, () =>
      new Promise((resolve) => {
        const ws = new WebSocket(WS_URL);
        sockets.push(ws);
        let settled = false;
        const done = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        const timer = setTimeout(done, 4000);
        ws.on("open", () => {
          accepted += 1;
          clearTimeout(timer);
          done();
        });
        ws.on("close", (code) => {
          if (code === 1008) rejected1008 += 1;
          clearTimeout(timer);
          done();
        });
        ws.on("error", () => {
          otherErrors += 1;
          clearTimeout(timer);
          done();
        });
      }),
    ),
  );

  // Brief settle so any immediate server close frames arrive
  await new Promise((r) => setTimeout(r, 300));
  const openAfterSettle = sockets.filter((s) => s.readyState === WebSocket.OPEN).length;
  for (const s of sockets) {
    try {
      s.terminate();
    } catch {
      // ignore
    }
  }
  await new Promise((r) => setTimeout(r, 200));

  return {
    attempted: total,
    openAfterSettle,
    rejected1008,
    otherErrors,
    enforcedAt100: openAfterSettle <= 100 && rejected1008 > 0,
  };
}

// 2. Sustained HTTP burst (200 concurrent GET /api/health/ready — stays under 300/min API limit)
async function httpHeavyBurst(n = 200) {
  const t0 = Date.now();
  const latencies = [];
  let ok = 0;
  let rateLimited = 0;
  let otherFail = 0;

  await Promise.all(
    Array.from({ length: n }, async () => {
      const s = performance.now();
      try {
        const r = await fetch(`${HTTP_BASE}/api/health/ready`);
        await r.text();
        latencies.push(performance.now() - s);
        if (r.status === 200) ok += 1;
        else if (r.status === 429) rateLimited += 1;
        else otherFail += 1;
      } catch {
        otherFail += 1;
      }
    }),
  );

  latencies.sort((a, b) => a - b);
  const totalMs = Date.now() - t0;
  const pct = (p) =>
    Math.round(latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] || 0);

  return {
    requests: n,
    ok,
    rateLimited,
    otherFail,
    totalMs,
    reqPerSec: Math.round((n / Math.max(1, totalMs)) * 1000),
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    p99Ms: pct(0.99),
    maxMs: Math.round(latencies[latencies.length - 1] || 0),
  };
}

// 3. Redis Pub/Sub end-to-end latency (100 sequential messages)
async function redisPubSubLatency(count = 100) {
  const pub = new Redis(process.env.REDIS_URL);
  const sub = new Redis(process.env.REDIS_URL);
  const channel = "krikbuzz:bench:pubsub";
  await sub.subscribe(channel);

  const latencies = [];
  for (let i = 0; i < count; i += 1) {
    const start = performance.now();
    await new Promise((resolve) => {
      const handler = (ch, msg) => {
        if (ch === channel && msg === String(i)) {
          sub.off("message", handler);
          latencies.push(performance.now() - start);
          resolve();
        }
      };
      sub.on("message", handler);
      void pub.publish(channel, String(i));
    });
  }

  await sub.unsubscribe(channel);
  await Promise.all([pub.quit(), sub.quit()]);
  latencies.sort((a, b) => a - b);
  const pct = (p) =>
    Number((latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] || 0).toFixed(2));

  return {
    messages: count,
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    maxMs: Number((latencies[latencies.length - 1] || 0).toFixed(2)),
  };
}

// 4. Redis binary MP3 buffer cache round-trip (100 KB payload)
async function redisBinaryAudioCacheTest() {
  const redis = new Redis(process.env.REDIS_URL);
  const key = "krikbuzz:bench:audio";
  const payload = randomBytes(100 * 1024);

  const t0 = performance.now();
  await redis.hset(key, { matchId: "bench", buffer: payload });
  await redis.expire(key, 60);
  const writeMs = Number((performance.now() - t0).toFixed(2));

  const t1 = performance.now();
  const [matchId, retrieved] = await Promise.all([
    redis.hget(key, "matchId"),
    redis.hgetBuffer(key, "buffer"),
  ]);
  const readMs = Number((performance.now() - t1).toFixed(2));
  const ttl = await redis.ttl(key);
  await redis.del(key);
  await redis.quit();

  return {
    bytes: payload.length,
    integrityOk: matchId === "bench" && retrieved !== null && retrieved.equals(payload),
    ttlSeconds: ttl,
    writeMs,
    readMs,
  };
}

// 5. Security & boundary probes
async function securityProbes() {
  const unauthAdmin = await fetch(`${HTTP_BASE}/api/admin/stats`);
  const unauthQueues = await fetch(`${HTTP_BASE}/api/admin/queues`);
  const queryInjection = await fetch(`${HTTP_BASE}/api/matches?$gt=1`);
  const invalidWsCode = await new Promise((resolve) => {
    const ws = new WebSocket("ws://localhost:5000/ws?matchId=not-a-valid-id");
    ws.on("close", (code) => resolve(code));
    ws.on("error", () => resolve(-1));
  });
  const unauthChat = await fetch(`${HTTP_BASE}/api/matches/demo/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "hello" }),
  });

  return {
    unauthAdminStatus: unauthAdmin.status,
    unauthQueuesStatus: unauthQueues.status,
    queryInjectionStatus: queryInjection.status,
    unauthChatStatus: unauthChat.status,
    invalidWsCloseCode: invalidWsCode,
  };
}

const report = {
  wsCapEnforcement115: await wsCapEnforcementTest(),
  httpHeavyBurst200: await httpHeavyBurst(200),
  redisPubSubLatency100: await redisPubSubLatency(100),
  redisBinaryAudioCache100KB: await redisBinaryAudioCacheTest(),
  securityProbes: await securityProbes(),
};

console.log(JSON.stringify(report, null, 2));
