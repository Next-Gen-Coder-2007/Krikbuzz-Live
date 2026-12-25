/**
 * 50-client simultaneous WebSocket load + live ball fan-out verification.
 * Usage:
 *   npm run test:ws-load
 *   VERIFY_LIVE=1 node tests/ws.load.mjs   (waits for a live ball event across all connected clients)
 */
import WebSocket from "ws";

const WS_URL = process.env.WS_URL || "ws://localhost:5000/ws?matchId=demo";
const CLIENTS = Number.parseInt(process.env.CLIENTS || "50", 10);
const TIMEOUT_MS = Number.parseInt(process.env.TIMEOUT_MS || "12000", 10);
const VERIFY_LIVE = process.env.VERIFY_LIVE === "1" || process.env.VERIFY_LIVE === "true";

const startedAt = Date.now();
let opened = 0;
let snapshots = 0;
let errors = 0;

// Track per-sequence delivery across clients
const clientStates = Array.from({ length: CLIENTS }, () => ({
  connected: false,
  snapshotOk: false,
  lastSeq: 0,
  duplicates: 0,
  outOfOrder: 0,
  liveReceivedAt: new Map(), // seq -> timestamp
}));

let targetLiveSeq = null;
const sockets = [];
let resolveLive;
const liveDonePromise = new Promise((res) => {
  resolveLive = res;
});

function checkLiveComplete() {
  if (!VERIFY_LIVE || targetLiveSeq === null) return;
  const receivedCount = clientStates.filter((c) => c.liveReceivedAt.has(targetLiveSeq)).length;
  if (receivedCount >= CLIENTS) {
    resolveLive(true);
  }
}

await Promise.all(
  Array.from({ length: CLIENTS }, (_, index) =>
    new Promise((resolve) => {
      const ws = new WebSocket(`${WS_URL}&since=0`);
      sockets.push(ws);
      const state = clientStates[index];
      const timer = setTimeout(() => {
        errors += 1;
        resolve();
      }, TIMEOUT_MS);

      ws.on("open", () => {
        opened += 1;
        state.connected = true;
      });

      ws.on("message", (raw) => {
        let msg;
        try {
          msg = JSON.parse(String(raw));
        } catch {
          return;
        }

        if (msg.type === "snapshot" && !state.snapshotOk) {
          snapshots += 1;
          state.snapshotOk = true;
          state.lastSeq = Number(msg.lastSequence ?? 0);
          clearTimeout(timer);
          resolve();
        } else if (msg.type === "ball" && !msg.replayed && typeof msg.sequence === "number") {
          const seq = msg.sequence;
          if (state.liveReceivedAt.has(seq)) {
            state.duplicates += 1;
          } else {
            if (state.lastSeq > 0 && seq < state.lastSeq) {
              state.outOfOrder += 1;
            }
            state.lastSeq = Math.max(state.lastSeq, seq);
            state.liveReceivedAt.set(seq, performance.now());
            if (VERIFY_LIVE && targetLiveSeq === null) {
              targetLiveSeq = seq;
            }
            checkLiveComplete();
          }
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

const snapshotElapsedMs = Date.now() - startedAt;

let liveReport = null;
if (VERIFY_LIVE) {
  await Promise.race([
    liveDonePromise,
    new Promise((res) => setTimeout(() => res(false), TIMEOUT_MS)),
  ]);

  if (targetLiveSeq !== null) {
    const timestamps = clientStates
      .map((c) => c.liveReceivedAt.get(targetLiveSeq))
      .filter((t) => typeof t === "number")
      .sort((a, b) => a - b);
    const firstTs = timestamps[0] ?? 0;
    const spreads = timestamps.map((t) => Number((t - firstTs).toFixed(2)));
    const pct = (p) =>
      spreads[Math.min(spreads.length - 1, Math.floor(spreads.length * p))] ?? 0;

    liveReport = {
      sequence: targetLiveSeq,
      delivered: timestamps.length,
      expected: CLIENTS,
      duplicates: clientStates.reduce((sum, c) => sum + c.duplicates, 0),
      outOfOrder: clientStates.reduce((sum, c) => sum + c.outOfOrder, 0),
      fanoutSpreadMs: {
        p50: pct(0.5),
        p95: pct(0.95),
        max: spreads[spreads.length - 1] ?? 0,
      },
      withinOneSecond: (spreads[spreads.length - 1] ?? 0) <= 1000,
    };
  } else {
    liveReport = { sequence: null, note: "No live ball received within timeout window." };
  }
}

for (const ws of sockets) {
  try {
    ws.close();
  } catch {
    // ignore
  }
}

const report = {
  clients: CLIENTS,
  opened,
  snapshots,
  ok: snapshots,
  errors,
  snapshotElapsedMs,
  ...(liveReport ? { liveBallFanout: liveReport } : {}),
};

console.log(JSON.stringify(report, null, 2));

if (snapshots < CLIENTS || (liveReport && liveReport.sequence !== null && liveReport.delivered < CLIENTS)) {
  process.exitCode = 1;
}
