# Krikbuzz Live — Testing & Verification Report

Automated test suite powered by Node.js built-in **`node:test`** and **`node:assert/strict`** (zero external test dependencies), plus a standalone multi-client WebSocket load test script.

- **Runtime:** Node.js `v22.23.2`
- **Last Recorded Run:** `2026-12-26`
- **Result:** **21 / 21 unit & security tests** (`npm test`) + **1 / 1 two-instance integration test** (`npm run test:integration`) = **22 / 22 total** (`0` failed, `0` skipped)

---

## 1. How to Run

```powershell
cd "e:\Krikbuzz Live\server"

# Build TypeScript and run all 21 self-contained unit & security tests (no DB/Redis required)
npm.cmd test

# Build TypeScript and run the live two-instance integration test (requires MongoDB replica set + Redis)
npm.cmd run test:integration

# Run all 22 tests (21 unit/security + 1 two-instance integration)
npm.cmd run test:all

# Run the 50-client simultaneous WebSocket load test (with server running)
npm.cmd run test:ws-load

# Custom load test options
$env:WS_URL="ws://localhost:5000/ws?matchId=demo"
$env:CLIENTS="50"
$env:TIMEOUT_MS="10000"
npm.cmd run test:ws-load
```

---

## 2. Recorded Automated Test Results (`npm test`)

| # | Suite File | Test Case | Status | Duration |
|---|---|---|---|---|
| 1 | `auth.security.test.mjs` | `bcrypt` hashes passwords securely with cost factor 12 | PASS | `1,106.36 ms` |
| 2 | `auth.security.test.mjs` | `requireAuth` rejects missing, invalid, and expired tokens with `401` | PASS | `6.17 ms` |
| 3 | `auth.security.test.mjs` | `signAccessToken` preserves `role` and optional `readOnly` flag | PASS | `2.32 ms` |
| 4 | `moderation.fallback.test.mjs` | Moderation fallback allows normal cricket banter when Gemini is disabled | PASS | `2.11 ms` |
| 5 | `moderation.fallback.test.mjs` | Moderation fallback blocks literal and obfuscated abusive messages | PASS | `0.55 ms` |
| 6 | `prediction.scoring.test.mjs` | `getBucketForRuns` maps runs accurately (`0-5`, `6-10`, `11+`) | PASS | `1.03 ms` |
| 7 | `prediction.scoring.test.mjs` | `calculatePredictionPoints` awards `10` exact, `3` adjacent, `0` miss | PASS | `0.22 ms` |
| 8 | `redis.lock.test.mjs` | Distributed lock allows single-instance mode when `REDIS_URL` is unset | PASS | `1.52 ms` |
| 9 | `redis.lock.test.mjs` | Distributed lock fails closed when `REDIS_URL` is configured but Redis client is not ready | PASS | `0.32 ms` |
| 10 | `scoring.engine.test.mjs` | `formatOvers` formats legal balls into cricket notation | PASS | `3.74 ms` |
| 11 | `scoring.engine.test.mjs` | `calculateRunRate` and `calculateRequiredRunRate` handle zero and positive balls | PASS | `0.32 ms` |
| 12 | `scoring.engine.test.mjs` | Format defaults and bowler quota follow cricket rules | PASS | `0.25 ms` |
| 13 | `scoring.engine.test.mjs` | `isBowlerCreditedWicket` excludes `run_out` | PASS | `0.20 ms` |
| 14 | `scoring.engine.test.mjs` | Single run rotates strike and increments `legalBalls` | PASS | `0.66 ms` |
| 15 | `scoring.engine.test.mjs` | Four and six mark boundary metadata correctly | PASS | `0.27 ms` |
| 16 | `scoring.engine.test.mjs` | Wide delivery is illegal and adds extra run | PASS | `0.33 ms` |
| 17 | `scoring.engine.test.mjs` | Wide with `runsOffBat` throws `ScoringRuleError` | PASS | `0.64 ms` |
| 18 | `scoring.engine.test.mjs` | No-ball with `runsOffBat` adds both penalty and bat runs | PASS | `0.60 ms` |
| 19 | `scoring.engine.test.mjs` | 6th legal ball completes over and rotates strike | PASS | `0.61 ms` |
| 20 | `scoring.engine.test.mjs` | 10th wicket ends innings with `all_out` | PASS | `0.32 ms` |
| 21 | `scoring.engine.test.mjs` | Reaching chase target completes innings with `target_reached` | PASS | `0.21 ms` |

### Summary
```text
# tests 21
# pass 21
# fail 0
# cancelled 0
# skipped 0
# duration_ms 2527.67
```

