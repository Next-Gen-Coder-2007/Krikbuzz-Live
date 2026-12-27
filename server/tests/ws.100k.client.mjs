/**
 * Worker process for ws.100k.mjs:
 * Opens N real WebSocket connections to one backend instance and reports
 * open count, live ball delivery, duplicates, and server-to-client latency.
 */
import WebSocket from "ws";

const PORT = Number(process.env.TARGET_PORT);
const COUNT = Number(process.env.CLIENTS || 10000);
const LOCAL_ADDR = process.env.LOCAL_ADDR || undefined;
const BATCH = Number(process.env.BATCH || 250);
const wsUrl = `ws://127.0.0.1:${PORT}/ws?matchId=demo`;

const sockets = [];
let openCount = 0;
let failedCount = 0;
let tracking = null;

function openOne() {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl, {
      perMessageDeflate: false,
      ...(LOCAL_ADDR ? { localAddress: LOCAL_ADDR } : {}),
    });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const timer = setTimeout(() => {
      try { ws.terminate(); } catch {}
      finish(false);
    }, 15_000);

    ws.on("open", () => {
      clearTimeout(timer);
      openCount += 1;
      sockets.push(ws);
      finish(true);
    });
    ws.on("message", (raw) => {
      if (!tracking) return;
      try {
        const m = JSON.parse(String(raw));
        if (m.type === "ball" && !m.replayed && typeof m.seq === "number") {
          let rec = tracking.bySeq.get(m.seq);
          if (!rec) {
            rec = { seen: 0, dups: 0, e2eSum: 0, e2eMax: 0, sample: [] };
            tracking.bySeq.set(m.seq, rec);
          }
          if (ws.__lastTrackedSeq === m.seq) {
            rec.dups += 1;
          } else {
            ws.__lastTrackedSeq = m.seq;
            rec.seen += 1;
            if (typeof m.emittedAtMs === "number") {
              const lat = Math.max(0, Date.now() - m.emittedAtMs);
              rec.e2eSum += lat;
              if (lat > rec.e2eMax) rec.e2eMax = lat;
              if (rec.sample.length < 500) rec.sample.push(lat);
            }
          }
        }
      } catch {
        // ignore malformed
      }
    });
    ws.on("error", () => {
      clearTimeout(timer);
      finish(false);
    });
  });
}

for (let i = 0; i < COUNT; i += BATCH) {
  const n = Math.min(BATCH, COUNT - i);
  const res = await Promise.all(Array.from({ length: n }, () => openOne()));
  failedCount += res.filter((ok) => !ok).length;
}

process.send?.({
  type: "connected",
  port: PORT,
  openCount,
  failedCount,
  rssMb: Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1)),
});

process.on("message", (msg) => {
  if (msg?.cmd === "start_track") {
    tracking = { bySeq: new Map() };
  } else if (msg?.cmd === "report") {
    const seqs = [];
    if (tracking) {
      for (const [seq, rec] of tracking.bySeq.entries()) {
        seqs.push({
          seq,
          seen: rec.seen,
          dups: rec.dups,
          avgMs: rec.seen > 0 ? Number((rec.e2eSum / rec.seen).toFixed(1)) : null,
          maxMs: rec.e2eMax,
          sample: rec.sample,
        });
      }
    }
    tracking = null;
    process.send?.({ type: "report", port: PORT, openCount, seqs });
  } else if (msg?.cmd === "close") {
    for (const ws of sockets) {
      try { ws.terminate(); } catch {}
    }
    process.exit(0);
  }
});
