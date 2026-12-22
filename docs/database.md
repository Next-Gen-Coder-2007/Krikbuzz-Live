# Krikbuzz Live — Database Schema & Diagrams

This document reflects the active MongoDB database schema managed by **Mongoose 9** and **GridFS**.

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    USERS {
        ObjectId _id PK
        string name
        string email UK
        string password "select: false (bcrypt)"
        enum role "fan | admin"
        date createdAt
        date updatedAt
    }

    TEAMS {
        ObjectId _id PK
        string name
        string shortName UK "2-6 uppercase alnum"
        string slug UK "lowercase kebab-case"
        enum teamType "international | franchise | domestic | club | other"
        enum gender "men | women | mixed"
        string country
        string countryCode "3 uppercase letters"
        string state "optional, hidden for international"
        string city "optional, hidden for international"
        string logo "optional GridFS URL"
        string description "optional"
        number foundedYear "optional, 1800..currentYear"
        string homeGround "optional"
        string primaryColor "optional #RRGGBB"
        string secondaryColor "optional #RRGGBB, != primary"
        enum status "active | inactive"
        date createdAt
        date updatedAt
    }

    PLAYERS {
        ObjectId _id PK
        string fullName
        string displayName
        string slug UK "lowercase kebab-case"
        date dateOfBirth "optional, 1900..5 years ago"
        string nationality
        string countryCode "3 uppercase letters"
        string state "optional"
        string city "optional"
        enum gender "men | women"
        string profileImage "optional GridFS URL"
        enum role "batter | bowler | all_rounder | wicket_keeper"
        enum battingStyle "right_hand | left_hand | none"
        enum bowlingStyle "fast | medium | off_spin | leg_spin | left_arm_orthodox | chinaman | none"
        number height "optional, 100..250 cm"
        string biography "optional"
        enum status "active | inactive | retired | suspended"
        date createdAt
        date updatedAt
    }

    IMAGES_FILES {
        ObjectId _id PK
        number length
        number chunkSize
        date uploadDate
        string filename
        object metadata "contentType, originalName, size"
    }

    IMAGES_CHUNKS {
        ObjectId _id PK
        ObjectId files_id FK
        number n
        binary data
    }

    IMAGES_FILES ||--o{ IMAGES_CHUNKS : "stores binary chunks"
    TEAMS }o--o| IMAGES_FILES : "logo URL references"
    PLAYERS }o--o| IMAGES_FILES : "profileImage URL references"
```

## 2. Collection Details

### `users` ([user.model.ts](../server/src/models/user.model.ts))

| Field | Type | Constraints |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary key |
| `name` | `String` | Required, trim, 2–80 chars |
| `email` | `String` | Required, unique, lowercase, trim, max 254 chars |
| `password` | `String` | Required, min 6 chars, bcrypt hashed, `select: false` |
| `role` | `Enum` | `"fan"` \| `"admin"` (default `"fan"`) |
| `createdAt` / `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

### `teams` ([team.model.ts](../server/src/models/team.model.ts))

| Field | Type | Constraints |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary key |
| `name` | `String` | Required, trim, 2–80 chars |
| `shortName` | `String` | Required, unique, uppercase, `/^[A-Z0-9]{2,6}$/` |
| `slug` | `String` | Required, unique, lowercase, `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` |
| `teamType` | `Enum` | `"international"` \| `"franchise"` \| `"domestic"` \| `"club"` \| `"other"` |
| `gender` | `Enum` | `"men"` \| `"women"` \| `"mixed"` |
| `country` | `String` | Required, trim, 2–60 chars |
| `countryCode` | `String` | Required, uppercase, `/^[A-Z]{2,3}$/` (UI auto-generates 3-letter ISO/cricket code) |
| `state` | `String` | Optional, cleared automatically for `international` teams |
| `city` | `String` | Optional, cleared automatically for `international` teams |
| `logo` | `String` | Optional `http(s)` URL (GridFS upload endpoint) |
| `description` | `String` | Optional, max 500 chars |
| `foundedYear` | `Number` | Optional integer, `1800` to current year |
| `homeGround` | `String` | Optional, max 120 chars |
| `primaryColor` | `String` | Optional `#RRGGBB` |
| `secondaryColor` | `String` | Optional `#RRGGBB`, must differ from `primaryColor` |
| `status` | `Enum` | `"active"` \| `"inactive"` |
| `createdAt` / `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

**Indexes:** `shortName` (unique), `slug` (unique), `{ status: 1, teamType: 1, gender: 1 }`, `{ country: 1 }`, `{ createdAt: -1 }`.

### `players` ([player.model.ts](../server/src/models/player.model.ts))

| Field | Type | Constraints |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary key |
| `fullName` | `String` | Required, trim, 2–100 chars |
| `displayName` | `String` | Required, trim, 2–60 chars |
| `slug` | `String` | Required, unique, lowercase, `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` |
| `dateOfBirth` | `Date` | Optional, between `1900-01-01` and 5 years ago |
| `nationality` | `String` | Required, trim, 2–60 chars |
| `countryCode` | `String` | Required, uppercase, `/^[A-Z]{2,3}$/` (UI auto-generates 3-letter code) |
| `state` | `String` | Optional, max 60 chars |
| `city` | `String` | Optional, max 60 chars |
| `gender` | `Enum` | `"men"` \| `"women"` |
| `profileImage` | `String` | Optional `http(s)` URL (GridFS upload endpoint) |
| `role` | `Enum` | `"batter"` \| `"bowler"` \| `"all_rounder"` \| `"wicket_keeper"` |
| `battingStyle` | `Enum` | `"right_hand"` \| `"left_hand"` \| `"none"` |
| `bowlingStyle` | `Enum` | `"fast"` \| `"medium"` \| `"off_spin"` \| `"leg_spin"` \| `"left_arm_orthodox"` \| `"chinaman"` \| `"none"` |
| `height` | `Number` | Optional, `100`–`250` cm |
| `biography` | `String` | Optional, max 1000 chars |
| `status` | `Enum` | `"active"` \| `"inactive"` \| `"retired"` \| `"suspended"` |
| `createdAt` / `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

**Role ↔ Style Rules (enforced on both UI and API):**

| Role | `battingStyle` | `bowlingStyle` |
| :--- | :--- | :--- |
| `batter` | Required (`right_hand` / `left_hand`) | Forced to `"none"` |
| `wicket_keeper` | Required (`right_hand` / `left_hand`) | Forced to `"none"` |
| `bowler` | Forced to `"none"` | Required (not `"none"`) |
| `all_rounder` | Required (`right_hand` / `left_hand`) | Required (not `"none"`) |

**Indexes:** `slug` (unique), `{ status: 1, role: 1, gender: 1 }`, `{ nationality: 1 }`, `{ createdAt: -1 }`.

### GridFS `images` Bucket (`images.files` & `images.chunks`)

Managed automatically by `mongoose.mongo.GridFSBucket(db, { bucketName: "images" })` via [upload.controller.ts](../server/src/controllers/upload.controller.ts).

- **Allowed MIME types:** `image/png`, `image/jpeg`, `image/webp`, `image/gif`
- **Max file size:** `2 MB`
- **Access:** Uploads/deletes require admin auth; reads (`GET /api/uploads/:id`) are public and cached (`immutable`, 1 year) with `X-Content-Type-Options: nosniff`.
