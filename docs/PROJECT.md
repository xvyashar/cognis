# cognis — project knowledge base

Cognis is a simple face-recognition based attendance system. Members enroll a face once; at an event they stand in front of a camera, the app recognizes them and records attendance. Admins manage members, events and attendance reports.

Status: auth backend and devices/members/events CRUD, face enrollment, two-step check-in and attendance reporting implemented (Postgres + pgvector, migrations, admin/device JWT login); the frontend admin shell has Devices, Members, Events and Attendance Logs pages wired to the API, and `/check-in` runs the device kiosk flow. Face enrollment (capture/upload → validation → embedding) runs in the Add/Edit Member dialog and the embedding is stored in `face_embeddings` through the admin API. This document is the intended design, not a description of implemented features unless noted.

## Product requirements

### Admin dashboard
- **Members management** — create, list, edit, deactivate or delete members; enroll/update their face.
- **Events management** — create and manage events (name, schedule, location, status).
- **Attendance report** — per-event attendance list; who attended, when; export.

### Main user page
- **Submit face** — capture from camera so the member can be recognized (enrollment or check-in).
- **Submit attendance** — identify the member from a captured face and record attendance for the active event.

## Architecture

```
Browser (Next.js)
  camera frame -> face detection -> crop -> embedding (client-side)
        |  POST embedding (+ event id)
        v
NestJS API
  -> pgvector similarity search over face_embeddings
  -> nearest member above threshold
  -> insert attendance row (idempotent per member/event)
  -> respond member + attendance status
        |
        v
PostgreSQL + pgvector
```

### Frontend responsibilities
- Camera access and frame capture (`getUserMedia`).
- Face detection and alignment in the browser.
- Embedding extraction in the browser (per requirements).
- Calling the backend with the numeric embedding; rendering match result and attendance state.
- Admin CRUD screens and attendance report.

### Backend responsibilities
- Own all persistence (Postgres) and business rules.
- Store enrolled embeddings with member id, model name and dimension.
- 1:N nearest-neighbor lookup via pgvector, with a configurable similarity threshold.
- Persist attendance scoped to an event, avoiding duplicates.
- Serve admin APIs and reports. No raw video is required by the design.

Backend must stay model-agnostic but must validate the embedding dimension/model it accepts. The frontend and backend must agree on one embedding model and version.

## Authentication and authorization (implemented)

Two kinds of principals, both authorised with JWTs signed by the backend:

| Principal | How it signs in | Role | Reach |
| --- | --- | --- | --- |
| Admin | `POST /auth/admin/login` with the credentials from `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` | Admin console APIs |
| Device | `POST /auth/device/login` with the generated device access token | `device` | Check-in APIs |

- There is exactly one admin. `ADMIN_USERNAME` / `ADMIN_PASSWORD` create it on the first start, when no admin row exists; after that the console owns it. The Account page (`/admin/account`) changes the username and password through `PATCH /admin/account`, which requires the current password, so a restart never overwrites a changed credential.
- Devices are registered by the admin. Each device has a random `cgn_`-prefixed token; only its SHA-256 hash and last four characters are stored, and the plaintext token is returned once at creation/rotation. A token expires after the device's validity period; rotating replaces the hash, so the previous token stops working immediately.
- Access tokens carry `sub` and `role`; the guard rejects a missing/invalid/expired token with 401 and the role guard rejects a wrong role with 403. Device access tokens are short-lived (`DEVICE_JWT_TTL_SECONDS`) and are exchanged from the long-lived device token.
- Password hashes use Node's built-in scrypt (no native dependency). The comparison is constant-time and an unknown username still pays the hashing cost.
- The frontend keeps the JWT in `localStorage` under a per-role key and checks it with `GET /auth/me`; the API remains the real boundary, the client guard only redirects.

## Check-in flow (implemented)

Check-in is a two-step flow, device-authenticated (`role: device`):

1. `POST /attendance/identify` with `{ embedding, model }` finds the nearest active member by pgvector cosine similarity. A miss returns `{ matched: false, reason: 'no_match' }` with no member data. A hit returns the member and the eligible events whose occurrence is running at the current time — one-off events with `startsAt <= now <= endsAt`, repeating events whose weekly occurrence (on a `repeatDays` weekday, time window taken from `startsAt` to `endsAt`, starting on or after `startsAt`, server local time zone) covers now — and where `isOpen` is true or the member is in `event_members`; ordered by `startsAt`, each with `alreadyCheckedIn` for the current occurrence date.
2. The kiosk selects the first event by default and lets the user pick another, then calls `POST /attendance` with `{ embedding, model, eventId }` (or no `eventId` when no event is eligible, which records an unattached row). The backend re-identifies the face (so the client cannot forge a member id), re-checks that an occurrence is running and the member is eligible, records the calling device from its JWT (`device_id`, `ON DELETE SET NULL`), and inserts idempotently (`unique (event_id, member_id, occurrence_date)`); a repeat scan in the same occurrence returns `already_checked_in` with the original time, while a later occurrence can check in again.

