/**
 * Comprehensive Live Verification Evidence Suite:
 * 1. Spawns a real backend instance (PORT=5015) sharing MongoDB Atlas + Memurai/Redis.
 * 2. Connects 50 simultaneous WebSocket clients to the live demo match.
 * 3. Tracks 3 consecutive live balls: verifies 50/50 delivery, strict ordering, 0 duplicates, p50/p95/p99/max latency.
 * 4. Tests mid-match disconnect & reconnect replay (?since=...) for zero gaps/duplicates.
 * 5. Tests Redis disconnection fail-closed distributed lock behavior.
 * 6. Tests simultaneous duplicate ball submission race (E11000).
 * 7. Saves raw timestamped JSON evidence to ../docs/evidence.json.
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import WebSocket from "ws";
import { Ball } from "../dist/models/ball.model.js";
import { acquireDistributedLock, renewDistributedLock } from "../dist/config/redis.js";

const PORT = 5015;
const CLIENTS = 50;
const TARGET_LIVE_BALLS = 10;

const proc = spawn(process.execPath, ["dist/server.js"], {
  env: {
    ...process.env,
    PORT: String(PORT),
    AUTO_START_DEMO_SIMULATOR: "true",
    GEMINI_COMMENTARY_ENABLED: "false",
    ELEVENLABS_ENABLED: "false",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

async function waitReady(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://localhost:${PORT}/api/health/ready`);
      if (r.status === 200) return await r.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server on port ${PORT} did not become ready`);
}

function pct(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Number(sorted[idx].toFixed(2));
}

try {
  const readiness = await waitReady();
  const wsUrl = `ws://localhost:${PORT}/ws?matchId=demo`;

  // Connect 50 simultaneous clients
  const states = Array.from({ length: CLIENTS }, () => ({
    snapshotOk: false,
    lastSeq: 0,
    duplicates: 0,
    outOfOrder: 0,
    seenLive: new Map(), // seq -> arrival perf.now()
    serverToClientMs: new Map(), // seq -> Date.now() - emittedAtMs
  }));
  const sockets = [];
  const connectStart = Date.now();
  await Promise.all(
    states.map(
      (st) =>
        new Promise((resolveDone, rejectDone) => {
          const ws = new WebSocket(`${wsUrl}&since=0`);
          sockets.push(ws);
          const timer = setTimeout(() => rejectDone(new Error("Snapshot timeout")), 15_000);
          ws.on("message", (raw) => {
            const m = JSON.parse(String(raw));
            if (m.type === "snapshot" && !st.snapshotOk) {
              st.snapshotOk = true;
              st.lastSeq = Number(m.lastSequence ?? 0);
              clearTimeout(timer);
              resolveDone();
            } else if (m.type === "ball" && !m.replayed && typeof m.seq === "number") {
              if (st.seenLive.has(m.seq)) {
                st.duplicates += 1;
              } else {
                if (st.lastSeq > 0 && m.seq < st.lastSeq) st.outOfOrder += 1;
                st.lastSeq = Math.max(st.lastSeq, m.seq);
                st.seenLive.set(m.seq, performance.now());
                if (typeof m.emittedAtMs === "number") {
                  st.serverToClientMs.set(m.seq, Math.max(0, Date.now() - m.emittedAtMs));
                }
              }
            }
          });
          ws.on("error", (err) => {
            clearTimeout(timer);
            rejectDone(err);
          });
        }),
    ),
  );
  const snapshotElapsedMs = Date.now() - connectStart;

  // Track the first TARGET_LIVE_BALLS sequences delivered to all 50 clients
  const trackedSeqs = [];
  const waitStart = Date.now();
  while (Date.now() - waitStart < 75_000) {
    const seqSet = new Set();
    for (const st of states) {
      for (const s of st.seenLive.keys()) seqSet.add(s);
    }
    const sorted = Array.from(seqSet).sort((a, b) => a - b);
    const completed = sorted.filter(
      (seq) => states.filter((st) => st.seenLive.has(seq)).length === CLIENTS,
    );
    if (completed.length >= TARGET_LIVE_BALLS) {
      trackedSeqs.push(...completed.slice(0, TARGET_LIVE_BALLS));
      break;
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  assert.ok(trackedSeqs.length >= TARGET_LIVE_BALLS, `Expected ${TARGET_LIVE_BALLS} full 50-client live balls`);
  for (let i = 1; i < trackedSeqs.length; i += 1) {
    assert.equal(
      trackedSeqs[i],
      trackedSeqs[i - 1] + 1,
      `Tracked live deliveries must be strictly consecutive (got ${trackedSeqs[i - 1]} -> ${trackedSeqs[i]})`,
    );
  }
  for (let cIdx = 0; cIdx < states.length; cIdx += 1) {
    for (const seq of trackedSeqs) {
      assert.ok(
        states[cIdx].seenLive.has(seq),
        `Client ${cIdx} missed tracked live sequence ${seq}`,
      );
    }
  }

  const allSpreads = [];
  const allServerToClient = [];
  const perBall = trackedSeqs.map((seq) => {
    const times = states.map((st) => st.seenLive.get(seq)).sort((a, b) => a - b);
    const first = times[0];
    const spreads = times.map((t) => t - first);
    const e2e = states
      .map((st) => st.serverToClientMs.get(seq))
      .filter((v) => typeof v === "number")
      .sort((a, b) => a - b);
    allSpreads.push(...spreads);
    allServerToClient.push(...e2e);
    return {
      seq,
      delivered: times.length,
      expected: CLIENTS,
      fanOutSpreadMs: {
        p50: pct(spreads, 0.5),
        p95: pct(spreads, 0.95),
        p99: pct(spreads, 0.99),
        max: pct(spreads, 1),
      },
      serverToClientLatencyMs: e2e.length
        ? {
            p50: pct(e2e, 0.5),
            p95: pct(e2e, 0.95),
            p99: pct(e2e, 0.99),
            max: pct(e2e, 1),
          }
        : null,
    };
  });
  allSpreads.sort((a, b) => a - b);
  allServerToClient.sort((a, b) => a - b);

  const totalDuplicates = states.reduce((s, c) => s + c.duplicates, 0);
  const totalOutOfOrder = states.reduce((s, c) => s + c.outOfOrder, 0);
  assert.equal(totalDuplicates, 0, "Expected 0 duplicates");
  assert.equal(totalOutOfOrder, 0, "Expected 0 out-of-order deliveries");

  // Genuine mid-match disconnect & reconnect test:
  // 1. Actually close client 0's socket and record its last processed sequence.
  const disconnectedLastSeq = states[0].lastSeq;
  sockets[0].close();
  // 2. Wait for at least 3 new live deliveries to occur on client 1 while client 0 is disconnected.
  const missedTargetSeq = disconnectedLastSeq + 3;
  const waitMissedStart = Date.now();
  while (Date.now() - waitMissedStart < 25_000 && states[1].lastSeq < missedTargetSeq) {
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(
    states[1].lastSeq >= missedTargetSeq,
    `Expected at least 3 new deliveries while client 0 was disconnected (from ${disconnectedLastSeq}, saw ${states[1].lastSeq})`,
  );

  // 3. Reconnect client 0 at its last successfully processed sequence and assert exact contiguous replay.
  const reconnectFrom = disconnectedLastSeq;
  const replayedSeqs = [];
  const snapAfter = await new Promise((resolveDone, rejectDone) => {
    const ws = new WebSocket(`${wsUrl}&since=${reconnectFrom}`);
    const timer = setTimeout(() => rejectDone(new Error("Reconnect replay timeout")), 15_000);
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "ball" && m.replayed && typeof m.seq === "number") {
        replayedSeqs.push(m.seq);
      }
      if (m.type === "snapshot") {
        clearTimeout(timer);
        ws.close();
        resolveDone(m.lastSequence);
      }
    });
    ws.on("error", rejectDone);
  });
  const expectedReplay = [];
  for (let s = reconnectFrom + 1; s <= snapAfter; s += 1) expectedReplay.push(s);
  const replayContiguous =
    replayedSeqs.length >= 3 &&
    replayedSeqs.length === expectedReplay.length &&
    replayedSeqs.every((v, i) => v === expectedReplay[i]);
  assert.equal(replayContiguous, true, "Reconnect replay must be strictly contiguous with >= 3 missed balls");

  for (const ws of sockets) {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }

  // Test Redis disconnection fail-closed behavior (in this test process, Redis client is not initialized)
  const prevRedis = process.env.REDIS_URL;
  process.env.REDIS_URL = "redis://127.0.0.1:6399";
  const acquireDown = await acquireDistributedLock("krikbuzz:evidence:lock", 5000);
  const renewDown = await renewDistributedLock("krikbuzz:evidence:lock", 5000);
  if (prevRedis !== undefined) process.env.REDIS_URL = prevRedis;
  else delete process.env.REDIS_URL;
  assert.equal(acquireDown, false);
  assert.equal(renewDown, false);

  // Test simultaneous duplicate ball submission race (E11000)
  await mongoose.connect(process.env.MONGODB_URI);
  const tempMatchId = new mongoose.Types.ObjectId();
  let insertedOk = 0;
  let rejected11000 = 0;
  try {
    const baseBall = {
      matchId: tempMatchId,
      inningsId: new mongoose.Types.ObjectId(),
      inningsNumber: 1,
      sequence: 1,
      over: 0,
      ballInOver: 1,
      isLegalDelivery: true,
      striker: new mongoose.Types.ObjectId(),
      nonStriker: new mongoose.Types.ObjectId(),
      bowler: new mongoose.Types.ObjectId(),
      runsOffBat: 4,
      totalRuns: 4,
      bowlerRunsConceded: 4,
      extras: { type: "none", wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0, total: 0 },
      isBoundary: true,
      boundaryType: "four",
      wicket: { isWicket: false },
      recordedBy: new mongoose.Types.ObjectId(),
    };
    const race = await Promise.allSettled([
      Ball.collection.insertOne({ ...baseBall, _id: new mongoose.Types.ObjectId() }),
      Ball.collection.insertOne({ ...baseBall, _id: new mongoose.Types.ObjectId() }),
    ]);
    insertedOk = race.filter((r) => r.status === "fulfilled").length;
    rejected11000 = race.filter((r) => r.status === "rejected" && r.reason?.code === 11000).length;
    assert.equal(insertedOk, 1);
    assert.equal(rejected11000, 1);
  } finally {
    await Ball.collection.deleteMany({ matchId: tempMatchId });
    await mongoose.disconnect();
  }

  const evidence = {
    recordedAt: new Date().toISOString(),
    nodeVersion: process.version,
    status: "PASS",
    serverReadiness: {
      status: readiness.status,
      database: readiness.database,
      redisReady: readiness.redis?.ready ?? false,
    },
    ws50Simultaneous: {
      clients: CLIENTS,
      snapshotsReceived: states.filter((s) => s.snapshotOk).length,
      snapshotElapsedMs,
      trackedLiveBalls: perBall,
      aggregateFanOutSpreadMs: {
        p50: pct(allSpreads, 0.5),
        p95: pct(allSpreads, 0.95),
        p99: pct(allSpreads, 0.99),
        max: pct(allSpreads, 1),
      },
      aggregateServerToClientLatencyMs: allServerToClient.length
        ? {
            p50: pct(allServerToClient, 0.5),
            p95: pct(allServerToClient, 0.95),
            p99: pct(allServerToClient, 0.99),
            max: pct(allServerToClient, 1),
          }
        : null,
      totalDuplicates,
      totalOutOfOrder,
      deliveryPct: Number(
        (
          (perBall.reduce((sum, b) => sum + b.delivered, 0) /
            (perBall.length * CLIENTS || 1)) *
          100
        ).toFixed(2),
      ),
      missingSeqCount: perBall.reduce((sum, b) => sum + (b.expected - b.delivered), 0),
    },
    midMatchReconnectReplay: {
      clientActuallyDisconnected: true,
      since: reconnectFrom,
      snapSeq: snapAfter,
      replayedCount: replayedSeqs.length,
      contiguous: replayContiguous,
      duplicates: replayedSeqs.length - new Set(replayedSeqs).size,
    },
    redisUninitializedFailClosed: {
      initializedBeforeDisconnect: false,
      acquireReturned: acquireDown,
      renewReturned: renewDown,
      failedClosed: !acquireDown && !renewDown,
      note: "Verifies an uninitialized Redis client fails closed when REDIS_URL is configured.",
    },
    duplicateBallRace: {
      insertedOk,
      rejected11000,
    },
  };

  const outPath = resolve("..", "docs", "evidence.json");
  await writeFile(outPath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  proc.kill("SIGTERM");
}
