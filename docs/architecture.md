# Krikbuzz Live — System Architecture

Comprehensive, code-verified architecture for **Krikbuzz Live** — a real-time cricket scoring, AI commentary, ElevenLabs HD voice broadcasting, live predictions, and moderated fan chat platform.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend SPA (React 19 + TypeScript + Vite)"]
        FAN["Fan Dashboard (/dashboard/*)\nLive Match Centre, Predictions,\nFan Chat, Ask AI, Voice Player"]
        ADMIN["Admin Console (/admin/*)\nTeams, Players, Matches, Live Scoring,\nSimulator, Moderation, Analytics, Settings"]
        WS_HOOK["useMatchWebSocket\nContiguous seq cursor, pending buffer,\nexplicit recovering state + backoff"]
        VOICE["useVoiceCommentary\nElevenLabs HD HTMLAudioElement,\npriority queue & replayable recap"]
        AXIOS["Axios API Client\nwithCredentials: true (HttpOnly JWT)"]
    end

    subgraph Security["Express 5 Security & Runtime Middleware"]
        HELMET["Helmet + CORS + Cookie Parser"]
        SAN["sanitizeRequest + 1MB Body Limit"]
        RL["apiRateLimiter / authRateLimiter"]
        MAINT["Maintenance Mode Guard\n(503 for non-admins when enabled)"]
        AUTH["requireAuth / requireAdmin\n(HttpOnly cookie or Bearer JWT)"]
    end

    subgraph Backend["Node.js + Express 5 + TypeScript Backend"]
        REST["15 REST Route Modules\n(/api/*)"]
        SCORING["Scoring Engine & Service\n(MongoDB Transactions + OverLock)"]
        SIM["Demo Match Simulator\n(Leader-locked, 2s–10s interval)"]
        PRED["Prediction Service\n(Atomic OverLock + Auto-scoring)"]
        ASK["Ask the Match AI\n(Scorecard-grounded Q&A)"]
        MOD["Chat Moderation Service\n(Rate limit + Gemini screening)"]
        SET["Runtime Settings Service\n(10s TTL cached global config)"]
        WS_SRV["Native WebSocket Server (/ws)\nUnbounded cursor replay, buffer flush\ncontinuity check, backpressure (4008)"]
        COMM_Q["Commentary Priority Queue\n(1 active/match, max 3 pending)"]
        AUDIO_Q["ElevenLabs Audio Queue\n(concurrency 2, max 4 pending,\nLRU MP3 cache: 60 clips / 10m)"]
    end

    subgraph Data["Data & Coordination Layer"]
        MONGO[("MongoDB Atlas\n11 Mongoose Collections\nAuthoritative Event Store")]
        REDIS[("Redis / Memurai\nPub/Sub fan-out, Lua rate limit,\nSimulator leader lease lock")]
    end

    subgraph External["External AI & Voice APIs (Server-Side Only)"]
        GEMINI["Google Gemini API\n(gemini-2.5-flash)\nCommentary, Q&A, Moderation"]
        ELEVEN["ElevenLabs TTS API\n(eleven_flash_v2_5)\nExpressive MP3 Commentary"]
    end

    FAN & ADMIN --> AXIOS --> HELMET --> SAN --> RL --> MAINT --> AUTH --> REST
    FAN & ADMIN --> WS_HOOK <-->|"WebSocket /ws?matchId=...&since=..."| WS_SRV
    WS_HOOK --> VOICE

    REST --> SCORING & SIM & PRED & ASK & MOD & SET
    SCORING -->|"Transaction Commit"| MONGO
    SCORING -->|"Post-Commit Broadcast"| WS_SRV
    SCORING -->|"Async Fire-and-Forget"| COMM_Q
    SCORING -->|"Async Lock/Score"| PRED
    SIM --> SCORING

    COMM_Q --> GEMINI
    COMM_Q --> MONGO
    COMM_Q -->|"COMMENTARY_GENERATED"| WS_SRV
    COMM_Q -->|"Voice-worthy events only"| AUDIO_Q
    AUDIO_Q --> ELEVEN
    AUDIO_Q -->|"COMMENTARY_AUDIO_READY"| WS_SRV

    ASK --> GEMINI
    MOD --> GEMINI
    MOD --> REDIS
    MOD --> MONGO
    SIM --> REDIS
    WS_SRV <-->|"Pub/Sub krikbuzz:match:*"| REDIS
    WS_SRV -->|"Authoritative Replay"| MONGO
    SET --> MONGO