The match threshold is `FACE_MATCH_THRESHOLD` (default `0.363`, configurable by env). `GET /attendance` and `GET /events/:id/attendance` (admin only) return cursor-paginated report rows joined with member, event and device metadata (`deviceId`, `deviceName`); `event_id` is nullable, so a log with no event returns `eventId: null` / `eventName: "Not Attached"`. The admin Attendance Logs page filters on the server (`q`, `tags`, `from`, `to`; `tags` is a comma-separated list of event ids and/or `not-attached`), loads pages with the cursor, and exports all matching rows as CSV by paging through the API. It lets the admin edit each log's event (attach or detach), device (or none) and check-in time through `PATCH /attendance/:id` (admin only), and delete logs through `DELETE /attendance/:id` (admin only). "Already checked in" is tracked per `(event_id, member_id)`: a repeating event still has one attendance row per member, not one per occurrence.

## Proposed stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend | Next.js 16 App Router, React 19, Tailwind CSS 4 | Already scaffolded |
| Backend | NestJS 12, ESM, Vitest | Already scaffolded |
| Primary DB | PostgreSQL 18 (Compose service `db`) | In use; migrations run at backend startup |
| Auth | JWT (HS256, `@nestjs/jwt`) + scrypt password hashing | Admin and device tokens; see *Authentication* below |
| Vector search | pgvector extension | Suggested; stores embeddings in the primary DB |
| Face/embedding | MediaPipe Face Landmarker + SFace int8 via ONNX Runtime Web | 128-d, Apache-2.0 weights; see *Face pipeline* below |
| API contract | REST + OpenAPI | `@nestjs/swagger` is first-party |

Nest first-party packages should be checked before adding third-party libraries (see `backend/AGENTS.md`): `@nestjs/typeorm` or `@nestjs/drizzle` for Postgres, `@nestjs/config`, `@nestjs/swagger`, `@nestjs/throttler`, `@nestjs/terminus`.

## Draft data model

Names are provisional; pick one ORM and keep migrations in the backend.

```sql
-- extension
CREATE EXTENSION IF NOT EXISTS vector;

members (
  id           uuid primary key,
  full_name    text not null,
  identifier   text unique,          -- student no. / employee no.
  email        text unique,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

  face_embeddings (
  id           uuid primary key,
  member_id    uuid not null references members(id) on delete cascade,
  embedding    vector(128) not null,  -- SFace; model changes need a new column/table
  model        text not null,         -- e.g. "sface-2021dec-int8"
  quality      real,                  -- optional capture score
  created_at   timestamptz not null default now()
);
CREATE INDEX ON face_embeddings USING hnsw (embedding vector_cosine_ops);

events (
  id           uuid primary key,
  name         text not null,
  description  text,
  location     text,
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  status       text not null default 'draft',  -- draft | active | closed
  created_at   timestamptz not null default now()
);

attendance (
  id                 uuid primary key,
  event_id           uuid not null references events(id) on delete cascade,
  member_id          uuid not null references members(id) on delete cascade,
  checked_in_at      timestamptz not null default now(),
  similarity_score   real not null,
  matched_embedding  uuid references face_embeddings(id),
  source             text not null default 'face',  -- face | manual
  unique (event_id, member_id)
);
```

Notes:
- The `unique (event_id, member_id)` constraint makes check-in idempotent; treat a repeat scan as "already checked in" rather than an error.
- HNSW index is good for online lookups; IVFFlat needs training data. Both depend on the chosen distance operator — match it exactly (`vector_cosine_ops` with `<=>`).
- Store the model name so embeddings from different models are never mixed. A model change requires re-enrollment.

## Draft API

```
POST   /auth/admin/login            { username, password } -> admin JWT
POST   /auth/device/login           { token } -> device JWT
GET    /auth/me                     current principal (admin or device)

GET    /devices                     admin only
POST   /devices                     admin only, returns the plaintext token once
PATCH  /devices/:id                 admin only
DELETE /devices/:id                 admin only
POST   /devices/:id/token           admin only, rotates the token and returns it once

POST   /members                     create member
GET    /members                     list/search members
GET    /members/:id
PATCH  /members/:id
DELETE /members/:id                 hard delete (cascades face, event memberships, attendance)

POST   /members/:id/embeddings      enroll one face embedding
GET    /members/:id/embeddings      count/metadata, never return vectors to clients
DELETE /members/:id/embeddings/:eid

POST   /events
GET    /events                      cursor-paginated list (limit, cursor, q); same shape for GET /members and GET /devices
GET    /events/:id
PATCH  /events/:id

POST   /attendance/identify         { embedding, model } -> match, score and eligible events
POST   /attendance                  { embedding, model, eventId } -> idempotent check-in
GET    /attendance                  admin-only cursor-paginated check-in logs (limit, cursor, q, tags, from, to)
PATCH  /attendance/:id              admin-only edit of event, device and check-in time
DELETE /attendance/:id              admin-only delete of a log
GET    /events/:id/attendance       admin-only report rows for an event
GET    /events/:id/attendance.csv   export (not implemented; the admin page exports filtered rows client-side)

GET    /health                      readiness/liveness
```

