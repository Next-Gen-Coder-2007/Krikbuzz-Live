# Krikbuzz Live — Database, Redis Keys & Integrity

Verified against all 11 Mongoose models under `server/src/models/*.ts`, Redis utilities in `server/src/config/redis.ts`, and BullMQ queues in `server/src/queues/bullmq.ts`.

---

## 1. MongoDB Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ MATCH : "creates (createdBy)"
    USER ||--o{ BALL : "records (recordedBy)"
    USER ||--o{ PREDICTION : "submits (userId)"
    USER ||--o{ CHAT_MESSAGE : "posts (userId)"
    USER ||--o{ CHAT_MESSAGE : "moderates (moderatedBy)"
    USER ||--o{ APP_SETTINGS : "updates (updatedBy)"

    TEAM ||--o{ PLAYER : "employs (team)"
    TEAM ||--o{ MATCH : "plays in (teams[])"
    TEAM ||--o{ INNINGS : "bats / bowls"

    MATCH ||--o{ INNINGS : "has (1..4)"
    MATCH ||--o{ BALL : "records (unique seq)"
    MATCH ||--o{ OVER_LOCK : "coordinates"
    MATCH ||--o{ PREDICTION : "receives"
    MATCH ||--o{ COMMENTARY : "generates"
    MATCH ||--o{ CHAT_MESSAGE : "hosts"

    INNINGS ||--o{ BALL : "contains"
    PLAYER ||--o{ BALL : "striker / nonStriker / bowler / out / fielder"
```

---

## 2. MongoDB Collection Schemas & Indexes

### 2.1 `users` (`user.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `name` | `String` | Required, max `80` |
| `email` | `String` | Required, **unique**, lowercase, max `254` |
| `password` | `String` | Required, bcrypt-hashed, `select: false` |
| `role` | `String` | Enum: `"fan" \| "admin"`, default `"fan"` |
| `timestamps` | `Date` | `createdAt`, `updatedAt` |

### 2.2 `teams` (`team.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `name` | `String` | Required, max `80` |
| `shortName` | `String` | Required, **unique** |
| `slug` | `String` | Required, **unique** |
| `teamType` | `String` | Enum: `international \| domestic` (default `international`) |
| `gender` | `String` | Enum: `men \| women` (default `men`) |
| `country` / `countryCode` / `state` / `city` | `String` | Max `60` (`country`, `countryCode` required) |
| `logo` / `description` / `foundedYear` / `homeGround` | Mixed | `foundedYear` `1800–2100` |
| `status` | `String` | Enum: `active \| inactive` (default `active`) |

**Indexes:** `{ status: 1, teamType: 1, gender: 1 }`, `{ country: 1 }`, `{ createdAt: -1 }`.

### 2.3 `players` (`player.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `fullName` / `displayName` | `String` | Required (max `100` / `60`) |
| `slug` | `String` | Required, **unique** |
| `team` | `ObjectId → Team` | Optional reference |
| `nationality` / `countryCode` / `city` | `String` | Max `60` |
| `gender` | `String` | Enum: `men \| women` (default `men`) |
| `role` | `String` | Enum: batter / bowler / all-rounder / wicket-keeper |
| `battingStyle` / `bowlingStyle` | `String` | Validated enums |
| `status` | `String` | Enum: `active \| inactive` (default `active`) |

**Indexes:** `{ status: 1, role: 1, gender: 1 }`, `{ team: 1, status: 1 }`, `{ nationality: 1 }`, `{ createdAt: -1 }`.

### 2.4 `matches` (`match.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `title` | `String` | Required, max `120` |
| `teams` | `[ObjectId → Team]` | Required, exactly 2 distinct active teams |
| `playingXI` | `[{ team, players[] }]` | Validated team ownership, no duplicates |
| `format` | `String` | Enum: `T20 \| ODI \| TEST` |
| `venue` | `String` | Required, max `120` |
| `startTime` | `Date` | Required |
| `status` | `String` | Enum: `upcoming \| live \| completed` (default `upcoming`) |
| `result` | Subdocument | `winnerTeamId`, `winnerName`, `winnerShortName`, `margin`, `summary`, `isTie`, `completedAt` |
| `createdBy` | `ObjectId → User` | Required |

**Indexes:** `{ status: 1, startTime: -1 }`, `{ format: 1, startTime: -1 }`, `{ teams: 1 }`, `{ startTime: -1, createdAt: -1 }`.

### 2.5 `innings` (`innings.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `matchId` | `ObjectId → Match` | Required |
| `inningsNumber` | `Number` | Required, `1–4` |
| `battingTeam` / `bowlingTeam` | `ObjectId → Team` | Required |
| `maxOvers` / `target` | `Number \| null` | `min: 1` |
| `status` | `String` | Enum: `in_progress \| completed` |
| `totalRuns` / `wickets` / `legalBalls` | `Number` | `wickets`: `0–10` |
| `extras` | Subdocument | `wide`, `noBall`, `bye`, `legBye`, `penalty`, `total` |
| `currentStriker` / `currentNonStriker` / `currentBowler` / `lastOverBowler` | `ObjectId → Player \| null` | Active crease state |
| `needsNewBatter` / `needsNewBowler` | `Boolean` | Default `false` |
| `dismissedPlayers` | `[ObjectId → Player]` | Prevents duplicate selection |
| `endReason` | `String \| null` | `all_out \| overs_completed \| target_reached \| manual` |
| `lastBallSequence` / `version` | `Number` | Concurrency & optimistic locking |

**Indexes:** **`{ matchId: 1, inningsNumber: 1 }` (unique)**, `{ matchId: 1, status: 1 }`.

### 2.6 `balls` (`ball.model.ts`) — Authoritative Event Log
| Field | Type | Constraints |
|---|---|---|
| `matchId` / `inningsId` | `ObjectId` | Required refs |
| `inningsNumber` | `Number` | `1–4` |
| `sequence` | `Number` | **Unique monotonically increasing per match** (`min: 1`) |
| `idempotencyKey` | `String` | Max `120`, prevents duplicate POSTs |
| `over` / `ballInOver` | `Number` | `over >= 0` (0-indexed), `ballInOver`: `1–6` |
| `isLegalDelivery` | `Boolean` | False for wides/no-balls |
| `striker` / `nonStriker` / `bowler` | `ObjectId → Player` | Required |
| `runsOffBat` / `totalRuns` / `bowlerRunsConceded` | `Number` | `runsOffBat`: `0–6` |
| `extras` | Subdocument | `type`, `wide`, `noBall`, `bye`, `legBye`, `penalty`, `total` |
| `isBoundary` / `boundaryType` | `Boolean` / `Enum` | `none \| four \| six` |
| `wicket` | Subdocument | `isWicket`, `kind`, `playerOut`, `fielder` |
| `isBowlerWicket` / `strikeRotated` / `overCompleted` / `inningsCompleted` | `Boolean` | Engine outcomes |
| `recordedBy` | `ObjectId → User` | Required |

**Indexes:** **`{ matchId: 1, sequence: 1 }` (unique)**, **unique idempotency index**, `{ inningsId: 1, sequence: 1 }`, `{ matchId: 1, inningsNumber: 1, over: 1 }`.

### 2.7 `overlocks` (`overLock.model.ts`) — Concurrency Coordination
| Field | Type | Constraints |
|---|---|---|
| `matchId` | `ObjectId → Match` | Required |
| `inningsNumber` | `Number` | `1–4` |
| `over` | `Number` | `>= 0` (0-indexed) |
| `locked` | `Boolean` | Default `false`; set `true` by first ball of over |
| `lockedAt` | `Date \| null` | Timestamp of first delivery |
| `version` | `Number` | Incremented inside both scoring & prediction transactions |

**Indexes:** **`{ matchId: 1, inningsNumber: 1, over: 1 }` (unique)** — forces MongoDB `WriteConflict` serialization between simultaneous `submitPrediction()` and `recordDelivery()` transactions.

### 2.8 `predictions` (`prediction.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `userId` / `matchId` | `ObjectId` | Required |
| `inningsNumber` / `over` | `Number` | `1–4` / `>= 0` |
| `bucket` | `String` | Enum: `"0-5" \| "6-10" \| "11+"` |
| `actualRuns` / `actualBucket` | `Number \| String \| null` | Populated on over completion |
| `points` | `Number` | `10` (exact), `3` (adjacent), `0` (miss) |
| `status` | `String` | Enum: `open \| locked \| scored` |

**Indexes:** **`{ userId: 1, matchId: 1, inningsNumber: 1, over: 1 }` (unique)**, `{ matchId: 1, inningsNumber: 1, over: 1, status: 1 }`, `{ status: 1, matchId: 1, points: -1 }`, `{ userId: 1, createdAt: -1 }`.

### 2.9 `commentaries` (`commentary.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `matchId` | `ObjectId → Match` | Required |
| `inningsNumber` / `over` / `ball` / `eventSequence` | `Number` | Event coordinates |
| `type` | `String` | `BALL_COMMENTARY`, `BOUNDARY_ANNOUNCEMENT`, `WICKET_ANNOUNCEMENT`, `OVER_SUMMARY`, `INNINGS_SUMMARY`, `MATCH_RESULT`, `PARTNERSHIP_UPDATE`, `MATCH_SITUATION` |
| `commentary` | `String` | Required, max **`1500`** (supports full post-match wrap-up script) |
| `generatedBy` | `String` | Enum: `gemini \| fallback` |
| `status` | `String` | Enum: `pending \| published \| failed` |
| `cycleId` / `model` / `attempts` / `lastError` | Mixed | Audit & demo-cycle safety |

**Indexes:** **`{ matchId: 1, eventSequence: 1, type: 1 }` (unique)**, `{ matchId: 1, inningsNumber: 1, eventSequence: -1 }`, `{ matchId: 1, createdAt: -1 }`.

### 2.10 `chatmessages` (`chatMessage.model.ts`)
| Field | Type | Constraints |
|---|---|---|
| `matchId` | `ObjectId → Match \| null` | Optional (global or match-scoped) |
| `userId` / `userName` / `userRole` | Mixed | Required (`fan \| admin`) |
| `message` | `String` | Required, max `400` |
| `status` | `String` | Enum: `visible \| flagged \| hidden` (default `visible`) |
| `flaggedReason` / `moderatedBy` / `moderatedAt` | Mixed | Moderation audit trail |

**Indexes:** `{ status: 1, createdAt: -1 }`, `{ matchId: 1, createdAt: -1 }`.

### 2.11 `appsettings` (`settings.model.ts`)
Singleton global configuration document (`key: "global"`, unique):
- `platformName`, `supportEmail`, `maintenanceMode`, `allowRegistrations`
- `defaultDemoIntervalMs` (`2000–10000`), `autoAdvanceDemoInnings`
- `geminiCommentaryEnabled`, **`elevenLabsVoiceEnabled`**, `geminiModel`, `geminiMaxRetries` (`0–5`), `geminiTimeoutMs` (`2000–60000`)
- `chatEnabled`, `autoFlagProfanity`, `maxMessageLength` (`50–1000`)
- `updatedBy` (`ObjectId → User`)

---

## 3. Redis Keyspace & Ephemeral State

| Key / Channel Pattern | Subsystem | Purpose / TTL |
|---|---|---|
| `krikbuzz:match:<matchId>` | Redis Pub/Sub | Cross-instance fan-out channel for ball, commentary, audio, chat, and prediction events |
| `krikbuzz:rl:chat:<matchKey>:<userId>` | Atomic Lua Rate Limiter | Fixed-window chat rate limit counter (`5 msgs / 10s`) |
| `krikbuzz:lock:demo-simulator` | Leader Election Lease | Ensures only one instance runs the demo match simulator (`15s` TTL, renewed by owner) |
| `bull:krikbuzz-commentary:*` | BullMQ Queue | Commentary job queue, priorities, dedup IDs (`600s` completed / `3600s` failed) |
| `bull:krikbuzz-audio:*` | BullMQ Queue | ElevenLabs HD audio job queue (`600s` completed / `3600s` failed) |
| `bull:krikbuzz-match-summary:*` | BullMQ Queue | Delayed post-match wrap-up job queue (`600s` completed / `3600s` failed) |

---

## 4. Data Integrity & Transaction Guarantees
1. **Unique match-wide ball sequence:** `{ matchId: 1, sequence: 1 }` prevents duplicate deliveries under concurrent admin scoring.
2. **Idempotency key:** Retrying a delivery request replays cleanly without mutating the score twice.
3. **Post-commit broadcasting:** WebSocket events, BullMQ commentary jobs, and ElevenLabs synthesis **never** fire before MongoDB commits.
4. **Atomic OverLock:** Predictions and first-ball scoring write to the same `overlocks` document inside transactions so no prediction can slip past the first ball of an over.
5. **Lifecycle locking:** Once scoring begins, teams/format/Playing XI are immutable. Once a match is completed, it cannot be reopened and any lingering `in_progress` innings / `open` predictions are closed automatically.
6. **BullMQ Deduplication:** Deterministic `jobId` keys prevent duplicate Gemini or ElevenLabs jobs even across retries or concurrent workers.
