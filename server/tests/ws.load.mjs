/**
 * Lightweight 50-client simultaneous WebSocket + reconnect load test.
 * Usage:
 *   WS_URL="ws://localhost:5000/ws?matchId=demo" CLIENTS=50 node tests/ws.load.mjs
 */
import WebSocket from "ws";

const WS_URL = process.env.WS_URL || "ws://localhost:5000/ws?matchId=demo";
const CLIENTS = Number.parseInt(process.env.CLIENTS || "50", 10);
const TIMEOUT_MS = Number.parseInt(process.env.TIMEOUT_MS || "10000", 10);

const startedAt = Date.now();
let opened = 0;
let snapshots = 0;
let errors = 0;

function connectClient(index) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${WS_URL}&since=0`);
    const timer = setTimeout(() => {
      errors += 1;
      ws.terminate();
      resolve({ ok: false, index });
    }, TIMEOUT_MS);

    ws.on("open", () => {
      opened += 1;
    });

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === "snapshot") {
          snapshots += 1;
          clearTimeout(timer);
          ws.close();
          resolve({ ok: true, index, lastSequence: msg.lastSequence });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on("error", () => {
      errors += 1;
      clearTimeout(timer);
      resolve({ ok: false, index });
    });
  });
}

const results = await Promise.all(
  Array.from({ length: CLIENTS }, (_, i) => connectClient(i)),
);
const elapsedMs = Date.now() - startedAt;
const okCount = results.filter((r) => r.ok).length;

console.log(
  JSON.stringify(
    {
      clients: CLIENTS,
      opened,
      snapshots,
      ok: okCount,
      errors,
      elapsedMs,
    },
    null,
    2,
  ),
);

if (okCount < CLIENTS) {
  process.exitCode = 1;
}
