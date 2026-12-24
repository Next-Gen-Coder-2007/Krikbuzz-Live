# Krikbuzz Live — API Endpoints & WebSocket Protocol

Complete REST & WebSocket contract verified directly against `server/src/routes/*.ts` and `server/src/websocket/matchSocket.ts`.

- **Base URL:** `http://localhost:5000/api`
- **WebSocket URL:** `ws://localhost:5000/ws?matchId=<id|demo>&since=<seq>`
- **Auth:** JWT sent via **`HttpOnly` cookie (`token`)** *(default for web)* **or** `Authorization: Bearer <token>` header.
- **Maintenance Mode:** When enabled in Admin Settings, non-admin API traffic returns **`503`**. `/api/health`, `/api/auth`, `/api/settings/public`, and admin JWTs always remain accessible.

---

## 1. Health & Readiness (`/api/health`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Lightweight liveness check (`{ status: "ok" }`). |
| `GET` | `/api/health/ready` | Public | Deep readiness: MongoDB status, WebSocket stats (`totalConnections`, `activeRooms`, `maxBufferedBytes`, `slowClientDisconnects`), Redis metrics (`ready`, `publishFailures`, `subscribeFailures`), Gemini/ElevenLabs status, and commentary queue stats. |

---

## 2. Authentication (`/api/auth`)

| Method | Path | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/api/auth/signup` | Public | `authRateLimiter` | Registers a new fan account. Rejected with `403` when `allowRegistrations` is `false`. Sets `HttpOnly` cookie and returns `{ token, user }`. |
| `POST` | `/api/auth/login` | Public | `authRateLimiter` | Authenticates by email/password. Sets `HttpOnly` cookie and returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Auth | `apiRateLimiter` | Returns the currently authenticated user profile. |
| `POST` | `/api/auth/logout` | Public | `apiRateLimiter` | Clears the `HttpOnly` auth cookie. |

---

## 3. Admin Overview & Analytics (`/api/admin`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/admin` | Admin | Verifies admin access and returns current admin session payload. |
| `GET` | `/api/admin/stats` | Admin | Aggregated dashboard & analytics stats (users, teams, players, matches, balls, commentary, moderation, WebSocket, Gemini). |

---

## 4. Platform Settings (`/api/settings`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/settings/public` | Public | Returns non-sensitive runtime flags: `platformName`, `supportEmail`, `maintenanceMode`, `allowRegistrations`, `chatEnabled`, `maxMessageLength`, `geminiCommentaryEnabled`, `elevenLabsVoiceEnabled`. |
| `GET` | `/api/settings` | Admin | Returns full `AppSettings` document (excluding env/secrets). |
| `PATCH` | `/api/settings` | Admin | Updates runtime settings and refreshes the in-memory cache immediately. |

---

## 5. Users Management (`/api/users`) — Admin Only

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/users` | Admin | Lists users with search, role filtering, and pagination. |
| `GET` | `/api/users/:id` | Admin | Fetches a single user by ID. |
| `POST` | `/api/users` | Admin | Creates a new user (fan or admin). |
| `PATCH` | `/api/users/:id` | Admin | Updates user name, email, role, or password. |
| `DELETE` | `/api/users/:id` | Admin | Deletes a user account. |

---

## 6. Teams (`/api/teams`) — Admin Only

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/teams` | Admin | Lists teams with search/filters. |
| `GET` | `/api/teams/:id` | Admin | Fetches a single team by ID. |
| `GET` | `/api/teams/:id/stats` | Admin | Aggregated team statistics (matches played, wins, losses, ties, runs, wickets). |
| `POST` | `/api/teams` | Admin | Creates a team (international/domestic, gender, country/state/city, logo). |
| `PATCH` | `/api/teams/:id` | Admin | Updates team details. |
| `DELETE` | `/api/teams/:id` | Admin | Deletes a team. |

---

