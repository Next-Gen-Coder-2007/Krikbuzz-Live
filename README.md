# Krikbuzz Live

**Real-time cricket match centre with AI commentary, grounded Q&A, live over predictions, moderated fan chat, and horizontally scalable WebSockets.**

Built for mobile-first live cricket: scores fan out to every connected fan in milliseconds, reconnecting clients catch up without missing a single ball, and AI enrichment runs asynchronously in BullMQ workers so Gemini or ElevenLabs latency never stalls the live feed.

---

## Highlights

- **Always-Live `demo` Match:** Auto-seeds teams/players and loops continuously with a delivery every 2–3 seconds, protected by a fail-closed Redis leader lease so multi-instance deployments never duplicate balls.
- **Sub-Second Fan-Out & Exact Replay:** Native WebSocket hub (`/ws?matchId=<id>&since=<seq>`) backed by Redis Pub/Sub and MongoDB unique `(matchId, sequence)` replay — verified locally with **50 simultaneous clients × 10 strictly consecutive deliveries (`seq 92–101`)**: **`100%` delivery (`500/500`)**, true server-to-client latency **`p50: 2 ms` / `p95: 4 ms` / `max: 6 ms`** (`emittedAtMs`), fan-out spread **`p95: 3.83 ms`**, `0` duplicates, `0` out-of-order, `0` missing.
- **Atomic Prediction Arena:** `OverLock` prevents late predictions the instant an over begins; unique compound index prevents double predictions; auto-scores `10` (exact bucket) / `3` (adjacent bucket) and updates the live leaderboard.
- **4-Queue Async Pipeline (BullMQ + Redis):** Dedicated workers for `krikbuzz-commentary`, `krikbuzz-audio`, `krikbuzz-match-summary`, and `krikbuzz-push`, with deterministic job-ID deduplication, retries, and graceful in-memory fallback.
- **Grounded AI + Voice + Bonus Features:** One-line commentary, Ask the Match (text + voice), 3-highlight innings summaries, AI chat moderation (HTTP `422`), Web Push wicket alerts, and offline-capable PWA scorecard.

---

## Quick Start

### Option 1: Docker Compose (Recommended)

```bash
cp server/.env.example server/.env   # Fill in MONGODB_URI, JWT_SECRET, and optional AI/VAPID keys
docker compose up --build
```

| Service | URL | Notes |
| --- | --- | --- |
| **Web App (Nginx)** | `http://localhost:5173` | Serves built React SPA and proxies `/api` + `/ws` to backend |
| **API Server** | `http://localhost:5000` | Express 5 + WebSocket hub + BullMQ workers |
| **Redis** | `redis://redis:6379` | Pub/Sub, rate limits, leader lease, token revocation, BullMQ |

### Option 2: Local Development

**Prerequisites:** Node.js 20+, MongoDB Atlas (or replica-set MongoDB for transactions), and Redis/Memurai (optional in single-instance dev; required for multi-instance production).

```bash
# Terminal 1 — Backend
cd server
cp .env.example .env
npm install
npm run dev

# Terminal 2 — Frontend
cd client
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`. When `AUTO_START_DEMO_SIMULATOR=true` (default), the server automatically initializes demo data and starts the always-live `demo` match on boot.

---

## Environment Configuration (`.env.example`)

Templates: [server/.env.example](server/.env.example) · [client/.env.example](client/.env.example)

