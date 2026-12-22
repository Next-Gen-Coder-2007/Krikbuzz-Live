# Krikbuzz Live — Architecture

This document describes the current system architecture of **Krikbuzz Live** (`client/` + `server/` + MongoDB & GridFS).

## 1. High-Level System Architecture

```mermaid
flowchart LR
    Browser["Web Browser (React 19 + Vite + TypeScript)"]
    Client["Client UI (Tailwind CSS v4, Router, Framer Motion)"]
    Axios["Axios API Client (withCredentials: true)"]

    subgraph Server["Backend Server (Express 5 + TypeScript ESM)"]
        Security["Helmet (CORP cross-origin) + CORS + Cookie Parser"]
        AuthMW["Auth Middleware (JWT HttpOnly Cookie + DB Role Check)"]
        Routes["REST Routes (/api/*)"]
        Controllers["Controllers (Zod Runtime Validation)"]
        Multer["Multer Memory Storage (2 MB limit)"]
    end

    subgraph Mongo["MongoDB (Mongoose 9)"]
        Collections["Collections: users, teams, players"]
        GridFS["GridFS Bucket: images (files + chunks)"]
    end

    Browser --> Client --> Axios
    Axios -->|"HTTP/JSON + Multipart + Cookies"| Security
    Security --> Routes
    Routes --> AuthMW --> Controllers
    Routes -->|"POST /api/uploads"| Multer --> Controllers
    Controllers --> Collections
    Controllers --> GridFS
    Browser -->|"GET /api/uploads/:id"| GridFS
```

## 2. Request & Auth Flow

All admin endpoints verify both the signed JWT cookie **and** the user's live role in MongoDB so role changes take effect immediately.

```mermaid
sequenceDiagram
    participant U as Admin Browser
    participant API as Express API
    participant MW as requireAuth / requireAdmin
    participant DB as MongoDB

    U->>API: POST /api/auth/login (email, password)
    API->>DB: Find user & verify bcrypt hash
    DB-->>API: User record
    API-->>U: 200 OK + Set-Cookie (HttpOnly JWT)

    U->>API: GET /api/teams (Cookie attached)
    API->>MW: Verify JWT signature & expiry
    MW->>DB: User.findById(sub).select("role")
    DB-->>MW: role = "admin"
    MW->>API: Attach res.locals.user & continue
    API->>DB: Query Team collection
    DB-->>API: Teams list
    API-->>U: 200 OK { teams }
```

## 3. GridFS Image Upload Flow

Team logos and player profile images are stored in MongoDB GridFS (not on local disk).

```mermaid
sequenceDiagram
    participant UI as ImageUpload Component
    participant API as POST /api/uploads
    participant GFS as GridFS Bucket ("images")
    participant IMG as Browser <img> Tag

    UI->>API: multipart/form-data (image file <= 2 MB)
    API->>API: requireAuth + requireAdmin + MIME check
    API->>GFS: Stream buffer to images bucket
    GFS-->>API: fileId
    API-->>UI: 201 Created { id, url }
    UI->>IMG: Render <img src="/api/uploads/:id" />
    IMG->>GFS: GET /api/uploads/:id (public stream, cached)
    GFS-->>IMG: Image bytes + Content-Type + nosniff
```

## 4. API Route Map

| Base Path | Method | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public | Server health check |
| `/api/auth` | `POST /signup`, `POST /login`, `POST /logout` | Public | Account auth & HttpOnly cookie session |
| `/api/auth` | `GET /me` | `requireAuth` | Fetch current authenticated user |
| `/api/admin` | `GET /` | `requireAuth`, `requireAdmin` | Verify live admin access |
| `/api/teams` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id` | `requireAuth`, `requireAdmin` | Teams CRUD with search & filters |
| `/api/players` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id` | `requireAuth`, `requireAdmin` | Players CRUD with role/style validation |
| `/api/uploads` | `GET /:id` | Public | Stream image from GridFS |
| `/api/uploads` | `POST /`, `DELETE /:id` | `requireAuth`, `requireAdmin` | Upload/delete PNG, JPEG, WebP, GIF (≤ 2 MB) |

## 5. Repository Structure

```text
Krikbuzz Live/
├── client/
│   └── src/
│       ├── api/client.ts                # Axios instance & error helper
│       ├── components/
│       │   ├── Modal.tsx                # Shared accessible flat modal
│       │   ├── ImageUpload.tsx          # Shared GridFS uploader
│       │   ├── Loader.tsx               # Shared loading indicator
│       │   ├── admin/
│       │   │   ├── AdminLayout.tsx      # Protected admin shell + header
│       │   │   ├── AdminSidebar.tsx     # Collapsible responsive sidebar
│       │   │   ├── adminNav.ts          # Sidebar navigation config
│       │   │   ├── teams/               # Teams Management page & modals
│       │   │   └── players/             # Players Management page & modals
│       │   └── home/                    # Public landing page sections
│       ├── context/MessageContext.tsx   # Global 5s toast notifications
│       ├── data/countries.ts            # ISO 3-letter country list
│       └── pages/                       # Home, Login, Register, Dashboard, Admin
├── server/
│   └── src/
│       ├── controllers/                 # auth, health, team, player, upload
│       ├── middleware/auth.middleware.ts# JWT cookie + live admin role check
│       ├── models/                      # user, team, player (*.model.ts)
│       ├── routes/                      # Express route definitions
│       └── server.ts                    # Express bootstrap & MongoDB connect
└── docs/
    ├── architecture.md
    └── database.md
```

## 6. Design & Architectural Choices

- **Modular Monolith (`routes → controllers → models`):** Keeps standard CRUD simple without premature `services/` boilerplate.
- **Planned Next (Live Match Engine):** When adding real-time ball-by-ball scoring, introduce `server/src/services/` (`scoring.service.ts`, `matchState.service.ts`) and Socket.IO so scoring logic is shared cleanly between REST endpoints and WebSocket events.
- **Security Defaults:** HttpOnly cookies (`SameSite=Lax`), live DB role verification on admin routes, bcrypt password hashing (12 rounds), Zod runtime validation on all inputs, Helmet (`cross-origin` resource policy for GridFS images), escaped regex search queries, and strict image MIME/size limits.
