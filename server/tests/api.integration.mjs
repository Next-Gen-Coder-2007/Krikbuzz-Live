/**
 * End-to-end API contract integration test suite (cleans up its temporary fan user).
 * Usage: node tests/api.integration.mjs (requires server + MongoDB + Redis running)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const API_BASE = process.env.API_BASE || "http://localhost:5000/api";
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
try {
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

  await step("POST /matches/demo/chat returns HTTP 422 for abusive message", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/chat`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ message: "you fucking idiot" }),
    });
    assert.equal(r.status, 422, `Expected 422, got ${r.status}`);
    return "422 Rejected";
  });

  await step("POST /matches/demo/ask returns { answer }", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/ask`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ question: "What is the current score?" }),
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}`);
    const body = await r.json();
    assert.equal(typeof body.answer, "string");
    assert.ok(body.answer.length > 0);
    return body.answer.slice(0, 60);
  });

  await step("GET /matches/demo/predictions responds with contract", async () => {
    const r = await fetch(`${API_BASE}/matches/demo/predictions?innings=1`, {
      headers: authHeaders,
    });
    assert.equal(r.status, 200, `Expected 200, got ${r.status}`);
    const body = await r.json();
    assert.ok("matchStatus" in body && Array.isArray(body.predictions));
    return `status=${body.matchStatus}`;
  });
} finally {
  // Clean up the temporary integration-test user and any hidden chat message it created
  if (process.env.MONGODB_URI) {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      const db = mongoose.connection.db;
      const u = await db.collection("users").findOne({ email: testEmail });
      if (u) {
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
