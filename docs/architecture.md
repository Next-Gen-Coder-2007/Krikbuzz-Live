# Krikbuzz Live — System Architecture

Production-grade, code-verified architecture for **Krikbuzz Live** — a real-time cricket scoring engine, distributed WebSocket broadcaster, BullMQ + Redis asynchronous job pipeline, Gemini AI commentary platform, ElevenLabs HD voice studio, live prediction arena, and moderated fan chat system.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend SPA (React 19 + TypeScript + Vite)"]
        FAN["Fan Dashboard (/dashboard/*)\nLive Match Centre, Predictions & Leaderboard,\nFan Chat, Ask the Match AI, Voice Player"]
        ADMIN["Admin Console (/admin/*)\nTeams, Players, Matches, Live Scoring,\nSimulator, Moderation, Analytics (BullMQ), Settings"]
        WS_HOOK["useMatchWebSocket\nContiguous seq cursor, pending Map buffer,\nexplicit recovering state + backoff"]
        VOICE["useVoiceCommentary\nElevenLabs HD HTMLAudioElement,\npriority queue & replayable match wrap-up"]
        AXIOS["Axios API Client\nwithCredentials: true (HttpOnly JWT)"]
    end

    subgraph Edge["Express 5 Security & Runtime Middleware"]
        HELMET["Helmet + CORS + Cookie Parser"]
        SAN["sanitizeRequest + 1MB Body Limit"]
        RL["apiRateLimiter / authRateLimiter"]
        MAINT["Maintenance Mode Guard\n(503 for non-admins when enabled)"]
        AUTH["requireAuth / requireAdmin\n(HttpOnly cookie or Bearer JWT)"]
    end

    subgraph Core["Node.js + Express 5 + TypeScript Backend"]
        REST["15 REST Route Modules\n(/api/*)"]
        SCORING["Scoring Engine & Service\n(MongoDB Transactions + OverLock)"]
        SIM["Demo Match Simulator\n(Leader-locked, 2s–10s interval)"]
        PRED["Prediction Service\n(Atomic OverLock + Auto-scoring)"]
        ASK["Ask the Match AI\n(Scorecard-grounded Q&A)"]
        MOD["Chat Moderation Service\n(Lua rate limit + Gemini screening)"]
        SET["Runtime Settings Service\n(10s TTL cached global config)"]
        WS_SRV["Native WebSocket Server (/ws)\nUnbounded cursor replay, buffer flush\ncontinuity check, backpressure (4008)"]
    end

    subgraph Jobs["BullMQ + Redis Async Job Pipeline (In-Memory Fallback)"]
        Q_COMM["Queue: krikbuzz-commentary\nPriority 1..10 · Deduplicated jobId\nStale BALL_COMMENTARY drop (>12s)"]
        Q_AUDIO["Queue: krikbuzz-audio\nPriority 1..10 · LRU MP3 cache\n(60 clips / 10m TTL)"]
        Q_SUM["Queue: krikbuzz-match-summary\nDelayed 1500ms · Priority 1\n3 retries w/ exponential backoff"]
        W_COMM["Commentary Worker\n(concurrency: BULLMQ_COMMENTARY_CONCURRENCY)"]
        W_AUDIO["Audio Worker\n(concurrency: BULLMQ_AUDIO_CONCURRENCY)"]
        W_SUM["Match Summary Worker\n(concurrency: BULLMQ_SUMMARY_CONCURRENCY)"]
    end

    subgraph Data["Data & Coordination Layer"]
        MONGO[("MongoDB Atlas\n11 Mongoose Collections\nAuthoritative Event Store")]
        REDIS[("Redis / Memurai\nPub/Sub · Lua Rate Limit · Leader Lease\nBullMQ Dedicated Connections")]
    end

    subgraph External["External AI & Voice APIs (Server-Side Only)"]
        GEMINI["Google Gemini API\n(gemini-2.5-flash)\nCommentary, Q&A, Moderation"]
        ELEVEN["ElevenLabs TTS API\n(eleven_flash_v2_5)\nExpressive MP3 Commentary"]
    end

    FAN & ADMIN --> AXIOS --> HELMET --> SAN --> RL --> MAINT --> AUTH --> REST
    FAN & ADMIN --> WS_HOOK <-->|"WebSocket /ws?matchId=...&since=..."| WS_SRV
    WS_HOOK --> VOICE

    REST --> SCORING & SIM & PRED & ASK & MOD & SET
    SCORING -->|"1. Transaction Commit"| MONGO
    SCORING -->|"2. Post-Commit Broadcast"| WS_SRV
    SCORING -->|"3. Async Fire-and-Forget"| Q_COMM & Q_SUM
    SCORING -->|"4. Async Lock / Score"| PRED
    SIM --> SCORING

    Q_COMM --> W_COMM --> GEMINI
    W_COMM --> MONGO
    W_COMM -->|"COMMENTARY_GENERATED"| WS_SRV
    W_COMM -->|"Voice-worthy events only"| Q_AUDIO

    Q_AUDIO --> W_AUDIO --> ELEVEN
    W_AUDIO -->|"COMMENTARY_AUDIO_READY"| WS_SRV

    Q_SUM --> W_SUM --> GEMINI
    W_SUM --> Q_AUDIO
    W_SUM --> MONGO

    Q_COMM & Q_AUDIO & Q_SUM <-->|"bull:krikbuzz-*"| REDIS
    W_COMM & W_AUDIO & W_SUM <-->|"maxRetriesPerRequest: null"| REDIS

    ASK --> GEMINI
    MOD --> GEMINI
    MOD --> REDIS
    MOD --> MONGO
    SIM --> REDIS
    WS_SRV <-->|"Pub/Sub krikbuzz:match:*"| REDIS
    WS_SRV -->|"Authoritative Replay"| MONGO
    SET --> MONGO