## 7. Players (`/api/players`) — Admin Only

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/players` | Admin | Lists players (supports `?team=<teamId>` filtering). |
| `GET` | `/api/players/:id` | Admin | Fetches a single player profile. |
| `GET` | `/api/players/:id/stats` | Admin | Aggregated career batting & bowling statistics across matches. |
| `POST` | `/api/players` | Admin | Creates a player with role-aware batting/bowling style validation. |
| `PATCH` | `/api/players/:id` | Admin | Updates player details and team assignment. |
| `DELETE` | `/api/players/:id` | Admin | Deletes a player. |

---

## 8. Uploads (`/api/uploads`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/uploads/:id` | Public | Serves an uploaded image asset. |
| `POST` | `/api/uploads` | Admin | Uploads an image (`multipart/form-data`). |
| `DELETE` | `/api/uploads/:id` | Admin | Deletes an uploaded image asset. |

---

## 9. Matches (`/api/matches`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches` | Auth | Lists matches (`?status=`, `?format=`, `?limit=`, pagination). |
| `GET` | `/api/matches/:id` | Auth | Fetches a match with populated teams & Playing XI. |
| `POST` | `/api/matches` | Admin | Creates a match (2 active teams, valid format/venue/startTime, validated Playing XI). |
| `PATCH` | `/api/matches/:id` | Admin | Lifecycle-aware update. Locks teams/format/XI after scoring starts. Completed matches cannot be reopened; manually completing closes lingering `in_progress` innings and locks open predictions. |
| `DELETE` | `/api/matches/:id` | Admin | Deletes a match and its dependent records. |
| `POST` | `/api/matches/:matchId/simulate` | Admin | Starts the simulator on a specific match. |

---

## 10. Cricket Scoring Engine (`/api/matches`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches/:matchId/innings` | Auth | Lists all innings for a match. |
| `GET` | `/api/matches/:matchId/innings/:inningsNumber` | Auth | Fetches a specific innings. |
| `GET` | `/api/matches/:matchId/balls` | Auth | Returns ball history. Supports **sequence replay** (`?since=<int>`, ascending, unlimited) or pagination (`?limit=&order=`). Supports `demo` alias. |
| `GET` | `/api/matches/:matchId/scorecard` | Auth | Full computed match scorecard (batting, bowling, extras, fall of wickets, result). |
| `POST` | `/api/matches/:matchId/innings` | Admin | Starts an innings atomically (validates team alternation, max innings, striker/non-striker/bowler). |
| `POST` | `/api/matches/:matchId/innings/:inningsNumber/balls` | Admin | Records one delivery inside a MongoDB transaction (`OverLock` + `Ball` + `Innings` + `Match`). Supports `expectedSequence` concurrency guard & broadcasts via WebSocket post-commit. |
| `PATCH` | `/api/matches/:matchId/innings/:inningsNumber/batter` | Admin | Sets the incoming batter after a wicket (atomic validation). |
| `PATCH` | `/api/matches/:matchId/innings/:inningsNumber/bowler` | Admin | Sets the next bowler (enforces quota & no consecutive overs). |
| `PATCH` | `/api/matches/:matchId/innings/:inningsNumber/complete` | Admin | Manually completes an innings (and transitions match if final innings). |

---

## 11. AI Commentary & ElevenLabs Audio (`/api/matches`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches/:matchId/commentary` | Auth | Paginated chronological commentary (`?inningsNumber=`, `?type=`, `?page=`, `?limit=`). |
| `GET` | `/api/matches/:matchId/commentary/result-audio` | Auth | Streams ElevenLabs HD `audio/mpeg` for the final Match Wrap-Up (winner, scores, top performers, prediction leaderboard). Generates on-demand if missing/uncached. |
| `GET` | `/api/matches/:matchId/commentary/:commentaryId/audio` | Auth | Streams a cached ElevenLabs HD `audio/mpeg` clip for a specific commentary item. |
| `GET` | `/api/matches/:matchId/commentary/status` | Admin | Returns live Gemini, ElevenLabs, and commentary queue metrics. |

---

## 12. Ask the Match & AI Innings Summary (`/api/matches`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/matches/:matchId/ask` | Auth | Grounded Q&A backed strictly by verified MongoDB scorecard & ball records (numeric-claim validated; falls back to deterministic answer). |
| `GET` | `/api/matches/:matchId/innings/:inningsNumber/summary` | Auth | Generates a concise innings summary with three grounded highlights. |

---