```

---

## 2. Live Delivery, Scoring, Gemini AI & ElevenLabs Voice Timeline

> Key invariant: **Neither Gemini AI nor ElevenLabs TTS ever blocks the scoring transaction or the 2-second ball simulator.**

```mermaid
sequenceDiagram
    autonumber
    participant Admin as Admin / Demo Simulator
    participant API as Express Scoring Service
    participant DB as MongoDB Atlas (Tx)
    participant WS as WebSocket Server + Redis
    participant CQ as Commentary Queue
    participant AI as Gemini API
    participant AQ as ElevenLabs Audio Queue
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
    and Async AI Commentary & HD Voice
        API->>CQ: enqueueCommentaryJob(priority)
        CQ->>AI: Generate grounded commentary JSON
        AI-->>CQ: Verified commentary text
        CQ->>DB: Save Commentary doc (unique matchId + eventSequence + type)
        CQ->>WS: broadcastCommentaryGenerated()
        WS->>Fan: WS { type: "COMMENTARY_GENERATED" }
        opt Voice-worthy type (Wicket / Boundary / Over / Innings / Result)
            CQ->>AQ: scheduleCommentaryAudio()
            AQ->>TTS: Synthesize MP3 (event-specific emotion settings)
            TTS-->>AQ: audio/mpeg buffer (cached in LRU)
            AQ->>WS: broadcastCommentaryAudioReady()
            WS->>Fan: WS { type: "COMMENTARY_AUDIO_READY", audioUrl }
            Fan->>API: GET /api/matches/:id/commentary/:cid/audio
            API-->>Fan: 200 audio/mpeg
        end
    end
```

---

## 3. WebSocket Synchronization, Recovery & Multi-Instance Ordering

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
    GAP -->|No, buffer empty| LIVE["7. Switch client.state = 'live'"]
```

### Slow-Client Backpressure & Remote Event Ordering
- **Backpressure:** Every outgoing `ws.send()` checks `ws.bufferedAmount > MAX_BUFFERED_BYTES` (default `1 MiB`, env `WS_MAX_BUFFERED_BYTES`). Slow consumers are closed cleanly with **`4008 Client too slow`** and reconnect from their last contiguous sequence.
- **Per-Match Serialized Redis Processor:** Incoming cross-instance Redis Pub/Sub envelopes enter a per-match FIFO queue (`remoteEventQueues`). Duplicates are ignored, and any gap (`incomingSeq > prevSeq + 1`, including `prevSeq === 0`) triggers full paginated MongoDB recovery **before** delivering the new event or advancing `lastSeenSeqByMatch`.
- **Frontend Recovery State:** `useMatchWebSocket` preserves `lastContiguousSeqRef`, buffers out-of-order deliveries in a bounded `Map` (`MAX_PENDING_BALLS = 200`, never deletes the lowest pending event), enters an explicit `recovering` state during async REST recovery, and retries failed recovery promises with bounded exponential backoff.

---

## 4. Atomic Prediction Locking & Over Lifecycle

```mermaid
flowchart LR
    PRED["Fan submits prediction\nPOST /predictions"] --> TX1["MongoDB Transaction:\n1. Verify match.status === 'live'\n2. Verify innings === 'in_progress'\n3. Upsert OverLock (locked: false)\n4. Insert Prediction (open)"]
    BALL["Admin / Simulator records ball\nPOST /balls"] --> TX2["MongoDB Transaction:\n1. Upsert/lock OverLock (locked: true)\n2. Insert Ball (unique matchId + sequence)\n3. Update Innings & Match"]
    TX1 -.->|"Shared OverLock doc\nserializes via WriteConflict"| TX2
    TX2 -->|"Post-Commit"| LOCK["lockPredictionsForOver()"]
    LOCK -->|"If overCompleted"| SCORE["Aggregate ALL Ball.totalRuns\nin over (incl. extras)\nScore: exact=10, adjacent=3, miss=0"]
```

---

## 5. Horizontal Scaling Topology

| Concern | Single Instance (Local Dev) | Multi-Instance Production |
|---|---|---|
| **WebSocket Rooms** | In-memory `Map` | Multiple stateless Node processes behind L4/L7 LB + Redis Pub/Sub (`krikbuzz:match:<id>`) |
| **Max Connections** | `10,000` per process (`WS_MAX_TOTAL_CONNECTIONS`) | `N × 10,000` across `N` instances |
| **Chat Rate Limit** | In-memory fallback (5 msgs / 10s) | Atomic Redis Lua script (`INCR` + `PEXPIRE` + `PTTL`) |
| **Demo Simulator** | Single process loop | Distributed Redis leader lease (`krikbuzz:lock:demo-simulator`, 15s TTL + renewal) |
| **Redis Server** | Local Memurai (`127.0.0.1:6379`) | Managed Cloud Redis (`rediss://...` TLS — Upstash, Redis Cloud, ElastiCache) |
| **Runtime Settings** | 10s TTL in-memory cache | MongoDB `AppSettings` document (key: `"global"`) |