```

### Architectural Invariants
1. **Zero AI Blocking on Scoring:** Neither Gemini AI nor ElevenLabs TTS ever executes inside a MongoDB scoring transaction or the 2-second ball simulator loop.
2. **Authoritative Event Store:** MongoDB is the single source of truth for deliveries (`balls` collection with unique `{ matchId, sequence }`). Redis Pub/Sub is a fan-out accelerator, never the authoritative log.
3. **Redis Connection Isolation:** BullMQ uses dedicated `ioredis` connections configured with `maxRetriesPerRequest: null` and `enableReadyCheck: false` — completely isolated from the Redis Pub/Sub, rate-limiter, and leader-lease clients.
4. **Graceful Degradation:** When `REDIS_URL` is absent or `BULLMQ_ENABLED=false`, commentary and audio automatically fall back to bounded in-memory queues without crashing the server.

---

## 2. Live Scoring, BullMQ Pipeline & Voice Broadcast Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Admin as Admin / Demo Simulator
    participant API as Express Scoring Service
    participant DB as MongoDB Atlas (Tx)
    participant WS as WebSocket Server + Redis
    participant BQ as BullMQ (Redis Queues)
    participant AI as Gemini API
    participant TTS as ElevenLabs API
    participant Fan as Fan Browser

    Admin->>API: POST /api/matches/:id/innings/:n/balls
    API->>DB: Start transaction (OverLock + Ball + Innings + Match)
    DB-->>API: Commit OK (unique matchId + sequence)
    API-->>Admin: 201 Created { ball, innings }

    par Immediate Real-Time Broadcast
        API->>WS: broadcastBallRecorded(matchId, ball, innings)
        WS->>Fan: WS { type: "ball", seq, ball, innings }
        Fan->>Fan: Incremental scorecard update (0 extra GETs)
    and Async Prediction Lifecycle
        API->>DB: Lock open predictions / score completed over
        WS->>Fan: WS { type: "predictions_updated" }
    and Async BullMQ Commentary & HD Voice
        API->>BQ: enqueueBullMQCommentary(priority, jobId)
        BQ->>AI: Worker calls Gemini (skips BALL_COMMENTARY > 12s old)
        AI-->>BQ: Verified grounded commentary text
        BQ->>DB: Save Commentary doc (unique matchId + eventSequence + type)
        BQ->>WS: broadcastCommentaryGenerated()
        WS->>Fan: WS { type: "COMMENTARY_GENERATED" }
        opt Voice-worthy type (Wicket / Boundary / Over / Innings / Result)
            BQ->>BQ: enqueueBullMQAudio(jobId: audio__<commentaryId>)
            BQ->>TTS: Worker synthesizes MP3 (event-specific emotion)
            TTS-->>BQ: audio/mpeg buffer (stored in LRU cache)
            BQ->>WS: broadcastCommentaryAudioReady()
            WS->>Fan: WS { type: "COMMENTARY_AUDIO_READY", audioUrl }
            Fan->>API: GET /api/matches/:id/commentary/:cid/audio
            API-->>Fan: 200 audio/mpeg
        end
    end
```

