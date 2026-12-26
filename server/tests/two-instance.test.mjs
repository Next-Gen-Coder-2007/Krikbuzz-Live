/**
 * Real Two-Instance Live Integration Test:
 * - Boots Instance A (PORT=5011) and Instance B (PORT=5012) sharing the same MongoDB & Redis.
 * - Verifies BOTH report /api/health/ready = 200 with redis.ready === true.
 * - Verifies ONLY ONE instance holds the distributed simulator leader lock.
 * - Connects WS Client A -> Instance A and WS Client B -> Instance B.
 * - Waits for a live ball event and proves BOTH receive the exact same seq via Redis Pub/Sub!
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import WebSocket from "ws";

const PORT_A = 5011;
const PORT_B = 5012;

function startInstance(port, label) {
  const proc = spawn(process.execPath, ["dist/server.js"], {
    env: {
      ...process.env,
      PORT: String(port),
      INSTANCE_COUNT: "2",
      AUTO_START_DEMO_SIMULATOR: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  proc.stdout.on("data", (d) => {
    logs += d.toString();
  });
  proc.stderr.on("data", (d) => {
    logs += d.toString();
  });
  return {
    port,
    label,
    proc,
    getLogs: () => logs,
  };
}

async function waitReady(port, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://localhost:${port}/api/health/ready`);
      if (r.status === 200) {
        const body = await r.json();
        if (body.status === "ready" && body.redis?.ready === true) {
          return body;
        }
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Instance on port ${port} did not become ready within ${timeoutMs}ms`);
}

async function waitForDemoMatch(port, timeoutMs = 25_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://localhost:${port}/api/matches`);
      if (r.ok) {
        const body = await r.json();
        if (Array.isArray(body?.matches) && body.matches.length > 0) return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Demo match was not created within ${timeoutMs}ms`);
}

function subscribeLiveBalls(port) {
  const received = new Map(); // seq -> timestamp
  let ws;
  const readyPromise = new Promise((resolve, reject) => {
    ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo`);
    const timer = setTimeout(() => reject(new Error(`WS ${port} snapshot timeout`)), 15_000);
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "snapshot") {
        clearTimeout(timer);
        resolve();
      } else if (m.type === "ball" && !m.replayed && typeof m.seq === "number") {
        if (!received.has(m.seq)) {
          received.set(m.seq, performance.now());
        }
      }
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  return {
    readyPromise,
    received,
    close: () => {
      try {
        ws?.close();
      } catch {
        // ignore
      }
    },
  };
}

const instA = startInstance(PORT_A, "A");
const instB = startInstance(PORT_B, "B");
let clientA;
let clientB;

try {
  await Promise.all([waitReady(PORT_A), waitReady(PORT_B)]);
  // Wait for fresh-DB demo seeding (teams, players, match) and simulator lock contention to settle
  await waitForDemoMatch(PORT_A);
  await new Promise((r) => setTimeout(r, 1500));

  clientA = subscribeLiveBalls(PORT_A);
  clientB = subscribeLiveBalls(PORT_B);
  await Promise.all([clientA.readyPromise, clientB.readyPromise]);

  // Wait up to 12s for a live ball seq received by BOTH instances
  let matchedSeq = null;
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    for (const seq of clientA.received.keys()) {
      if (clientB.received.has(seq)) {
        matchedSeq = seq;
        break;
      }
    }
    if (matchedSeq !== null) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  assert.ok(matchedSeq !== null, "Expected both instances to receive a matching live ball sequence via Redis Pub/Sub");
  const deltaMs = Number(
    Math.abs(clientA.received.get(matchedSeq) - clientB.received.get(matchedSeq)).toFixed(2),
  );

  const logsCombined = `${instA.getLogs()}\n${instB.getLogs()}`;
  const followerBlockedByLock = logsCombined.includes("currently owns the demo simulator");
  assert.equal(
    followerBlockedByLock,
    true,
    "Expected the second instance to be blocked by the distributed Redis simulator lock",
  );

  console.log(
    JSON.stringify(
      {
        status: "PASS",
        ports: [PORT_A, PORT_B],
        sharedLiveBallSeq: matchedSeq,
        crossInstanceDeliveryDeltaMs: deltaMs,
        distributedLockBlockedSecondSimulator: followerBlockedByLock,
        instanceASeqs: Array.from(clientA.received.keys()),
        instanceBSeqs: Array.from(clientB.received.keys()),
      },
      null,
      2,
    ),
  );
} catch (err) {
  console.error("--- Instance A logs ---\n" + instA.getLogs().slice(-1200));
  console.error("--- Instance B logs ---\n" + instB.getLogs().slice(-1200));
  throw err;
} finally {
  clientA?.close();
  clientB?.close();
  instA.proc.kill("SIGTERM");
  instB.proc.kill("SIGTERM");
}
