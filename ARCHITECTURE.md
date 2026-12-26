# Krikbuzz Live — Architecture

Production architecture, end-to-end request/event flows, API route analysis, BullMQ worker topology, data model, and engineering trade-offs — verified directly against the codebase.

---

## 1. End-to-End System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend SPA (React 19 + TypeScript + Vite + PWA)"]
        FAN["Fan Match Centre (/dashboard/*)\nLive Scoreboard · Ball Timeline · Predictions\nLeaderboard · Chat · Ask the Match (Text + Voice)"]
        ADMIN["Admin Console (/admin/*)\nTeams · Players · Matches · Live Scoring\nSimulator · Moderation · BullMQ Inspector · AI Toggles"]
        WS_HOOK["useMatchWebSocket\nseq cursor · pending Map buffer\nauto-reconnect replay · offline sync"]
        SW["Service Worker (sw.js) + IndexedDB\nOffline scorecard cache · Web Push click handler"]
        AXIOS["Axios Client\nkb_token cookie -> Authorization: Bearer"]
    end

    subgraph Edge["Express 5 Middleware Pipeline (server/src/server.ts)"]
        SEC["Helmet · CORS · Cookie Parser\nbodyParser (1MB) · sanitizeRequest · apiRateLimiter"]
        BYPASS["Public / Always-Available Routes\n/api/health · /api/auth · /api/settings"]
        MAINT["Maintenance Mode Guard\n503 for non-admins when enabled"]
        AUTH["requireAuth / requireAdmin\nBearer JWT -> Redis revocation -> DB role check"]
    end

    subgraph Services["Domain Services Layer (server/src/services/*)"]
        SCORING["scoring.service.ts + scoring.engine.ts\nMongoDB Tx · OverLock · legal-ball overs · CRR/RRR"]
        SIM["demoSimulator.service.ts\nLooping 'demo' match · Redis leader lease"]
        PRED["prediction.service.ts\nAtomic lock · exact(10) / adjacent(3) scoring"]
        ASK["askMatch.service.ts\nScorecard-grounded Q&A + innings summary"]
        COMM["commentary.service.ts\nGuaranteed fallback + Gemini upgrade"]
        MOD["moderation.controller.ts\nRedis Lua (5 msg / 10s) · filter + Gemini"]
        PUSH_SVC["push.service.ts\nVAPID send + eventId dedupe"]
        SET_SVC["settings.service.ts\n10s TTL cache + Redis invalidation"]
        WS_HUB["WebSocket Hub (/ws?matchId=...&since=...)\nSnapshot · contiguous replay · backpressure"]
    end

    subgraph Queues["BullMQ Queues & Workers (Dedicated ioredis: maxRetriesPerRequest: null)"]
        direction LR
        Q_COMM["krikbuzz-commentary\njobId dedupe · prio 1..10 · 3 retries\nWorker: concurrency=2 (env)"]
        Q_AUDIO["krikbuzz-audio\nLRU/Redis MP3 cache · 2 retries\nWorker: concurrency=2 (env)"]
        Q_SUM["krikbuzz-match-summary\nMatch wrap-up · prio 1 · 3 retries\nWorker: concurrency=1 (env)"]
        Q_PUSH["krikbuzz-push\nWicket push · prio 1 · 2 retries\nWorker: concurrency=2"]
    end

    subgraph Data["Persistence & Coordination"]
        MONGO[("MongoDB (12 Collections)\nAuthoritative Event Store")]
        REDIS[("Redis / Memurai\nPub/Sub · Lua Rate Limit · Leader Lease\nToken Revocation · Audio Cache · BullMQ")]
    end

    subgraph External["External APIs (Server-Side Only)"]
        GEMINI["Google Gemini\ngemini-2.5-flash"]
        ELEVEN["ElevenLabs TTS\neleven_flash_v2_5"]
        WEBPUSH["Browser Push Services\nVAPID / web-push"]
    end

    FAN & ADMIN --> AXIOS --> SEC
    SEC --> BYPASS
    SEC --> MAINT --> AUTH
    FAN & ADMIN --> WS_HOOK <-->|"WebSocket /ws"| WS_HUB
    SW --- FAN

    AUTH --> SCORING & SIM & PRED & ASK & MOD & SET_SVC & PUSH_SVC
    SIM -->|"every 2s-3s"| SCORING

    SCORING -->|"1. Tx Commit"| MONGO
    SCORING -->|"2. Live Broadcast"| WS_HUB
    SCORING -->|"3. Async Enqueue"| Q_COMM & Q_SUM & Q_PUSH
    SCORING -->|"4. Lock / Score"| PRED

    Q_COMM --> COMM --> GEMINI
    COMM --> MONGO
    COMM -->|"COMMENTARY_GENERATED"| WS_HUB
    COMM -->|"Voice-worthy events"| Q_AUDIO

    Q_AUDIO --> ELEVEN
    Q_AUDIO -->|"COMMENTARY_AUDIO_READY"| WS_HUB
    Q_SUM --> COMM
    Q_PUSH --> PUSH_SVC --> WEBPUSH

    Q_COMM & Q_AUDIO & Q_SUM & Q_PUSH <--> REDIS
    WS_HUB <-->|"Pub/Sub krikbuzz:match:*"| REDIS
    WS_HUB -->|"Authoritative Replay"| MONGO
    ASK & MOD --> GEMINI
    MOD --> REDIS
    SET_SVC --> MONGO
