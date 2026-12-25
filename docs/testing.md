# Krikbuzz Live — Testing & Verification Report

Automated test suite powered by Node.js built-in **`node:test`** and **`node:assert/strict`** (zero external test dependencies), plus a standalone multi-client WebSocket load test script.

- **Runtime:** Node.js `v22.23.2`
- **Last Recorded Run:** `2026-12-25`
- **Result:** **18 / 18 passed** (`0` failed, `0` skipped, `1,257.97 ms`)

---

## 1. How to Run

```powershell
cd "e:\Krikbuzz Live\server"

# Build TypeScript and run all automated unit tests
npm.cmd test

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
| 1 | `moderation.fallback.test.mjs` | Moderation fallback allows normal cricket banter when Gemini is disabled | PASS | `2.11 ms` |
| 2 | `moderation.fallback.test.mjs` | Moderation fallback blocks literal and obfuscated abusive messages | PASS | `0.55 ms` |
| 3 | `prediction.scoring.test.mjs` | `getBucketForRuns` maps runs accurately (`0-5`, `6-10`, `11+`) | PASS | `1.03 ms` |
| 4 | `prediction.scoring.test.mjs` | `calculatePredictionPoints` awards `10` exact, `3` adjacent, `0` miss | PASS | `0.22 ms` |
| 5 | `redis.lock.test.mjs` | Distributed lock allows single-instance mode when `REDIS_URL` is unset | PASS | `1.52 ms` |
| 6 | `redis.lock.test.mjs` | Distributed lock fails closed when `REDIS_URL` is configured but Redis client is not ready | PASS | `0.32 ms` |
| 7 | `scoring.engine.test.mjs` | `formatOvers` formats legal balls into cricket notation | PASS | `3.74 ms` |
| 8 | `scoring.engine.test.mjs` | `calculateRunRate` and `calculateRequiredRunRate` handle zero and positive balls | PASS | `0.32 ms` |
| 9 | `scoring.engine.test.mjs` | Format defaults and bowler quota follow cricket rules | PASS | `0.25 ms` |
| 10 | `scoring.engine.test.mjs` | `isBowlerCreditedWicket` excludes `run_out` | PASS | `0.20 ms` |
| 11 | `scoring.engine.test.mjs` | Single run rotates strike and increments `legalBalls` | PASS | `0.66 ms` |
| 12 | `scoring.engine.test.mjs` | Four and six mark boundary metadata correctly | PASS | `0.27 ms` |
| 13 | `scoring.engine.test.mjs` | Wide delivery is illegal and adds extra run | PASS | `0.33 ms` |
| 14 | `scoring.engine.test.mjs` | Wide with `runsOffBat` throws `ScoringRuleError` | PASS | `0.64 ms` |
| 15 | `scoring.engine.test.mjs` | No-ball with `runsOffBat` adds both penalty and bat runs | PASS | `0.60 ms` |
| 16 | `scoring.engine.test.mjs` | 6th legal ball completes over and rotates strike | PASS | `0.61 ms` |
| 17 | `scoring.engine.test.mjs` | 10th wicket ends innings with `all_out` | PASS | `0.32 ms` |
| 18 | `scoring.engine.test.mjs` | Reaching chase target completes innings with `target_reached` | PASS | `0.21 ms` |

### Summary
```text
# tests 18
# pass 18
# fail 0
# cancelled 0
# skipped 0
# duration_ms 1257.9661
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

### Re-Run Benchmarks
```powershell
cd "e:\Krikbuzz Live\server"
node tests/stress.bench.mjs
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