---

## 3. BullMQ Queue Architecture & Configuration

Implemented in `server/src/queues/bullmq.ts` and `server/src/queues/workers.ts`.

| Queue Name | Job Purpose | Deterministic `jobId` (Dedup) | Attempts & Backoff | Default Concurrency | Env Override |
|---|---|---|---|---|---|
| `krikbuzz-commentary` | Gemini AI / fallback commentary | `commentary__<matchId>__<seq>__<type>` | `2` attempts (all types), exp `1000ms` (stale `>12s` uses instant template fallback) | `2` (max `8`) | `BULLMQ_COMMENTARY_CONCURRENCY` |
| `krikbuzz-audio` | ElevenLabs HD MP3 synthesis | `audio__<commentaryId>` | `2`, exp `800ms` | `2` (max `6`) | `BULLMQ_AUDIO_CONCURRENCY` |
| `krikbuzz-match-summary` | Post-match wrap-up script + recap audio | `wrapup__<matchId>` | `3`, exp `1500ms` (delayed `1500ms`) | `1` (max `4`) | `BULLMQ_SUMMARY_CONCURRENCY` |

### Priority Mapping (Lower Number = Higher Priority)

| Commentary / Event Type | BullMQ Priority | Voice Synthesized (ElevenLabs)? |
|---|---|---|
| `WICKET_ANNOUNCEMENT` | `1` | Yes (dramatic pacing) |
| `MATCH_RESULT` | `1` | Yes (full recap w/ leaderboard) |
| `BOUNDARY_ANNOUNCEMENT` | `2` | Yes (excited pacing) |
| `INNINGS_SUMMARY` | `3` | Yes (broadcast summary) |
| `OVER_SUMMARY` | `4` | Yes (conversational recap) |
| `PARTNERSHIP_UPDATE` | `5` | No (text only) |
| `MATCH_SITUATION` | `6` | No (text only) |
| `BALL_COMMENTARY` | `10` | No (text only; dropped if >12s stale) |

### Retention & Lifecycle
- **Completed jobs:** Kept for `600s` (10 min), capped at `200` per queue.
- **Failed jobs:** Kept for `3600s` (1 hour), capped at `200` per queue for inspection.
- **Shutdown order:** `closeBullMQWorkers()` runs before `closeBullMQQueues()` and quits dedicated worker/queue Redis connections cleanly.
- **Observability:** Live counts (`waiting`, `active`, `completed`, `failed`, `delayed`) are exposed via `/api/health/ready`, `/api/matches/:matchId/commentary/status`, and **Admin → Analytics** (`GET /api/admin/stats`).

---

## 4. WebSocket Synchronization, Recovery & Ordering

```mermaid
flowchart TD
    CONN["Client connects:\n/ws?matchId=:id&since=:lastContiguousSeq"] --> REG["1. Register socket as synchronizing\n(live events buffered w/ high-water tracking)"]
    REG --> SUB["2. await subscribeMatchChannel(matchId)\n(deduplicated in-flight Redis SUBSCRIBE)"]
    SUB --> SUB_OK{"Redis configured\n& status !== 'subscribed'?"}
    SUB_OK -->|Yes| FAIL_SUB["Emit resync_required (degraded)\nClose 1013"]
    SUB_OK -->|No| BOUND["3. Read latestSequence from MongoDB"]
    BOUND --> REPLAY["4. Unbounded paginated cursor replay\n(100-ball chunks, setImmediate yield,\nstrict cursorSeq + 1 check)"]
    REPLAY --> VERIFY{"lastSentSequence\n>= latestSequence?"}
    VERIFY -->|No| INCOMP["Emit resync_required\nClose 1013"]
    VERIFY -->|Yes| OVERFLOW{"Sync buffer\noverflowed?"}
    OVERFLOW -->|Yes, < 5 passes| CATCHUP["Replay [lastSentSequence+1 .. highWater]"] --> OVERFLOW
    OVERFLOW -->|Yes, exhausted| OV_CLOSE["Emit resync_required w/ missed range\nClose 1013"]
    OVERFLOW -->|No| SNAP["5. Send snapshot { lastSequence: lastSentSequence, innings }"]
    SNAP --> DRAIN["6. Drain buffered events in ascending order\nVerify evt.sequence === lastSentSequence + 1"]
    DRAIN --> GAP{"Gap in buffer?"}
    GAP -->|Yes| REC["Replay missing range from MongoDB"] --> DRAIN
    GAP -->|No, buffer empty?| EMPTY{"buffer.length === 0\n&& !bufferOverflow?"}
    EMPTY -->|No| DRAIN_FAIL["Emit resync_required (sync_drain_incomplete)\nClose 1013"]
    EMPTY -->|Yes| LIVE["7. Switch client.state = 'live'"]
```

