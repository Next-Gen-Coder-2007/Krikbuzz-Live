/**
 * Stepped WebSocket Scale Benchmark (Step 1: 1,000 -> 5,000 -> 10,000 real connections).
 * Spawns one backend instance with raised WS safety caps, connects real `ws` clients in batches,
 * waits for a live `ball` event with `emittedAtMs` at each tier, and measures:
 * - Delivered count & percentage
 * - Server-to-client latency (p50 / p95 / p99 / max ms)
 * - Fan-out spread (first -> last client ms)
 * - Client RSS & Server RSS (MB and KB/socket)
 *
 * Usage: node tests/ws.scale.mjs
 * Optional env: STEPS=1000,5000,10000  PORT=5051  BATCH_SIZE=250
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import WebSocket from "ws";

const PORT = Number(process.env.PORT || 5051);
const STEPS = (process.env.STEPS || "1000,5000,10000")
  .split(",")
  .map((s) => Number.parseInt(s.trim(), 10))
  .filter((n) => Number.isFinite(n) && n > 0);
const BATCH_SIZE = Number(process.env.BATCH_SIZE || 250);
const MAX_TARGET = Math.max(...STEPS);

function pct(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return Number(sorted[idx].toFixed(2));
}

async function waitReady(port, timeoutMs = 25_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server on port ${port} did not become ready within ${timeoutMs}ms`);
}

async function waitForDemoMatch(port, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/matches`);
      if (r.ok) {
        const body = await r.json();
        if (Array.isArray(body?.matches) && body.matches.length > 0) return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Demo match did not initialize in time");
}

function getServerRssMb(pid) {
  return new Promise((resolve) => {
    const ps = spawn("powershell", [
      "-NoProfile",
      "-Command",
      `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).WorkingSet64 / 1MB`,
    ]);
    let out = "";
    ps.stdout.on("data", (d) => (out += d.toString()));
    ps.on("close", () => {
      const n = Number.parseFloat(out.trim());
      resolve(Number.isFinite(n) ? Number(n.toFixed(1)) : null);
    });
  });
}

const serverProc = spawn(process.execPath, ["dist/server.js"], {
  env: {
    ...process.env,
    PORT: String(PORT),
    WS_MAX_TOTAL_CONNECTIONS: String(Math.max(MAX_TARGET + 2000, 12000)),
    WS_MAX_CONNECTIONS_PER_IP: String(Math.max(MAX_TARGET + 2000, 12000)),
    AUTO_START_DEMO_SIMULATOR: "true",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

const sockets = [];
const wsUrl = `ws://127.0.0.1:${PORT}/ws?matchId=demo`;
let activeTracking = null;

function openOne() {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl, { perMessageDeflate: false });
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), 12_000);
    ws.on("open", () => {
      clearTimeout(timer);
      sockets.push(ws);
      done(true);
    });
    ws.on("message", (raw) => {
      if (!activeTracking) return;
      try {
        const m = JSON.parse(String(raw));
        if (m.type === "ball" && !m.replayed && typeof m.seq === "number") {
          const seq = m.seq;
          let rec = activeTracking.bySeq.get(seq);
          if (!rec) {
            rec = { arrivals: [], e2e: [], seen: new Set(), duplicates: 0 };
            activeTracking.bySeq.set(seq, rec);
          }
          if (rec.seen.has(ws)) {
            rec.duplicates += 1;
          } else {
            rec.seen.add(ws);
            rec.arrivals.push(performance.now());
            if (typeof m.emittedAtMs === "number") {
              rec.e2e.push(Math.max(0, Date.now() - m.emittedAtMs));
            }
          }
        }
      } catch {
        // ignore malformed
      }
    });
    ws.on("error", () => {
      clearTimeout(timer);
      done(false);
    });
  });
}

try {
  await waitReady(PORT);
  await waitForDemoMatch(PORT);
  console.log(`Server ready on port ${PORT} (PID=${serverProc.pid}). Running steps: ${STEPS.join(" -> ")}`);

  const results = [];

  for (const target of STEPS) {
    const needed = target - sockets.length;
    const connectStart = Date.now();
    let failed = 0;

    for (let i = 0; i < needed; i += BATCH_SIZE) {
      const count = Math.min(BATCH_SIZE, needed - i);
      const outcomes = await Promise.all(Array.from({ length: count }, () => openOne()));
      failed += outcomes.filter((ok) => !ok).length;
    }
    const openCount = sockets.filter((s) => s.readyState === WebSocket.OPEN).length;
    const connectElapsedMs = Date.now() - connectStart;

    // Wait up to 35s for a fresh live ball broadcast across the open sockets
    activeTracking = { bySeq: new Map() };
    const waitStart = Date.now();
    let bestSeq = null;
    while (Date.now() - waitStart < 35_000) {
      for (const [seq, rec] of activeTracking.bySeq.entries()) {
        if (rec.seen.size >= Math.floor(openCount * 0.99)) {
          bestSeq = seq;
          break;
        }
      }
      if (bestSeq !== null) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    // Fallback: pick highest-delivery seq if slightly below 99%
    if (bestSeq === null) {
      let maxSeen = 0;
      for (const [seq, rec] of activeTracking.bySeq.entries()) {
        if (rec.seen.size > maxSeen) {
          maxSeen = rec.seen.size;
          bestSeq = seq;
        }
      }
    }

    const rec = bestSeq !== null ? activeTracking.bySeq.get(bestSeq) : null;
    activeTracking = null;

    const arrivals = rec ? [...rec.arrivals].sort((a, b) => a - b) : [];
    const spreads = arrivals.length > 0 ? arrivals.map((t) => t - arrivals[0]) : [];
    const e2e = rec ? [...rec.e2e].sort((a, b) => a - b) : [];

    const serverRssMb = await getServerRssMb(serverProc.pid);
    const clientRssMb = Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1));
    const delivered = rec ? rec.seen.size : 0;

    const stepResult = {
      targetClients: target,
      openClients: openCount,
      connectFailed: failed,
      connectElapsedMs,
      trackedSeq: bestSeq,
      delivered,
      deliveryPct: openCount > 0 ? Number(((delivered / openCount) * 100).toFixed(2)) : 0,
      duplicates: rec ? rec.duplicates : 0,
      serverToClientLatencyMs: {
        p50: pct(e2e, 0.5),
        p95: pct(e2e, 0.95),
        p99: pct(e2e, 0.99),
        max: pct(e2e, 1),
      },
      fanOutSpreadMs: {
        p50: pct(spreads, 0.5),
        p95: pct(spreads, 0.95),
        p99: pct(spreads, 0.99),
        max: pct(spreads, 1),
      },
      serverRssMb,
      clientRssMb,
      serverKbPerSocket: serverRssMb && openCount > 0 ? Number(((serverRssMb * 1024) / openCount).toFixed(1)) : null,
    };

    results.push(stepResult);
    console.log(JSON.stringify(stepResult));
  }

  console.log("\n=== SUMMARY ===");
  console.log(JSON.stringify(results, null, 2));
} finally {
  for (const ws of sockets) {
    try {
      ws.terminate();
    } catch {
      // ignore
    }
  }
  serverProc.kill("SIGTERM");
}