| Variable | Scope | Purpose |
| --- | --- | --- |
| `PORT`, `NODE_ENV`, `CORS_ORIGIN` | Server | HTTP port (`5000`), runtime mode, allowed frontend origin(s) |
| `MONGODB_URI` | Server | MongoDB URI (replica set / Atlas required for multi-document transactions) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Server | Signing secret (min 16 chars) and token lifetime (`7d`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server | Google Gemini key & model (`gemini-2.5-flash`) — never exposed to browser |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID` | Server | ElevenLabs TTS voice commentary (`eleven_flash_v2_5`) — never exposed to browser |
| `REDIS_URL`, `BULLMQ_ENABLED` | Server | Redis URL for Pub/Sub, rate limiting, leader lease, revocation, and BullMQ |
| `BULLMQ_COMMENTARY_CONCURRENCY`, `BULLMQ_AUDIO_CONCURRENCY`, `BULLMQ_SUMMARY_CONCURRENCY` | Server | Per-worker concurrency limits (`2`, `2`, `1`) |
| `AUTO_START_DEMO_SIMULATOR` | Server | Automatically starts the looping `demo` simulator on boot (`true`) |
| `WS_MAX_TOTAL_CONNECTIONS`, `WS_MAX_CONNECTIONS_PER_IP` | Server | Edge WebSocket connection caps (`10000` / `100`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Server | Web Push keys (generate with `npx web-push generate-vapid-keys`) |
| `VITE_API_URL` | Client | Backend API base URL (`http://localhost:5000/api` locally, `/api` in Docker) |

> Real `.env` files are excluded by `.gitignore` and `.dockerignore`. Never commit credentials.

---

## Test Logins

The login page (`/login`) provides one-click **Quick Demo Access** buttons backed by `POST /api/auth/demo`:

| Role | Email | Access |
| --- | --- | --- |
| **Fan Demo** | `demo.fan@krikbuzz.live` | Live matches, replay feed, predictions, leaderboard, chat, Ask the Match |
| **Admin Demo (View)** | `demo.admin.preview@krikbuzz.live` | **Read-only preview** by default (dashboard/stats/matches/teams/players GETs only; sensitive GETs and all writes return `403`). Full write-capable `demo.admin@krikbuzz.live` requires `DEMO_ADMIN_ACCESS_KEY`. |

Demo accounts are provisioned on demand with cryptographically random 24-byte hashed passwords (no hardcoded passwords in source). Standard `POST /api/auth/signup` enforces at least 8 characters with at least one letter and one number (e.g., `TestPass123`).

---

## Required API Contract

| Endpoint | Auth | Contract |
| --- | --- | --- |
| `GET /api/health` | Public | `{ "status": "ok" }` (`GET /api/health/ready` reports DB, Redis, WS, BullMQ status) |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ "token": "...", "user": { ... } }` |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ "token": "...", "user": { ... } }` |
| `GET /api/matches` | Public | Returns list of matches (`live`, `upcoming`, `completed`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ "balls": [...] }` for every ball after `seq` (supports `:id = demo`) |
| `WS /ws?matchId=<id>&since=<seq>` | Public read-only | JSON `{ "type": "ball", "seq": <int>, ... }`; replays missed balls in order before live ones |
| `POST /api/matches/:id/predictions` | Bearer JWT | `{ innings, over, bucket }` where `bucket` ∈ `{ "0-5", "6-10", "11+" }` |
| `GET /api/matches/:id/leaderboard` | Public | Live prediction leaderboard for the match |
| `POST /api/matches/:id/chat` | Bearer JWT | `{ text }` — rate limit `5` msgs / `10s`, AI moderation blocks abuse with HTTP `422` |
| `POST /api/matches/:id/ask` | Bearer JWT | `{ question }` → `{ "answer": "..." }` grounded strictly in stored match data |
| `POST /api/matches/:id/simulate` | Admin JWT | Starts match simulation (server-side DB role check) |

Full REST documentation: [docs/api_endpoints.md](docs/api_endpoints.md)

---

## Feature Status Matrix

| Req | Feature | Status | Key Files |
| --- | --- | --- | --- |
| **M1** | Auth & Roles (`fan` / `admin` enforced server-side) | Complete | `auth.controller.ts`, `auth.middleware.ts` |
| **M2** | Sequenced Live Feed & Accurate Scorecard | Complete | `scoring.service.ts`, `scoring.engine.ts`, `ball.model.ts` |
| **M3** | Realtime WebSocket Fan-Out (<1s) & `since=<seq>` Replay | Complete | `matchSocket.ts`, `useMatchWebSocket.ts` |
| **M4** | Predictions (`OverLock`, 1/fan/over, `10/3` scoring, leaderboard) | Complete | `prediction.service.ts`, `overLock.model.ts` |
| **M5** | Fan Chat (realtime, `5/10s` Redis limit, HTTP `422` moderation) | Complete | `moderation.controller.ts`, `gemini.service.ts` |
| **M6** | Grounded AI Commentary (non-blocking) & Ask the Match | Complete | `commentary.service.ts`, `askMatch.service.ts` |
| **M7** | Mobile-First UI, States, Accessibility & AI Admin Toggles | Complete | `client/src/pages/Dashboard.tsx`, `settings.service.ts` |
| **G1** | 2-Instance Scaling via Redis Pub/Sub & Leader Lease | Complete | `matchSocket.ts`, `demoSimulator.service.ts`, `two-instance.test.mjs` |
| **G2** | AI Innings Summary (3 highlights) | Complete | `askMatch.routes.ts`, `krikbuzz-match-summary` queue |
| **Bonus** | Web Push Notifications for Wickets | Complete | `push.service.ts`, `krikbuzz-push` queue, `client/public/sw.js` |
| **Bonus** | PWA Offline Scorecard + Reconnect Sync | Complete | `client/public/sw.js`, `offlineScorecard.service.ts` |
| **Bonus** | Voice "Ask the match" (STT + ElevenLabs TTS) | Complete | `AskMatchPanel.tsx`, `askMatch.controller.ts` |

---

## Verification & Benchmark Results

```bash
cd server
npm test                       # 21/21 self-contained unit & security tests (no DB/Redis needed)
npm run test:integration       # 1/1 live two-instance Redis + MongoDB integration test
npm run test:all               # 22/22 total (unit + integration)
node tests/evidence.suite.mjs  # Live 50-client WS, replay, Redis fail-closed, duplicate-ball race
```

Verified evidence recorded in [docs/evidence.json](docs/evidence.json) and [docs/testing.md](docs/testing.md):

| Check | Result |
| --- | --- |
| **Unit & Security Suite (`npm test`)** | `21/21` passed (self-contained, no external DB/Redis) |
| **Two-Instance Integration (`npm run test:integration`)** | `1/1` passed (separate CI job with MongoDB `rs0` + Redis) |
| **Combined Suite (`npm run test:all`)** | `22/22` passed |
| **50 Simultaneous WS Clients × 10 Consecutive Balls (`seq 92–101`, localhost)** | `100%` delivered (`500/500`) · **server-to-client latency** (`emittedAtMs`): p50 `2 ms` · p95 `4 ms` · p99 `6 ms` · max `6 ms` · **fan-out spread**: p50 `1.72 ms` · p95 `3.83 ms` · max `5.7 ms` · `0` duplicates · `0` out-of-order · `0` missing |
| **Mid-Match Disconnect & Replay (`since=101` → `snapSeq=104`)** | Client 0 closed, 3 live balls arrived, reconnected: **`3` contiguous balls (`102..104`)**, `0` duplicates |
| **Redis Uninitialized Client Fail-Closed** | `acquireReturned: false`, `renewReturned: false` *(tests uninitialized client; live Redis outage test requires stopping Redis)* |
| **Concurrent Duplicate Ball Race** | `1` inserted, `1` rejected with MongoDB `E11000` |
| **Two-Instance Pub/Sub Test** | Only one simulator owns the Redis lease; fans on both instances receive identical ball sequences |

---

## AI Usage Log

### Runtime AI Models (Server-Side Only)

| Feature | Provider / Model | Grounding & Failure Policy |
| --- | --- | --- |
| Ball-by-Ball Commentary | Google Gemini (`gemini-2.5-flash`) | Generated strictly from committed ball facts; immediate deterministic fallback persisted per ball so outages/stale jobs never drop commentary |
| Ask the Match Q&A | Google Gemini (`gemini-2.5-flash`) | Receives pre-computed scorecard & ball aggregates only; refuses questions the stored data cannot answer |
| Innings Summary (3 highlights) | Google Gemini (`gemini-2.5-flash`) | Runs asynchronously via `krikbuzz-match-summary` BullMQ worker |
| Chat Moderation | Deterministic filter + Google Gemini (`gemini-2.5-flash`) | Normalizes obfuscated abuse; returns HTTP `422`; fails closed for suspicious messages if Gemini is unreachable |
| Voice Commentary & Spoken Ask | ElevenLabs (`eleven_flash_v2_5`) | Cached MP3 synthesis via `krikbuzz-audio` worker; controlled by admin voice toggle |

### Development AI Assistant
- **Google Antigravity** was used to implement the code across the frontend, backend, tests, Docker setup, and documentation under my direction. All system logic, architecture decisions, feature requirements, edge-case handling, and verification criteria were designed and instructed by me, and all endpoints, tests, and benchmarks were verified directly against the running codebase.

---

## Project Layout

```text
Krikbuzz Live/
├── client/                  # React 19 + TypeScript + Vite + Tailwind + PWA (sw.js)
├── server/
│   └── src/
│       ├── config/          # env validation, Redis clients
│       ├── controllers/     # 16 Express controllers
│       ├── middleware/      # auth, admin, rate limit, sanitization, error handler
│       ├── models/          # 12 Mongoose schemas & indexes
│       ├── queues/          # BullMQ queues (bullmq.ts) & workers (workers.ts)
│       ├── routes/          # 16 route modules mounted in server.ts
│       ├── services/        # scoring, simulator, commentary, ask, predictions, push, AI
│       ├── websocket/       # Native /ws hub with replay & Redis Pub/Sub
│       └── server.ts        # App bootstrap, middleware pipeline, graceful shutdown
├── docs/                    # api_endpoints.md, database.md, testing.md, evidence.json
├── ARCHITECTURE.md          # Detailed diagrams, route/worker maps, data model, trade-offs
├── docker-compose.yml       # Full-stack container orchestration (client, server, redis)
└── README.md
```

## Documentation Links
- [ARCHITECTURE.md](ARCHITECTURE.md) — Diagrams, middleware & route map, BullMQ workers, data model, and trade-offs.
- [docs/api_endpoints.md](docs/api_endpoints.md) — Detailed REST API contract.
- [docs/database.md](docs/database.md) — MongoDB collections and index reference.
- [docs/testing.md](docs/testing.md) — Automated tests and heavy load benchmark report.
- [docs/evidence.json](docs/evidence.json) — Machine-readable 50-client verification output.