```

> **In-memory fallback:** When `REDIS_URL` is unset or `BULLMQ_ENABLED=false` (single-instance dev), `commentary.queue.ts` and `commentaryAudio.queue.ts` degrade to bounded in-memory queues without crashing the server. Multi-instance production requires Redis.

---

## 2. Express API Route Map & Middleware Order

Every request passes through `helmet` → `cors` → `cookieParser` → `bodyParser.json (1MB)` → `sanitizeRequest` → `apiRateLimiter`.

### Pre-Maintenance Routes (Always Accessible)
| Mount Path | Route File | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `health.routes.ts` | Public | `GET /` (`{ "status": "ok" }`), `GET /ready` (DB, Redis, WS, BullMQ, AI metrics; `503` when draining) |
| `/api/auth` | `auth.routes.ts` | Public / Bearer | `POST /signup`, `POST /login`, `POST /demo`, `GET /me`, `POST /logout` (Redis token revocation) |
| `/api/settings` | `settings.routes.ts` | Public read / Admin write | Public runtime toggles (AI flags, ElevenLabs voice) and admin settings updates |

### Maintenance-Guarded Routes (`503` for non-admins when `maintenanceMode` is on)
| Mount Path | Route File | Key Endpoints & Access |
| --- | --- | --- |
| `/api/matches` | `match.routes.ts` | `GET /` (**Public**), `GET /:id` (Auth), `POST/PATCH/DELETE` (**Admin**) |
| `/api/matches` | `scoring.routes.ts` | `GET /:matchId/balls?since=<seq>` (**Public**), `GET /:matchId/scorecard` & `/innings` (Auth), ball/innings writes (**Admin**) |
| `/api/matches` | `commentary.routes.ts` | Commentary history & ElevenLabs audio clips (Auth) |
| `/api/matches` | `askMatch.routes.ts` | `POST /:matchId/ask` (Auth), `POST /:matchId/ask/audio` (Auth), `GET /:matchId/innings/:inningsNumber/summary` (Auth) |
| `/api/matches` | `prediction.routes.ts` | `GET /:matchId/leaderboard` (**Public**), `GET/POST /:matchId/predictions` (Auth) |
| `/api/matches` | `moderation.routes.ts` (`matchChatRouter`) | `GET /:matchId/chat`, `POST /:matchId/chat` (Auth, Redis rate limit `5/10s`, HTTP `422` block) |
| `/api/matches` | `simulator.routes.ts` (`matchSimulateRouter`) | `POST /:matchId/simulate` (**Admin only**) |
| `/api/predictions` | `prediction.routes.ts` (`leaderboardRouter`) | `GET /leaderboard` (**Public**) |
| `/api/moderation` | `moderation.routes.ts` | `POST /messages` (Auth), `GET/PATCH/DELETE /messages` (**Admin**) |
| `/api/simulator` | `simulator.routes.ts` | `GET /status`, `POST /start`, `POST /stop`, `POST /restart` (**Admin**) |
| `/api/push` | `push.routes.ts` | Web Push VAPID public key, subscribe, unsubscribe |
| `/api/admin` | `admin.routes.ts` | Analytics, Redis/BullMQ queue inspector, admin controls (**Admin**) |
| `/api/teams`, `/api/players`, `/api/uploads`, `/api/users` | Respective route files | Master data, media uploads, and user management |

All match-scoped routes call `resolveMatchIdOrDemo()`, so `:id = demo` always resolves to the currently active looping demo match.

---

## 3. BullMQ Worker & Queue Architecture

All queues and workers live in [bullmq.ts](server/src/queues/bullmq.ts) and [workers.ts](server/src/queues/workers.ts). Each worker gets its own dedicated `ioredis` connection (`maxRetriesPerRequest: null`, `enableReadyCheck: false`) so blocking worker pops never interfere with Pub/Sub, rate limiting, or simulator leases.

| Queue Name | Worker Function | Concurrency (env) | Attempts & Backoff | Job Deduplication & Priority |
| --- | --- | --- | --- | --- |
| `krikbuzz-commentary` | `runBallCommentaryJob` (`commentary.service.ts`) | `BULLMQ_COMMENTARY_CONCURRENCY` (default `2`) | `3` · exp `1000ms` | `commentary__<matchId>__<seq>__<type>` · Priority `1` (wicket/result) → `2` (boundary) → `3` (innings summary) → `4` (over summary) → `5` (partnership) → `6` (situation) → `10` (routine ball) |
| `krikbuzz-audio` | `runCommentaryAudioJob` (`commentaryAudio.queue.ts`) | `BULLMQ_AUDIO_CONCURRENCY` (default `2`) | `2` · exp `800ms` | Synthesizes ElevenLabs MP3 for voice-worthy commentary & caches audio |
| `krikbuzz-match-summary` | `runMatchResultWrapUpJob` (`commentary.service.ts`) | `BULLMQ_SUMMARY_CONCURRENCY` (default `1`) | `3` · exp `1500ms` | Generates 3-highlight wrap-up & optional audio after match/innings completion |
| `krikbuzz-push` | `runWicketPushJob` (`push.service.ts`) | `2` | `2` · exp `1000ms` | `push__<eventId>` · Priority `1` · Sends VAPID Web Push on wickets |

**Retention policy:** Completed jobs retained for `600s` (max `200`); failed jobs retained for `3600s` (max `200`) for inspection in the Admin Redis/BullMQ Inspector (`/api/admin`).

**Stale-job guarantee:** Even if a routine `BALL_COMMENTARY` job is delayed behind a burst, `runBallCommentaryJob` never silently drops commentary — it skips the Gemini call and persists deterministic template commentary immediately.

---

## 4. Real-Time Scoring, AI Pipeline & Reconnect Replay Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Sim as Admin / demoSimulator
    participant API as scoring.service.ts
    participant DB as MongoDB (Tx)
    participant WS as WebSocket Hub + Redis
    participant BQ as BullMQ Workers
    participant AI as Gemini / ElevenLabs / Push
    participant Fan as Fan Client

    Sim->>API: Record delivery
    API->>DB: Transaction (OverLock + Ball + Innings + Match)
    DB-->>API: Commit OK (unique matchId + seq)
    API-->>Sim: 201 Created { ball, innings }

    par Non-blocking real-time fan-out
        API->>WS: Broadcast { type: "ball", seq, ... }
        WS-->>Fan: Local room + Redis Pub/Sub (p95 < 1ms)
    and Async enrichment
        API->>BQ: Enqueue commentary (+ push if wicket / summary if over/end)
        BQ->>AI: Gemini commentary / ElevenLabs MP3 / VAPID Push
        AI-->>BQ: Result (or deterministic fallback on error/stale)
        BQ->>DB: Persist commentary (unique matchId+seq+type)
        BQ->>WS: Emit COMMENTARY_GENERATED / COMMENTARY_AUDIO_READY
        WS-->>Fan: Live enrichment update
    end

    Note over Fan,WS: Reconnect after network drop (last seq = 138)
    Fan->>WS: Connect /ws?matchId=demo&since=138
    WS->>WS: state = "synchronizing" (buffer live events)
    WS->>DB: Fetch balls where seq > 138 ORDER BY seq ASC
    DB-->>WS: [139, 140]
    WS-->>Fan: Replay 139, 140 in exact order
    WS->>WS: Flush buffered live events with seq > 140
    WS->>WS: state = "live"
```