## 13. Predictions & Leaderboard (`/api/matches` & `/api/predictions`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches/:matchId/predictions` | Auth | Returns `matchStatus`, `inningsStatus`, `nextPredictableOver`, user's predictions, and points. |
| `POST` | `/api/matches/:matchId/predictions` | Auth | Submits an over-runs bucket (`"0-5"`, `"6-10"`, `"11+"`) inside a MongoDB transaction guarded by `OverLock`. Strictly requires `match.status === "live"`. |
| `GET` | `/api/matches/:matchId/leaderboard` | Auth | Match prediction leaderboard (`?limit=1..50`). |
| `GET` | `/api/predictions/leaderboard` | Auth | Global or match-scoped leaderboard (`?matchId=`, `?limit=1..50`). |

---

## 14. Fan Chat & Moderation (`/api/matches` & `/api/moderation`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches/:matchId/chat` | Auth | Lists visible chat messages for a match (`?limit=`). |
| `POST` | `/api/matches/:matchId/chat` | Auth | Posts a fan message (checks `chatEnabled`, `maxMessageLength`, Redis Lua rate limit 5/10s, and Gemini moderation when `autoFlagProfanity` is enabled). |
| `POST` | `/api/moderation/messages` | Auth | Posts a global or match-scoped moderated chat message. |
| `GET` | `/api/moderation/messages` | Admin | Lists all messages with status counts (`visible`, `flagged`, `hidden`), search, and pagination. |
| `PATCH` | `/api/moderation/messages/:id` | Admin | Updates message status (`visible` / `flagged` / `hidden`) and reason. |
| `DELETE` | `/api/moderation/messages/:id` | Admin | Permanently deletes a chat message. |

---

## 15. Demo Match Simulator (`/api/simulator`) — Admin Only

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/simulator/status` | Admin | Returns current simulator status (`running`, `matchId`, `intervalMs`, `deliveriesGenerated`, `cycleId`, `lastError`). |
| `POST` | `/api/simulator/start` | Admin | Acquires distributed Redis leader lock and starts the simulator (`2000–10000 ms`). |
| `POST` | `/api/simulator/stop` | Admin | Stops the simulator and releases the Redis leader lock. |
| `POST` | `/api/simulator/restart` | Admin | Stops, resets/re-initializes the demo cycle, and restarts. |

---

## 16. WebSocket Protocol (`/ws?matchId=:id&since=:seq`)

Public read-only live stream (`client → server` mutations are ignored).

| Event `type` | Direction | Key Fields | Purpose |
|---|---|---|---|
| `snapshot` | Server → Client | `matchId`, `cycleId?`, `lastSequence`, `innings[]` | Consistent state marker sent after replay completes. |
| `ball` | Server → Client | `matchId`, `seq`, `sequence`, `replayed?`, `ball`, `innings?` | Committed live or replayed delivery. |
| `innings_update` | Server → Client | `matchId`, `innings` | Innings started, batter/bowler changed, or innings completed. |
| `COMMENTARY_GENERATED` | Server → Client | `matchId`, `eventSequence`, `commentary` | New Gemini or fallback commentary persisted in MongoDB. |
| `COMMENTARY_AUDIO_READY` | Server → Client | `matchId`, `eventSequence`, `audio` | ElevenLabs HD MP3 ready at `audio.audioUrl`. |
| `match_completed` | Server → Client | `matchId`, `status: "completed"`, `result` | Match finished with authoritative winner summary. |
| `predictions_updated` | Server → Client | `matchId`, `inningsNumber`, `over`, `action` | Predictions locked or scored for an over. |
| `chat_message` | Server → Client | `matchId`, `message` | Approved visible fan chat message. |
| `reset` | Server → Client | `matchId`, `cycleId` | Simulator started a new match cycle. |
| `resync_required` | Server → Client | `matchId`, `missedFrom?`, `missedTo?`, `latestSequence?`, `reason`, `degraded?` | Explicit client recovery instruction. |

### WebSocket Close Codes
| Code | Meaning |
|---|---|
| `1008` | Invalid `matchId`, disallowed origin (prod), or connection limit exceeded. |
| `1011` | Demo resolver unavailable or initial synchronization failed. |
| `1013` | Redis subscribe failed, replay incomplete, sync buffer overflow, or drain incomplete (client should reconnect). |
| `4008` | Slow client backpressure (`ws.bufferedAmount > MAX_BUFFERED_BYTES`). |