### Reliability Safeguards
- **Slow-Client Backpressure:** Every outgoing `ws.send()` checks `ws.bufferedAmount > MAX_BUFFERED_BYTES` (default `1 MiB`, env `WS_MAX_BUFFERED_BYTES`). Slow consumers are closed cleanly with **`4008 Client too slow`** and reconnect from their last contiguous sequence.
- **Per-Match Serialized Redis Processor:** Incoming cross-instance Redis Pub/Sub envelopes enter a per-match FIFO queue (`remoteEventQueues`). Duplicates are ignored; any gap (`incomingSeq > prevSeq + 1`, including `prevSeq === 0` on a freshly started instance) triggers full paginated MongoDB recovery **before** delivering the new event or advancing `lastSeenSeqByMatch`. If recovery fails or is incomplete, the server emits `resync_required` and refuses to advance the cursor.
- **Frontend Recovery State:** `useMatchWebSocket` preserves `lastContiguousSeqRef`, buffers out-of-order deliveries in a bounded `Map` (`MAX_PENDING_BALLS = 200`, never deletes the lowest pending event), enters an explicit `recovering` state during async REST recovery, and retries failed recovery promises with bounded exponential backoff.

---

## 5. Atomic Prediction Locking & Over Lifecycle

```mermaid
flowchart LR
    PRED["Fan submits prediction\nPOST /predictions"] --> TX1["MongoDB Transaction:\n1. Verify match.status === 'live'\n2. Verify innings === 'in_progress'\n3. Upsert OverLock (locked: false)\n4. Insert Prediction (open)"]
    BALL["Admin / Simulator records ball\nPOST /balls"] --> TX2["MongoDB Transaction:\n1. Upsert/lock OverLock (locked: true)\n2. Insert Ball (unique matchId + sequence)\n3. Update Innings & Match"]
    TX1 -.->|"Shared OverLock doc\nserializes via WriteConflict"| TX2
    TX2 -->|"Post-Commit"| LOCK["lockPredictionsForOver()"]
    LOCK -->|"If overCompleted"| SCORE["Aggregate ALL Ball.totalRuns\nin over (incl. extras)\nScore: exact=10, adjacent=3, miss=0"]
```

---

## 6. Horizontal Scaling & Deployment Topology

| Concern | Local Development | Multi-Instance Production |
|---|---|---|
| **WebSocket Rooms** | In-memory `Map` | Multiple stateless Node processes behind L4/L7 LB + Redis Pub/Sub (`krikbuzz:match:<id>`) |
| **Max Connections** | `10,000` per process (`WS_MAX_TOTAL_CONNECTIONS`) | `N × 10,000` across `N` instances |
| **Background Jobs** | BullMQ + local Memurai (`127.0.0.1:6379`) | BullMQ + managed Redis (separate worker pool scaling supported) |
| **Chat Rate Limit** | In-memory fallback (5 msgs / 10s) | Atomic Redis Lua script (`INCR` + `PEXPIRE` + `PTTL`) |
| **Demo Simulator** | Single process loop | Distributed Redis leader lease (`krikbuzz:lock:demo-simulator`, 15s TTL + renewal) |
| **Redis Transport** | TCP `redis://127.0.0.1:6379` | TLS `rediss://...` (Upstash, Redis Cloud, AWS ElastiCache) |
| **Runtime Settings** | 10s TTL in-memory cache | MongoDB `AppSettings` singleton (`key: "global"`) |
| **Auth** | `HttpOnly` cookie (`token`) + Bearer JWT fallback | Same (`SameSite` / `Secure` configured for HTTPS) |
