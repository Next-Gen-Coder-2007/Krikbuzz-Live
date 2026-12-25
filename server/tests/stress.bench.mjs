/**
 * Real heavy stress & concurrency benchmark for Krikbuzz Live.
 * Usage: node tests/stress.bench.mjs (requires server + MongoDB + Redis running)
 */
import "dotenv/config";
import mongoose from "mongoose";
import WebSocket from "ws";
import { Redis } from "ioredis";

const WS_URL = process.env.WS_URL || "ws://localhost:5000/ws?matchId=demo";
const HTTP_BASE = process.env.HTTP_BASE || "http://localhost:5000";

async function wsBurst(n) {
  const t0 = Date.now();
  let ok = 0;
  let errors = 0;
  await Promise.all(
    Array.from({ length: n }, () =>
      new Promise((resolve) => {
        const ws = new WebSocket(`${WS_URL}&since=0`);
        const timer = setTimeout(() => {
          errors += 1;
          ws.terminate();
          resolve();
        }, 10_000);
        ws.on("message", (raw) => {
          try {
            const m = JSON.parse(String(raw));
            if (m.type === "snapshot") {
              ok += 1;
              clearTimeout(timer);
              ws.close();
              resolve();
            }
          } catch {
            // ignore
          }
        });
        ws.on("error", () => {
          errors += 1;
          clearTimeout(timer);
          resolve();
        });
      }),
    ),
  );
  return { clients: n, ok, errors, elapsedMs: Date.now() - t0 };
}

async function wsReconnectReplay() {
  await mongoose.connect(process.env.MONGODB_URI);
  const agg = await mongoose.connection.db
    .collection("balls")
    .aggregate([
      { $group: { _id: "$matchId", c: { $sum: 1 } } },
      { $sort: { c: -1 } },
      { $limit: 1 },
    ])
    .toArray();
  const matchId = agg[0]?._id?.toString();
  const totalBalls = agg[0]?.c ?? 0;
  await mongoose.disconnect();

  const replayUrl = `ws://localhost:5000/ws?matchId=${matchId}`;
  const first = await new Promise((resolve, reject) => {
    const ws = new WebSocket(replayUrl);
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "snapshot") {
        ws.close();
        resolve(m.lastSequence);
      }
    });
    ws.on("error", reject);
  });

  // Replay 150 balls to prove multi-page cursor replay across the 100-ball chunk boundary
  const since = Math.max(0, first - 150);
  const replayed = [];
  const t0 = Date.now();
  const snapSeq = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${replayUrl}&since=${since}`);
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "ball" && m.replayed) replayed.push(m.sequence);
      if (m.type === "snapshot") {
        ws.close();
        resolve(m.lastSequence);
      }
    });
    ws.on("error", reject);
  });
  const elapsedMs = Date.now() - t0;

  const expected = [];
  for (let s = since + 1; s <= snapSeq; s += 1) expected.push(s);
  const contiguous =
    replayed.length === expected.length &&
    replayed.every((v, i) => v === expected[i]);
  return {
    matchId,
    totalBalls,
    since,
    snapSeq,
    replayedCount: replayed.length,
    expectedCount: expected.length,
    contiguous,
    duplicates: replayed.length - new Set(replayed).size,
    elapsedMs,
  };
}

async function httpLoad(n) {
  const t0 = Date.now();
  const latencies = [];
  let ok = 0;
  let fail = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      const s = performance.now();
      try {
        const r = await fetch(`${HTTP_BASE}/api/health/ready`);
        await r.text();
        latencies.push(performance.now() - s);
        if (r.status === 200) ok += 1;
        else fail += 1;
      } catch {
        fail += 1;
      }
    }),
  );
  latencies.sort((a, b) => a - b);
  const pct = (p) =>
    Math.round(
      latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] || 0,
    );
  return {
    requests: n,
    ok,
    fail,
    totalMs: Date.now() - t0,
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    p99Ms: pct(0.99),
    maxMs: Math.round(latencies[latencies.length - 1] || 0),
  };
}

async function redisStress() {
  const redis = new Redis(process.env.REDIS_URL);
  const lockKey = "krikbuzz:bench:lock";
  await redis.del(lockKey);
  const lockResults = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      redis.set(lockKey, `inst-${i}`, "PX", 5000, "NX"),
    ),
  );
  const winners = lockResults.filter((r) => r === "OK").length;
  await redis.del(lockKey);

  const rlKey = "krikbuzz:bench:rl";
  await redis.del(rlKey);
  const lua = `
    local c = redis.call("INCR", KEYS[1])
    if c == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[1]) end
    return c
  `;
  const rlCounts = await Promise.all(
    Array.from({ length: 50 }, () => redis.eval(lua, 1, rlKey, "10000")),
  );
  const rlAllowed = rlCounts.filter((c) => Number(c) <= 10).length;
  const rlBlocked = rlCounts.filter((c) => Number(c) > 10).length;
  await redis.del(rlKey);
  await redis.quit();

  return {
    redisLockContention20: { racers: 20, winners, losers: 20 - winners },
    redisLuaRateLimit50: { requests: 50, limit: 10, allowed: rlAllowed, blocked: rlBlocked },
  };
}

const results = {
  wsWarm50: await wsBurst(50),
  wsWarm100: await wsBurst(100),
  wsReconnectReplay: await wsReconnectReplay(),
  httpHealth100: await httpLoad(100),
  ...(await redisStress()),
};

console.log(JSON.stringify(results, null, 2));
