# Krikbuzz Live — Architecture

This document describes the current production architecture of **Krikbuzz Live** (`client/` + `server/` + MongoDB Atlas & GridFS + Native WebSocket `ws` + Google Gemini AI).

## 1. High-Level System Architecture

```mermaid
flowchart LR
    Browser["Web Browser (React 19 + Vite + TypeScript)"]
    Client["Fan Match Centre & Admin Dashboard"]
    Axios["Axios API Client (JWT Cookie / Bearer)"]
    WSClient["Native WebSocket Client (useMatchWebSocket)"]

    subgraph Server["Backend Server (Express 5 + TypeScript ESM)"]
        Security["Helmet + CORS + Rate Limiter + Sanitizer"]
        AuthMW["Auth Middleware (JWT + Live DB Role Check)"]
        Routes["REST Routes (/api/*)"]
        WS["Native WebSocket Server (ws) /ws?matchId=:id&since=:seq"]
        Engine["Cricket Scoring Engine & Demo Simulator (auto-starts on boot)"]
        Gemini["Google Gemini AI (@google/genai)"]
        Queue["Async Commentary Queue (bounded concurrency)"]
    end

    subgraph Mongo["MongoDB Atlas (Mongoose 9)"]
        Collections["users, teams, players, matches, innings, balls, commentaries, predictions, chatmessages, appsettings"]
        GridFS["GridFS Bucket: images"]
    end

    Browser --> Client
    Client --> Axios --> Security --> Routes --> AuthMW --> Collections
    Routes --> Engine --> Collections
    Engine --> WS
    Engine --> Queue --> Gemini
    Queue --> Collections
    Queue --> WS
    Routes --> Gemini
    WSClient <-->|"Synchronized Replay + Live Events"| WS
    Browser -->|"GET /api/uploads/:id"| GridFS
```

## 2. Core Real-Time & AI Flows

### A. Native WebSocket Synchronization Protocol (`ws`)
- Endpoint: `ws://<host>/ws?matchId=<ObjectId|demo>&since=<lastSequence>`
- On connect, each socket enters **`synchronizing`** state and **buffers live broadcasts** while replaying missed deliveries in **100-ball chunks** (up to `2000` balls, strictly ascending `seq`/`sequence` with `type: "ball"` and `replayed: true`).
- Sends `snapshot`, flushes buffered live events strictly after `lastSentSequence` (deduplicated & sorted), and transitions to **`live`** mode.
- Read-only public stream (`maxPayload: 4096`, `20`/IP, `1000` global, production `Origin` check, `30s` heartbeat).

### B. Always-Live Demo Simulator
- Starts automatically after MongoDB connects on server boot (`startDemoSimulatorOnBoot()`).
- Simulates realistic 2-innings T20 matches (`>= 2s` interval), phase-aware scoring, bowler quotas, and Gemini AI commentary.
- Preserves completed matches permanently in MongoDB and automatically rolls into a fresh demo match forever.
- Clean reproducible seeding: `npm run seed` (`server/src/scripts/seedDemo.ts`).

### C. Over Predictions & Leaderboard
- Model enforces unique `{ userId, matchId, inningsNumber, over }`.
- Submission checks over start & inserts inside a **MongoDB transaction** to eliminate TOCTOU races.
- Predictions lock atomically on the first delivery of an over and score from **all** stored `Ball` records (including wides/no-balls) once `overCompleted === true`: Exact = `10 pts`, Adjacent = `3 pts`, Miss = `0 pts`.

### D. Moderated Live Fan Chat
- `POST /api/matches/:matchId/chat` (supports `{ text }` and `{ message }`, plus `demo` alias).
- Enforces **5 messages per 10 seconds** per user & per match (`429`).
- Moderates with Gemini (+ deterministic fallback) **before publishing**:
  - Abusive → stored `hidden` for admin review, **never broadcast**, HTTP `422`.
  - Allowed → stored `visible`, broadcast over WebSocket (`type: "chat_message"`), HTTP `201`.

### E. Grounded "Ask the Match" AI Q&A
- `POST /api/matches/:matchId/ask` computes verified facts from MongoDB scorecard & ball records first.
- Gemini converts verified facts into a natural answer.
- `validateAnswerNumbers()` programmatically extracts numerical claims and rejects unsupported numbers, falling back to the deterministic backend answer.
- Unknown questions strictly return `"I cannot determine that from the available match data."`

## 3. REST Contract Highlights

- `GET /api/health` → `{ "status": "ok" }`
- `GET /api/health/ready` → DB, WebSocket, Gemini & queue readiness
- `POST /api/auth/signup` & `POST /api/auth/login` → `{ token, user }` (+ HttpOnly cookie)
- `GET /api/matches/:matchId/balls?since=:seq` → `{ balls: [...] }` (ascending, unpaginated, supports `demo`)
- `POST /api/matches/:matchId/simulate` → admin-only simulation trigger
- `GET /api/matches/:matchId/leaderboard` & `GET /api/predictions/leaderboard`
- `GET /api/matches/:matchId/predictions` & `POST /api/matches/:matchId/predictions` (accepts `innings` or `inningsNumber`)
- `GET /api/matches/:matchId/chat` & `POST /api/matches/:matchId/chat` (accepts `text` or `message`)
- `POST /api/matches/:matchId/ask`
- `GET /api/matches/:matchId/commentary`
