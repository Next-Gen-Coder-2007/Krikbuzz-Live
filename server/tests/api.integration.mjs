/**
 * Complete end-to-end API & WebSocket contract integration suite.
 * Cleans up its temporary fan user, predictions, and hidden chat message afterwards.
 * Usage: node tests/api.integration.mjs (requires server + MongoDB + Redis running)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import WebSocket from "ws";

const API_BASE = process.env.API_BASE || "http://localhost:5000/api";
const WS_BASE = process.env.WS_BASE || "ws://localhost:5000/ws";
const testEmail = `itest_${Date.now()}@krikbuzz.test`;
const testPassword = "TestPassword!123";

const results = [];
async function step(name, fn) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    results.push({ name, status: "PASS", ms: Math.round(performance.now() - t0), detail });
  } catch (err) {
    results.push({
      name,
      status: "FAIL",
      ms: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

let token = "";
let nextOver = null;
let predInnings = 1;
try {
  await step("GET /api/health returns ok", async () => {
    const r = await fetch(`${API_BASE}/health`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, "ok");
    return "200 ok";
  });

  await step("Read-only Admin Demo preview allows GET /admin/stats but blocks mutations with 403", async () => {
    const demoRes = await fetch(`${API_BASE}/auth/demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "admin" }),
    });
    assert.equal(demoRes.status, 200);
    const demoBody = await demoRes.json();
    assert.equal(demoBody.readOnly, true);

    const getRes = await fetch(`${API_BASE}/admin/stats`, {
      headers: { Authorization: `Bearer ${demoBody.token}` },
    });
    assert.equal(getRes.status, 200);

    const patchRes = await fetch(`${API_BASE}/settings`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${demoBody.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ maintenanceMode: true }),
    });
    assert.equal(patchRes.status, 403);

    const simRes = await fetch(`${API_BASE}/matches/demo/simulate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${demoBody.token}` },
    });
    assert.equal(simRes.status, 403);

    const modGetRes = await fetch(`${API_BASE}/moderation/messages`, {
      headers: { Authorization: `Bearer ${demoBody.token}` },
    });
    assert.equal(modGetRes.status, 403);

    const settingsGetRes = await fetch(`${API_BASE}/settings`, {
      headers: { Authorization: `Bearer ${demoBody.token}` },
    });
    assert.equal(settingsGetRes.status, 403);

    const queuesGetRes = await fetch(`${API_BASE}/admin/queues`, {
      headers: { Authorization: `Bearer ${demoBody.token}` },
    });
    assert.equal(queuesGetRes.status, 403);

    const reservedSignupRes = await fetch(`${API_BASE}/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Attacker",
        email: "demo.admin@krikbuzz.live",
        password: "StrongPassword123",
      }),
    });
    assert.equal(reservedSignupRes.status, 403);
    return "GET stats 200 / sensitive GETs 403 / writes 403 / reserved signup 403";
  });

  await step("POST /auth/signup returns { token, user }", async () => {
    const r = await fetch(`${API_BASE}/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Integration Fan", email: testEmail, password: testPassword }),
    });
    assert.equal(r.status, 201, `Expected 201, got ${r.status}`);
    const body = await r.json();
    assert.equal(typeof body.token, "string");
    assert.equal(body.user?.email, testEmail);
    assert.equal(body.user?.role, "fan");
    return "201 OK";
  });

  await step("POST /auth/login returns { token, user }", async () => {
    const r = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}`);
    const body = await r.json();
    assert.equal(typeof body.token, "string");
    assert.equal(body.user?.email, testEmail);
    token = body.token;
    return "200 OK";
  });

  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  await step("GET /api/matches returns matches array", async () => {
    const r = await fetch(`${API_BASE}/matches?limit=5`, { headers: authHeaders });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(Array.isArray(body.matches), true);
    return `${body.matches.length} matches`;
  });

  await step("Fan cannot access POST /simulator/start (403)", async () => {
    const r = await fetch(`${API_BASE}/simulator/start`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(r.status, 403, `Expected 403, got ${r.status}`);
    return "403 Forbidden";
  });

  await step("GET /matches/demo/balls?since=0 returns balls array", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/balls?since=0`, {
      headers: authHeaders,
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}`);
    const body = await r.json();
    assert.equal(Array.isArray(body.balls), true);
    return `${body.balls.length} balls`;
  });

  await step("GET /matches/demo/predictions responds with contract", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/predictions?innings=1`, {
      headers: authHeaders,
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}`);
    const body = await r.json();
    assert.ok("matchStatus" in body && Array.isArray(body.predictions));
    if (body.inningsNumber) predInnings = body.inningsNumber;
    if (typeof body.nextPredictableOver === "number") nextOver = body.nextPredictableOver;
    return `status=${body.matchStatus}, nextOver=${nextOver ?? "none"}`;
  });

  await step("POST /matches/demo/predictions submits with innings contract", async () => {
    const targetOver = nextOver !== null ? nextOver : 19;
    const r = await fetch(`${API_BASE}/matches/demo/predictions`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ innings: predInnings, over: targetOver, bucket: "6-10" }),
    });
    assert.ok(r.status === 201 || r.status === 409, `Expected 201 or 409, got ${r.status}`);
    return `HTTP ${r.status}`;
  });

  await step("GET /matches/demo/leaderboard returns leaderboard array", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/leaderboard`, { headers: authHeaders });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(Array.isArray(body.leaderboard), true);
    return `${body.leaderboard.length} rows`;
  });

  await step("POST /matches/demo/chat returns HTTP 422 for abusive message", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/chat`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ message: "you fucking idiot" }),
    });
    assert.equal(r.status, 422, `Expected 422, got ${r.status}`);
    return "422 Rejected";
  });

  await step("POST /matches/demo/ask returns { answer } (or 503 when AI disabled)", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/ask`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ question: "What is the current score?" }),
    });
    assert.ok(r.status === 200 || r.status === 503, `Expected 200 or 503, got ${r.status}`);
    const body = await r.json();
    if (r.status === 200) {
      assert.equal(typeof body.answer, "string");
      assert.ok(body.answer.length > 0);
      return body.answer.slice(0, 60);
    }
    return "503 (AI disabled by admin)";
  });

  await step("WebSocket replay ?since=0 includes exact seq property", async () => {
    const seenSeqs = [];
    const snapSeq = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_BASE}?matchId=demo&since=0`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error("WS replay timed out"));
      }, 8000);
      ws.on("message", (raw) => {
        const msg = JSON.parse(String(raw));
        if (msg.type === "ball" && msg.replayed) {
          assert.equal(typeof msg.seq, "number", "Missing numeric seq property");
          assert.equal(msg.seq, msg.sequence, "seq must match sequence");
          seenSeqs.push(msg.seq);
        }
        if (msg.type === "snapshot") {
          clearTimeout(timer);
          ws.close();
          resolve(msg.lastSequence);
        }
      });
      ws.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    for (let i = 1; i < seenSeqs.length; i += 1) {
      assert.equal(seenSeqs[i], seenSeqs[i - 1] + 1, "Replayed seq not contiguous");
    }
    return `replayed=${seenSeqs.length}, snapSeq=${snapSeq}`;
  });
} finally {
  if (process.env.MONGODB_URI) {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      const db = mongoose.connection.db;
      const u = await db.collection("users").findOne({ email: testEmail });
      if (u) {
        await db.collection("predictions").deleteMany({ userId: u._id });
        await db.collection("chatmessages").deleteMany({ userId: u._id });
        await db.collection("users").deleteOne({ _id: u._id });
      }
      await mongoose.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}

console.log(JSON.stringify(results, null, 2));
if (results.some((r) => r.status === "FAIL")) {
  process.exitCode = 1;
}