---

## 3. Defects Caught & Fixed by This Suite

- **Obfuscated profanity bypass (`fuuuuuck`):** The initial `normalizeForModeration()` collapsed 3+ repeated letters to 2 (`$1$1` → `fuuck`), which missed `fuck`. Updated to collapse 3+ repeated letters to 1 (`$1` → `fuck`) in `server/src/services/gemini.service.ts`.
- **Test coverage verified samples:** Literal profanity (`you fucking idiot`), separated (`f.u.c.k this umpire`, `f u c k off`), leetspeak (`you b1tch`, `total a$$hole`), elongated (`fuuuuuck`), and spam URLs (`3+` links).

---

## 4. Production Build Verification

| Target | Command | Result |
|---|---|---|
| **Server** | `cd server; npm.cmd run build` | `exit 0` (`tsc`) |
| **Client** | `cd client; npm.cmd run build` | `exit 0` (`tsc -b && vite build`) |

---

## 5. Heavy Load & Concurrency Benchmarks (Measured Live)

Executed against the live Krikbuzz Live server (`http://localhost:5000`), MongoDB Atlas, and **Memurai 8.2.5** (`127.0.0.1:6379`) via `server/tests/stress.bench.mjs` and `server/tests/ws.load.mjs`.

### Best Recorded Results (`2026-12-25`)

| Benchmark | Load | Result | Errors | Latency / Elapsed |
|---|---|---|---|---|
| **WebSocket Burst (50 clients, warm)** | `50` simultaneous WS connections | **50 / 50 snapshots** | `0` | **`1,242 ms`** |
| **WebSocket Burst (100 clients, per-IP cap)** | `100` simultaneous WS connections | **100 / 100 snapshots** | `0` | **`2,523 ms`** |
| **WebSocket Multi-Page Cursor Replay** | `since=106` on 256-ball match | **150 / 150 contiguous, 0 dupes** | `0` | **`569 ms`** |
| **HTTP Readiness Burst (`/api/health/ready`)** | `100` concurrent GET requests | **100 / 100 HTTP `200`** | `0` | **`176 ms` total** (`p50 115ms` · `p95 130ms` · `p99 131ms` · `max 131ms`) |
| **Redis Distributed Lock Contention** | `20` concurrent `SET NX PX` racers | **1 winner, 19 losers** | `0` | Atomic |
| **Redis Lua Rate Limiter Atomicity** | `50` parallel requests (limit `10`) | **10 allowed, 40 blocked** | `0` | Atomic |

### Live 50-Client Ball Fan-Out Proof (`VERIFY_LIVE=1 node tests/ws.load.mjs`)
```json
{
  "clients": 50,
  "opened": 50,
  "snapshots": 50,
  "ok": 50,
  "errors": 0,
  "snapshotElapsedMs": 3542,
  "liveBallFanout": {
    "sequence": 10,
    "delivered": 50,
    "expected": 50,
    "duplicates": 0,
    "outOfOrder": 0,
    "fanoutSpreadMs": {
      "p50": 2.1,
      "p95": 3.97,
      "max": 4.1
    },
    "withinOneSecond": true
  }
}
```

### API & WebSocket Integration Tests (`node tests/api.integration.mjs`) — 12 / 12 Contract Checks

| # | Test | Result | Latency |
|---|---|---|---|
| 1 | `GET /api/health` returns `{ status: "ok" }` | **PASS** (`200 OK`) | `56 ms` |
| 2 | `POST /api/auth/signup` returns `{ token, user }` | **PASS** (`201 OK`) | `476 ms` |
| 3 | `POST /api/auth/login` returns `{ token, user }` | **PASS** (`200 OK`) | `350 ms` |
| 4 | `GET /api/matches` returns `matches[]` | **PASS** (`200 OK`, `5 matches`) | `185 ms` |
| 5 | Fan cannot access `POST /api/simulator/start` | **PASS** (`403 Forbidden`) | `69 ms` |
| 6 | `GET /api/matches/demo/balls?since=0` returns `balls[]` | **PASS** (`200 OK`, `176 balls`) | `583 ms` |
| 7 | `GET /api/matches/demo/predictions?innings=1` | **PASS** (`200 OK`, `status=live`) | `127 ms` |
| 8 | `POST /api/matches/demo/predictions` (`innings` contract) | **PASS** (`409` locked/completed over) | `231 ms` |
| 9 | `GET /api/matches/demo/leaderboard` returns `leaderboard[]` | **PASS** (`200 OK`, `1 row`) | `187 ms` |
| 10 | `POST /api/matches/demo/chat` (abusive) returns `422` | **PASS** (`422 Rejected`) | `198 ms` |
| 11 | `POST /api/matches/demo/ask` returns `{ answer }` (or `503` when AI off) | **PASS** (`503` — AI toggled off by admin) | `12 ms` |
| 12 | WebSocket replay `?since=0` verifies exact `seq === sequence` continuity | **PASS** (`176 / 176` contiguous, `snapSeq=176`) | `1,131 ms` |

