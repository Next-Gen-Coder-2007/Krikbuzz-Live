/**
 * Local Multi-Instance 100,000-Client (1 Lakh) WebSocket Scale Orchestrator.
 * - Spawns INSTANCES real Krikbuzz backend processes (ports 5101..5100+INSTANCES)
 *   sharing MongoDB + Redis Pub/Sub + distributed simulator leader lease.
 * - Spawns INSTANCES separate Node.js load-generator workers, each opening
 *   CLIENTS_PER_INSTANCE real TCP WebSockets via distinct loopback IP 127.0.0.(i+1).
 * - Triggers live ball delivery across ALL instances via Redis Pub/Sub.
 * - Prints aggregate open sockets, delivery %, latency percentiles, and total RAM.
 *
 * Usage:
 *   INSTANCES=10 CLIENTS_PER_INSTANCE=10000 node tests/ws.100k.mjs
 */
import "dotenv/config";
import { fork, spawn } from "node:child_process";
import { resolve } from "node:path";

const INSTANCES = Number(process.env.INSTANCES || 10);
const CLIENTS_PER_INSTANCE = Number(process.env.CLIENTS_PER_INSTANCE || 10_000);
const BASE_PORT = Number(process.env.BASE_PORT || 5101);
const WAIT_BALL_MS = Number(process.env.WAIT_BALL_MS || 25_000);

function pct(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return Number(sorted[idx].toFixed(1));
}

async function waitReady(port, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Instance on port ${port} failed readiness check`);
}

function getProcessRssMb(pid) {
  return new Promise((res) => {
    const ps = spawn("powershell", [
      "-NoProfile",
      "-Command",
      `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).WorkingSet64 / 1MB`,
    ]);
    let out = "";
    ps.stdout.on("data", (d) => (out += d.toString()));
    ps.on("close", () => {
      const n = Number.parseFloat(out.trim());
      res(Number.isFinite(n) ? Number(n.toFixed(1)) : 0);
    });
  });
}

const serverProcs = [];
const workers = [];
const ports = Array.from({ length: INSTANCES }, (_, i) => BASE_PORT + i);

try {
  console.log(`Starting ${INSTANCES} real Node.js backend instances (ports ${ports[0]}..${ports.at(-1)})...`);
  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    const isLeaderCandidate = i === 0;
    const proc = spawn(process.execPath, ["dist/server.js"], {
      env: {
        ...process.env,
        PORT: String(port),
        INSTANCE_COUNT: String(INSTANCES),
        AUTO_START_DEMO_SIMULATOR: "true",
        // Keep Redis connection count lean across 10 local processes (leader runs BullMQ workers)
        BULLMQ_ENABLED: isLeaderCandidate ? "true" : "false",
        WS_MAX_TOTAL_CONNECTIONS: String(CLIENTS_PER_INSTANCE + 2000),
        WS_MAX_CONNECTIONS_PER_IP: String(CLIENTS_PER_INSTANCE + 2000),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProcs.push(proc);
  }

  await Promise.all(ports.map((p) => waitReady(p)));
  console.log(`All ${INSTANCES} backend instances ready! Connecting ${INSTANCES * CLIENTS_PER_INSTANCE} real WebSockets...`);

  const connectStart = Date.now();
  const workerPath = resolve("tests", "ws.100k.client.mjs");
  const connectedResults = await Promise.all(
    ports.map(
      (port, i) =>
        new Promise((resolveWorker) => {
          const child = fork(workerPath, [], {
            env: {
              ...process.env,
              TARGET_PORT: String(port),
              CLIENTS: String(CLIENTS_PER_INSTANCE),
              LOCAL_ADDR: `127.0.0.${i + 1}`,
              BATCH: "250",
            },
          });
          workers.push(child);
          child.on("message", (msg) => {
            if (msg?.type === "connected") resolveWorker(msg);
          });
        }),
    ),
  );
  const connectElapsedMs = Date.now() - connectStart;
  const totalOpen = connectedResults.reduce((s, r) => s + r.openCount, 0);
  const totalFailed = connectedResults.reduce((s, r) => s + r.failedCount, 0);
  const totalClientRssMb = Number(
    connectedResults.reduce((s, r) => s + r.rssMb, 0).toFixed(1),
  );
  console.log(`Connected ${totalOpen} / ${INSTANCES * CLIENTS_PER_INSTANCE} open (failed=${totalFailed}) in ${(connectElapsedMs / 1000).toFixed(2)}s`);

  // Track live Redis Pub/Sub ball fan-out across ALL 10 instances simultaneously
  for (const w of workers) w.send({ cmd: "start_track" });
  console.log(`Waiting ${WAIT_BALL_MS / 1000}s for live balls across all ${INSTANCES} instances...`);
  await new Promise((r) => setTimeout(r, WAIT_BALL_MS));

  const reports = await Promise.all(
    workers.map(
      (w) =>
        new Promise((res) => {
          const handler = (msg) => {
            if (msg?.type === "report") {
              w.off("message", handler);
              res(msg);
            }
          };
          w.on("message", handler);
          w.send({ cmd: "report" });
        }),
    ),
  );

  // Aggregate by seq across all 10 instances
  const seqTotals = new Map();
  for (const rep of reports) {
    for (const s of rep.seqs) {
      const cur = seqTotals.get(s.seq) || { seen: 0, dups: 0, maxMs: 0, samples: [] };
      cur.seen += s.seen;
      cur.dups += s.dups;
      if (s.maxMs > cur.maxMs) cur.maxMs = s.maxMs;
      cur.samples.push(...s.sample);
      seqTotals.set(s.seq, cur);
    }
  }

  let bestSeq = null;
  let bestData = null;
  for (const [seq, data] of seqTotals.entries()) {
    if (!bestData || data.seen > bestData.seen) {
      bestSeq = seq;
      bestData = data;
    }
  }

  const samples = bestData ? bestData.samples.sort((a, b) => a - b) : [];
  const serverRssArr = await Promise.all(serverProcs.map((p) => getProcessRssMb(p.pid)));
  const totalServerRssMb = Number(serverRssArr.reduce((s, v) => s + v, 0).toFixed(1));

  console.log(
    JSON.stringify(
      {
        status: totalOpen > 0 ? "MEASURED" : "FAILED",
        instances: INSTANCES,
        targetTotalClients: INSTANCES * CLIENTS_PER_INSTANCE,
        totalOpen,
        totalFailed,
        connectElapsedMs,
        bestTrackedSeq: bestSeq,
        delivered: bestData ? bestData.seen : 0,
        deliveryPct: totalOpen > 0 && bestData ? Number(((bestData.seen / totalOpen) * 100).toFixed(2)) : 0,
        duplicates: bestData ? bestData.dups : 0,
        serverToClientLatencyMs: {
          p50: pct(samples, 0.5),
          p95: pct(samples, 0.95),
          p99: pct(samples, 0.99),
          max: bestData ? bestData.maxMs : null,
        },
        totalServerRssMb,
        totalClientRssMb,
        serverKbPerSocket: totalOpen > 0 ? Number(((totalServerRssMb * 1024) / totalOpen).toFixed(1)) : null,
        perInstanceOpen: connectedResults.map((r) => ({ port: r.port, open: r.openCount, failed: r.failedCount })),
      },
      null,
      2,
    ),
  );
} finally {
  for (const w of workers) {
    try { w.send({ cmd: "close" }); } catch {}
  }
  for (const p of serverProcs) {
    try { p.kill("SIGTERM"); } catch {}
  }
}