---

## 5. Data Model (12 MongoDB Collections)

| Collection (`server/src/models/*`) | Purpose | Key Indexes / Integrity Constraints |
| --- | --- | --- |
| `users` (`user.model.ts`) | Fan & admin accounts | Unique `email`; bcrypt cost `12`; DB role re-check on admin routes |
| `teams` (`team.model.ts`) | Active cricket teams | Team identity & metadata |
| `players` (`player.model.ts`) | Squad rosters | Indexed by `teamId` |
| `matches` (`match.model.ts`) | Match lifecycle & result | Status index; `:id = demo` resolves to active looping demo match |
| `innings` (`innings.model.ts`) | Runs, wickets, legal balls, summary | Unique `(matchId, inningsNumber)` |
| `balls` (`ball.model.ts`) | Authoritative delivery log | Unique `(matchId, sequence)` + unique `(matchId, clientEventId)` idempotency |
| `overlocks` (`overLock.model.ts`) | Atomic over-start lock | Unique `(matchId, inningsNumber, over)` |
| `predictions` (`prediction.model.ts`) | Fan over-bucket predictions | Unique `(userId, matchId, inningsNumber, over)` (no double predictions) |
| `chatmessages` (`chatMessage.model.ts`) | Moderated match chat | Indexed by `(matchId, createdAt)` |
| `commentaries` (`commentary.model.ts`) | Ball & match commentary | Unique `(matchId, eventSequence, type)` |
| `pushsubscriptions` (`pushSubscription.model.ts`) | Browser Web Push endpoints | Unique `endpoint` |
| `appsettings` (`settings.model.ts`) | Runtime feature flags & maintenance mode | Cached 10s in memory + Redis invalidation |