### Commentary Guarantee & Demo Loop Verification
- **Forever-looping demo match:** Preserves completed match history, creates a fresh demo match after a 2-tick overview pause, rotates `cycleId`, and keeps delivering balls every 2s.
- **Startup recovery:** Retries demo simulator auto-start up to 5 times (`10s` apart) if dependencies aren't immediately ready.
- **No silent commentary drops:** `BALL_COMMENTARY` retries twice (`attempts: 2`, exponential backoff); stale jobs (`>12s`) skip Gemini and immediately persist deterministic template commentary.

### Live Gemini AI Grounded Evaluation Dataset (`node tests/ai.eval.mjs`) — PASS
Executed live on `2026-12-26` against `matchId: 6b2d1f95814ba95acf327892` (expected facts derived dynamically from stored scorecard: score `203/3`, top batter `I. Zadran (116)`, top bowler `R. Khan (2)`):

| Endpoint / Feature | Prompt | `generatedBy` | Latency | Grounded Output |
|---|---|---|---|---|
| **Ask the Match** | `"What is the current or final score?"` | **`gemini`** | **`1,966 ms`** | `"Afghanistan won by 7 wickets with innings scores of 197/4 in 20.0 overs and 203/3 in 19.3 overs."` |
| **Ask the Match** | `"Who is the top run scorer?"` | **`gemini`** | **`1,020 ms`** | `"The top run scorer is I. Zadran with 116 runs."` |
| **Ask the Match** | `"Who took the most wickets?"` | **`fallback`** *(transient Gemini `503 UNAVAILABLE`)* | **`4,303 ms`** | `"R. Khan has taken the most wickets with 2 wickets for 28 runs in 4.0 overs."` |
| **Ask the Match** | `"What is the stadium ticket price in rupees?"` | **`fallback`** | **`1 ms`** | Refused: `"I can only answer verified stats from this match right now..."` |
| **Innings 1 Summary** | Innings 1 (`matchId: 6b2d1f95814ba95acf327892`) | **`gemini`** | **`4,049 ms`** | `3` grounded highlights, max **`73` chars** (`<= 110` limit) |

### Concurrent Prediction Locking & Multi-User Leaderboard Proof (`node tests/prediction.concurrency.mjs`) — PASS
Executed with live MongoDB Atlas replica-set transactions (all temporary test users/locks/predictions cleaned up in `finally`):

```json
{
  "status": "PASS",
  "overLockRace": {
    "lockOutcome": "locked",
    "predOutcome": "rejected_locked",
    "finalLocked": true
  },
  "duplicatePredictionRejected11000": true,
  "actualRunsScored": 9,
  "actualBucket": "6-10",
  "leaderboard": [
    { "rank": 1, "user": "PredUser B", "points": 10 },
    { "rank": 2, "user": "PredUser A", "points": 3 },
    { "rank": 3, "user": "PredUser C", "points": 3 }
  ]
}
```

### Two-Instance Live Integration Proof (`node tests/two-instance.test.mjs`) — PASS
Spawned two real backend processes (`PORT=5011` and `PORT=5012`) with `INSTANCE_COUNT=2` and `AUTO_START_DEMO_SIMULATOR=true` sharing MongoDB Atlas + Memurai 8.2.5:

```json
{
  "status": "PASS",
  "ports": [5011, 5012],
  "sharedLiveBallSeq": 1,
  "crossInstanceDeliveryDeltaMs": 1.34,
  "distributedLockBlockedSecondSimulator": true,
  "instanceASeqs": [1],
  "instanceBSeqs": [1]
}
```
- Both instances booted cleanly and reported `/api/health/ready` `200` with `redis.ready: true`.
- Fail-closed distributed Redis lock blocked the second simulator (`distributedLockBlockedSecondSimulator: true`).
- Client A (`ws://localhost:5011`) and Client B (`ws://localhost:5012`) received the exact same live ball sequence (`seq: 1`) with **`1.34 ms`** cross-instance delivery delta via Redis Pub/Sub.