`POST /attendance/identify` should not leak member lists on failure: return `matched: false` with a generic reason. The optional two-step flow (identify, then confirm) makes manual correction possible; the single-step flow is simpler for the user page.

## Face pipeline (implemented, client-side)

Enrollment runs entirely in the browser from the Members dialog:

```
camera frame / uploaded image
  -> ≤1280px canvas (never mirrored)
  -> MediaPipe Face Landmarker (IMAGE mode, numFaces: 2)
       0 faces -> reject, >1 face -> reject
  -> quality gates: face size, roll/yaw, exposure, sharpness
  -> 5-point similarity transform -> 112x112 aligned crop
  -> SFace int8 ONNX via ONNX Runtime Web -> 128-d L2-normalised vector
```

- Model: `face_recognition_sface_2021dec_int8.onnx` (9.9 MB, Apache-2.0, OpenCV Zoo), id `sface-2021dec-int8`, dimension 128.
- Detector: MediaPipe `face_landmarker.task` (3.8 MB) plus its WASM runtime; ONNX Runtime Web supplies the recognition runtime.
- Preprocessing must match OpenCV `FaceRecognizerSF`: 112x112 RGB, NCHW, **raw 0-255 values** (no /255, no mean/std). Alignment targets are the ArcFace canonical five points.
- Duplicate warning at cosine ≥ 0.45 against the embeddings held in the session. Check-in matching will use a lower, separately tuned threshold.
- Enrollment analysis runs in a module worker (`lib/face/worker/`), so a capture never blocks the dialog. The live preview runs on the page (`lib/face/live-preview.ts`) because MediaPipe only gets its GPU delegate there; it loads its own `VIDEO`-mode landmarker on first use (the model is already HTTP-cached by then).
- The landmarker is switched to `VIDEO` mode (landmark tracking between frames) while the camera is open and back to `IMAGE` for capture; the graph rebuilds on each switch, so it happens once per transition, not per frame. The preview box is returned as fractions of the frame, so `drawFaceBox` maps it through the same `object-cover` scale as the video whatever the preview resolution (224px wide by default). The square disappears unless exactly one face is present.
- On the dev machine, with a real camera, the square updates ~29/s and the page renders at ~30 fps while the camera is open: one preview detect costs ~25-30 ms on the GPU delegate, against ~50 ms on the CPU path a worker is limited to. Measure this with a real camera — a synthetic `captureStream` canvas redrawn on the page thread inflates both numbers badly. A `willReadFrequently` canvas is several times slower than a GPU-backed one, and feeding the full video element is slower than a small copy.
- Code is split by responsibility in `frontend/src/lib/face/`: `assets`, `tasks`, `pipeline`, `live`, `duplicates`, `canvas`, `source`, `runtime` (worker client) and `worker/` (protocol + inference host).
- Assets are staged by `frontend/scripts/sync-face-assets.mjs` (predev/prebuild) and served `immutable`; ~43 MB first run, cached afterwards, with an explicit download-progress panel in the dialog.
- Enrolling a face saves the member first, then posts the 128-d vector to `POST /members/:id/embeddings`. The backend validates the model id and dimension, stores one vector per member (re-enrolling replaces it) and returns only a summary (`model`, `quality`, `createdAt`). `DELETE /members/:id/embeddings` removes it. The aligned preview crop never leaves the browser, and vectors are never returned or logged.
- The duplicate warning asks the server (`POST /members/embeddings/check`) for the nearest other member with pgvector cosine distance and warns at ≥ 0.45. A failed check only skips the warning.

## Key risks and constraints

- **Biometrics are sensitive data.** Embeddings are personal data. Keep them server-side, never expose vectors in API responses or logs, require consent for enrollment, and allow deletion of a member's embeddings. Admin endpoints need auth before this goes anywhere real.
- **Matching quality.** A fixed threshold will produce false accepts/negatives. Plan to tune it against enrolled data and to surface confidence. Consider rejecting low-quality captures at the frontend.
- **Multiple faces in frame.** Define behavior: use the largest face, or reject until exactly one face is present.
- **Liveness / spoofing** (photo of a photo) is out of scope for v1; record it as known debt.
- **Browser embedding cost.** First run downloads ~43 MB (two WASM runtimes plus two models); it must stay lazy, cached and visible to the admin. Inference itself is ~50-100 ms per capture.
- **Event scoping.** Attendance must belong to an event. Decide how the user page knows which event is active (admin-selected active event, QR code, or URL path).

## Out of scope for v1

- Payroll/HR integration, notifications, offline mode, native mobile apps.
- Anti-spoofing / liveness detection.
- Multi-tenant organizations.