---

## 6. Key Engineering Trade-offs

| Topic | Decision | Rationale & Trade-off |
| --- | --- | --- |
| **Event store vs Pub/Sub** | MongoDB `balls` is authoritative; Redis Pub/Sub only accelerates fan-out | Pub/Sub is ephemeral. Storing unique `(matchId, sequence)` guarantees exact replay across disconnects, Redis restarts, or pod crashes. |
| **Non-blocking AI** | Immediate deterministic fallback + async BullMQ Gemini jobs | Gemini/ElevenLabs latency or outages never delay scoring transactions or violate the 3s demo delivery SLA. |
| **Anti-hallucination** | Scorecard aggregates injected as strict context to `gemini-2.5-flash` | LLM never invents stats; unanswerable questions return `"I cannot determine that from the available match data."` |
| **Redis connection isolation** | Separate `ioredis` connections for Pub/Sub, commands, and each BullMQ worker | Prevents blocking `BRPOPLPUSH`/worker pops from stalling live WebSocket fan-out or rate limiting. |
| **Distributed simulator lock** | Fail-closed Redis lease in `demoSimulator.service.ts` | Prevents split-brain duplicate balls when running 2+ backend instances. Fails closed if Redis drops. |
| **Auth token (`kb_token`)** | Frontend JS cookie `kb_token` + `Authorization: Bearer` header | Matches Bearer-token API contract and avoids RFC 6265 collisions with legacy `HttpOnly` `token` cookies. Requires Helmet CSP + sanitization for XSS hygiene. |
| **Public read routes** | `GET /api/matches`, `/balls`, `/leaderboard` are public | Enables immediate scoreboard access and unauthenticated evaluator reads while protecting all mutations, chat, predictions, ask, and simulate. |
| **What breaks first at 100,000 fans** | Single-node OS sockets/RAM, repeated JSON serialization CPU, MongoDB replay storms | Scale path: (1) horizontally scale WS pods behind L7 LB + Redis Pub/Sub / sharded channels; (2) pre-serialize each ball once per broadcast; (3) Redis hot-cache of last N balls & scorecard to absorb reconnect storms; (4) dedicated pub/sub gateway (Envoy/NATS) at edge. |

---

## 7. Graceful Shutdown Sequence (`SIGINT` / `SIGTERM`)

Implemented in [server.ts](server/src/server.ts#L139-L185) with a 10-second forced-exit safety guard:
1. Set `shuttingDown = true` → `/api/health/ready` immediately returns `503 { status: "draining" }`.
2. Stop the demo simulator (`stopDemoSimulator()`) and release the Redis leader lease.
3. Close all active WebSocket clients with code `1001` (with `1.5s` terminate fallback) **before** waiting on `httpServer.close()`.
4. Stop accepting new HTTP connections, finish in-flight requests.
5. Drain and close BullMQ workers & queues, then disconnect MongoDB and Redis, and exit `0`.