### Full-Match Reconciliation & Concurrent Duplicate-Insert Proof (`node tests/scoring.concurrency.mjs`)
```json
{
  "status": "PASS",
  "matchId": "6b2d1f95814ba95acf327892",
  "title": "England vs Afghanistan — Live Demo T20",
  "matchStatus": "completed",
  "totalBallsVerified": 256,
  "inningsVerified": 2,
  "sequenceGaps": 0,
  "duplicateSequences": 0,
  "inningsRunsReconciled": true,
  "inningsLegalBallsReconciled": true,
  "concurrentDuplicateInsertsRejected11000": 2
}
```

### Exact Live Replay Proof (`matchId: 6b2d1f95814ba95acf327892`)
```json
{
  "matchId": "6b2d1f95814ba95acf327892",
  "totalBalls": 256,
  "since": 106,
  "snapSeq": 256,
  "replayedCount": 150,
  "expectedCount": 150,
  "contiguous": true,
  "duplicates": 0,
  "elapsedMs": 569
}
```

### Heavy Audit & Security Boundary Results (`server/tests/heavy.audit.mjs`)

| Test | Load / Probe | Result | Status |
|---|---|---|---|
| **WS Per-IP Cap Enforcement** | `115` simultaneously held sockets (`MAX_CONNECTIONS_PER_IP = 100`) | **`100` open**, **`15` rejected with `1008`**, `0` other errors | PASS |
| **HTTP Heavy Burst (`/api/health/ready`)** | `200` concurrent GETs | **`200 / 200 HTTP 200`** in `435 ms` (**`460 req/s`**, `p50 321ms`, `p95 350ms`, `p99 352ms`, `max 353ms`) | PASS |
| **Redis Pub/Sub Fan-Out Latency** | `100` round-trip messages | **`p50 0.31 ms`**, **`p95 0.54 ms`**, **`max 1.00 ms`** | PASS |
| **Redis Binary MP3 Cache (`100 KB`)** | `HSET` + `HGETBUFFER` + `TTL` | Byte-for-byte intact, `write 3.82 ms`, `read 0.67 ms`, `TTL 60s` | PASS |
| **Security Probe: Unauth Admin Stats** | `GET /api/admin/stats` (no JWT) | **`401 Unauthorized`** | PASS |
| **Security Probe: Unauth Queue Inspector** | `GET /api/admin/queues` (no JWT) | **`401 Unauthorized`** | PASS |
| **Security Probe: Unauth Chat Post** | `POST /api/matches/demo/chat` (no JWT) | **`401 Unauthorized`** | PASS |
| **Security Probe: NoSQL Query Injection** | `GET /api/matches?$gt=1` | **`400 Bad Request`** (`sanitizeRequest`) | PASS |
| **Security Probe: Invalid WS `matchId`** | `ws://localhost:5000/ws?matchId=not-a-valid-id` | Closed with **`1008`** | PASS |

### Real Concurrency Bug Caught & Fixed During Heavy Audit
- **WebSocket Per-IP Cap TOCTOU Race (`server/src/websocket/matchSocket.ts`):** Under `115` simultaneous `matchId=demo` connections, the server previously checked `ipConnections` *before* `await demoResolver()` and incremented it *after*, allowing all `115` sockets past the `100`-per-IP limit. Fixed by reserving the slot synchronously (`reserveConnectionSlot()`) before any `await` with idempotent cleanup on close/error/early exit. Re-tested: **`100` accepted, `15` rejected with `1008`**.

### Stepped High-Scale WebSocket Benchmark (`node tests/ws.scale.mjs`, `2026-12-27`, localhost)

Measured on **AMD Ryzen 7 7435HS (8C/16T, 15.8 GB RAM)** against a single Node.js process with raised WS safety caps (`WS_MAX_TOTAL_CONNECTIONS` / `WS_MAX_CONNECTIONS_PER_IP`):

| Tier | Open Clients | Failed Connects | Connect Time | Delivered (`emittedAtMs`) | `p50` | `p95` | `max` | Server RSS | `KB / socket` |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **1,000** *(before snapshot cache)* | `1,000` | `0` | `0.88 s` | `2 / 1,000` (`0.2%`) | `8,873 ms` | `8,882 ms` | `8,882 ms` | `175.9 MB` | `180.1 KB` |
| **1,000** *(after snapshot cache)* | **`1,000`** | **`0`** | `0.65 s` | **`1,000 / 1,000` (`100%`)** | **`13 ms`** | **`24 ms`** | **`25 ms`** | **`159.1 MB`** | `162.9 KB` |
| **5,000** *(after snapshot cache)* | **`5,000`** | **`0`** | `2.18 s` | **`4,998 / 5,000` (`99.96%`)** | **`90 ms`** | **`174 ms`** | **`180 ms`** | **`225.4 MB`** | **`46.2 KB`** |
| **10,000** *(after snapshot cache)* | **`10,000`** | **`0`** | `2.43–4.34 s` | *(no live ball delivered in 35s window)* | — | — | — | **`242.1–307.1 MB`** | **`24.8–31.4 KB`** |

**What we discovered & fixed:**
- Holding **10,000 open sockets** succeeded with **`0` failures** and only **`242–307 MB` RAM (`24.8–31.4 KB/socket`)**.
- What actually broke first at `1,000+` simultaneous connects was the **MongoDB snapshot thundering herd** (`Ball.findOne` + `Innings.find` fired per connecting socket). Adding a **single-flight coalesced snapshot cache** (`1,500 ms` TTL, invalidated on new ball) in `server/src/websocket/matchSocket.ts` boosted 1,000-client delivery from **`0.2%` → `100%`** (`p95: 8,882 ms → 24 ms`) and delivered **`4,998 / 5,000` (`99.96%`)** at **`174 ms` p95 / `180 ms` max**.

### 10-Instance Real Cluster Ceiling Test (`node tests/ws.100k.mjs`, `2026-12-27`, Windows)

Launched **10 real Node.js backend instances** (`ports 5101..5110`, Redis Pub/Sub + single leader simulator lease) and **10 separate load-generator worker processes** targeting **`100,000` (1 lakh)** total WebSockets:

| Metric | Measured Result |
| --- | --- |
| **Backend Instances Ready** | **`10 / 10`** (`ports 5101..5110`) |
| **Target Total Clients** | `100,000` (`10 × 10,000`) |
| **Total Open Sockets Achieved** | **`16,042`** (`~1,484–1,674` per instance) |
| **Connect Wall Time** | `8.55 s` |
| **Total Server RAM (10 instances)** | **`1,626.4 MB`** (`~1.6 GB`) |
| **Total Client RAM (10 workers)** | **`1,412.2 MB`** (`~1.4 GB`) |
| **OS Ephemeral Port Pool (`netsh`)** | `Start Port: 49152` · **`Number of Ports: 16,384`** *(exact ceiling hit: `16,042` + ~342 active OS/DB/Redis ports)* |

**What this proves honestly:**
- **Single-process Node.js delivery:** **`1,000 / 1,000` (`100%`, `p95: 24 ms`, `max: 25 ms`)** and **`4,998 / 5,000` (`99.96%`, `p95: 174 ms`, `max: 180 ms`)** — **5.7× under** the `1,000 ms` requirement.
- **Why 100,000 stopped at `16,042` on this Windows laptop:** Windows TCPIP's default global dynamic port pool is **`16,384` ports** (`49152–65535`). Every single one of the 10 backend instances accepted ~1,600 sockets cleanly until the **Windows OS itself ran out of outbound TCP ports** — Node.js, Redis, and MongoDB did **not** crash.
- **Cluster sizing for 100,000 (1 lakh) concurrent fans in production (Linux/cloud):** **`12–20` stateless Node.js pods** × `5,000–8,500` sockets/pod behind an L7 load balancer sharing **Redis Pub/Sub + BullMQ** (**~2.5–4.5 GB total Node.js RAM** across the cluster). Validate the full 100k live fan-out from multiple cloud Linux load-generator machines (`k6` / `Artillery`).

### Re-Run Benchmarks
```powershell
cd "e:\Krikbuzz Live\server"
node tests/stress.bench.mjs
node tests/heavy.audit.mjs
# or 50-client WS-only burst:
npm.cmd run test:ws-load
```

---

## 6. Redis & BullMQ Live Verification Checklist

Verified locally against **Memurai 8.2.5** (`127.0.0.1:6379`) via **Admin → Analytics → Inspect Details** (`GET /api/admin/queues`):
- Redis status: **`Connected`** (`1.32M` memory, `10` clients, `13` keys, `12h 6m` uptime)
- Connection breakdown: `1 cmd` + `1 pub` + `1 sub` + `1 BullMQ producer` + `3 × 2 BullMQ worker connections` = **`10`**
- `GET /api/health/ready` returns `503 degraded` when `REDIS_URL` is configured but unavailable
- Admin **ElevenLabs Voice** toggle verified on both audio endpoints (`503`) and Fan Dashboard UI without affecting text commentary persistence on reload (`GET /api/matches/:matchId/commentary`)
