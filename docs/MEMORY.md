# Memory

Working memory for agents. Update this file as decisions are made. Anything marked "planned" or "open" is not implemented.

## Current state (2026-11-20)

- Repo is a two-app monorepo; the backend is still the original scaffold plus these docs.
- `backend/`: fresh NestJS 12 app. Only `AppController` (`GET /` -> "Hello World!"), `AppService`, `AppModule`, `main.ts`. One spec, one e2e spec. No DB, config, auth, validation, CORS, Swagger, or modules yet.
- `frontend/`: Next.js 16 app with a static landing page at `/` (`src/app/page.tsx`: product intro, the three check-in steps, privacy/self-hosting points, primary action into `/admin`) and an admin shell. `/admin` redirects to `/admin/members`. The members page is a client-side list UI with mock data, live search, a per-row active toggle, icon-only edit/delete actions, local-only delete, and one native `<dialog>` form shared by "Add member" and per-row editing; all changes stay in local state. The events page follows the same pattern: mock events with name, description, start and end date/time, an open-to-all switch, a restricted member picker, and weekly recurrence on selected weekdays; the desktop table shows Event / When / Members / Open / Repeating / Actions with inline open and repeat toggles. The attendance logs page is a read-only list of mock check-ins: search by member name/ID/email, event filter tags (filled when selected, plus "Only Attached" for logs with an event and "Not Attached" for logs with none), a from/to date and time range using the same calendar popover as the event form (`src/app/admin/_components/date-time-picker.tsx`), a clear-filters action, and an export button that downloads the filtered rows as CSV. The devices page manages devices (name, description, access token validity in days) with the same table/dialog pattern; each row shows a masked token and its expiry, plus a "Rotate" button that issues a fresh token and restarts the lifetime, or "Re-generate" once the token has expired. Admin mock data lives in `src/app/admin/_data/` (`members.ts`, `events.ts`, `attendance-logs.ts`, `devices.ts`) and is shared between pages. Layout is responsive: the admin sidebar becomes a horizontal top nav below `md`, and the tables switch to stacked cards below `lg`. No camera code or API client yet.
- `frontend/src/lib/face/` is split by responsibility: `assets` (download), `tasks` (MediaPipe creation), `pipeline` (detect → align → quality → embed with injected deps), `live` (preview square), `duplicates`, `canvas`, `source` (bitmap capture), `runtime` (worker client) and `worker/` (protocol + inference host). There is no `enroll.ts` and no module-level runtime singleton outside `runtime.ts`.
- `frontend/` Members dialog now has **face enrollment**: an optional section inside the Add/Edit dialog with Upload (default) and Camera tabs, a one-time generic "Loading face libraries…" progress bar (the per-library list was removed — users don't need to know which runtime is which), a spinner while the embedding is computed, quality validation, an aligned-crop preview showing only the 0-100 quality score, a duplicate-member warning and replace/remove. Embeddings live in `MembersPage` state only (`faceEnrollments`), mirroring the existing mock data; nothing is persisted or sent anywhere.
- `frontend/` has a kiosk **check-in page** at `/check-in` (linked from the landing header): product copy plus a camera frame that fills the rest of the viewport (one screen, no scrolling) with the same live square as enrollment, reusing `src/components/face-camera.tsx`. It only runs the live preview (`lib/face/live-preview.ts`); recognition, event selection and attendance writes are not implemented.
- `frontend/` brand: the logo is a single-color "scan square" (four rounded brackets around a filled dot — the check-in square closing on a face) with the lowercase `cognis` wordmark. `src/components/logo.tsx` exports `LogoMark` and `Logo`; the landing header, check-in header and admin sidebar use it, and `src/app/icon.svg` is the favicon/app icon (same mark on a near-black tile). Keep the two in sync.
- `frontend/` theme: app-wide dark theme tokens in `src/app/globals.css` (`background`, `foreground`, `surface`, `surface-hover`, `line`, `muted`, `success`, `warning`, `danger`). Pages use the semantic Tailwind utilities (`bg-background`, `text-muted`, `border-line`, …), not raw colors. The body paints a CSS dot-grid texture (28px fine grid + offset 56px accent grid) that fades toward the bottom, so page wrappers must stay transparent to let it show.
- No Docker, no Postgres instance, no pgvector, no migrations, no CI, no `.env` files in the repo.
- Backend README/AGENTS still describe Nest defaults; treat nested AGENTS.md as authoritative for backend conventions.

## Decisions log

| Date | Decision | Rationale / status |
| --- | --- | --- |
| 2026-11-17 | Monorepo with separate backend and frontend npm projects | Existing scaffold; keep apps independently runnable |
| 2026-11-17 | Face embedding is computed in the browser and sent to the backend | Given requirement; backend stays agnostic but must record model and dimension |
| 2026-11-17 | PostgreSQL as primary DB, pgvector for embeddings | One datastore, transactional attendance writes plus vector search |
| 2026-11-17 | Attendance is event-scoped with `unique (event_id, member_id)` | Idempotent check-in; reports are naturally per event |
| 2026-11-17 | Store one row per enrollment sample; allow multiple samples per member | More samples improve accuracy; model field prevents mixing |
| 2026-11-17 | UI style is dark, minimalistic, black and white | Owner preference; see Frontend UI design in `CONVENTIONS.md` |
| 2026-11-20 | Event `open` flag means every member may attend; when off, attendance is scoped to selected members | Admin UI switch semantics; backend field still pending |
| 2026-11-20 | v1 recurrence is weekly on selected ISO weekdays (1=Mon .. 7=Sun), with no interval or end date | Owner picked a weekday picker; covers weekly events without a calendar rule engine |
| 2026-11-20 | Admin mock data is shared through `frontend/src/app/admin/_data/` | Events need the same members; replace with API data when the client lands |
| 2026-11-20 | Events carry `startsAt` and `endsAt`; the form's calendar picks the start day, the end time rolls to the next day when it is not after the start | Overnight events stay expressible without a second calendar, and changing the start keeps the duration |
| 2026-11-20 | Attendance log export is CSV of the currently filtered rows | Matches the assumed report format; date/time range and event tags are the requested filters |
| 2026-11-20 | Admin date/time parsing, icons, row actions and the destructive-action confirm dialog live in `src/app/admin/_lib/datetime.ts` and `src/app/admin/_components/` | Three pages had diverging copies of the same calendar, formatters and SVG icons; one copy keeps formats and behavior aligned |
| 2026-11-20 | The attendance "To" filter defaults to 23:59 when a day is picked without a time | Defaulting to 00:00 silently excluded that day's check-ins from the range |
| 2026-11-20 | Device token expiry is derived from `tokenIssuedAt + tokenValidityDays`; rotate/re-generate only replaces the token and resets the issue time | One rule drives the displayed expiry, so editing the validity duration immediately changes when the current token expires |
| 2026-11-20 | CSV cells that start with `=`, `+`, `-`, `@` are prefixed with `'` and the file is written with a UTF-8 BOM | Member-supplied strings must not execute as spreadsheet formulas, and Excel needs the BOM to read non-ASCII names |
| 2026-11-20 | Embedding model is **SFace int8** (`sface-2021dec-int8`, 128-d, Apache-2.0), detection/landmarks via **MediaPipe Face Landmarker**, inference via **ONNX Runtime Web** | Only commercial-safe recognizer found; ArcFace/InsightFace weights are non-commercial research-only, which an open-source university deployment cannot rely on. SFace int8 scores 0.9932 vs 0.9940 fp32, so the smaller weights cost ~nothing |
| 2026-11-20 | The block-quantized `int8bq` variant is rejected; the plain `int8` model is used | int8bq declares its quantized weights as graph inputs, so ONNX Runtime demands all 30 of them in the feed and inference fails |
| 2026-11-20 | Model binaries and WASM are gitignored and staged by `scripts/sync-face-assets.mjs` (predev/prebuild, SHA-256 verified) | ~43 MB of binaries in git is avoidable, and the app must stay self-hosted rather than depend on a CDN |
| 2026-11-20 | Enrollment gates: exactly one face, interocular ≥ 40px, face ratio ≥ 0.18, roll ≤ 12°, yaw ratio ≤ 0.30, luma 55-205, clipped < 12%, sharpness ≥ 120 | A single bad capture in the gallery is worse than asking for a retake; the sharpness floor was calibrated on 112px crops (sharp ≈ thousands, 4px blur ≈ 180, heavy blur < 45) |
| 2026-11-27 | The camera frame is one shared component (`src/components/face-camera.tsx`) driven by a `preview(frame)` function, with capture optional; enrollment passes `runtime.preview`, check-in passes `previewFace` | Enrollment needs the worker (analyze) and check-in only needs the live detector, so binding the frame to `FaceRuntime` would make the kiosk download the 43 MB recognition assets it never uses |
| 2026-11-27 | `/check-in` is a fixed-height (`h-dvh`, no scroll) column where the camera frame takes the leftover space (`flex-1` + `min-h-0`) instead of a fixed aspect ratio | A kiosk screen must not scroll; letting the frame absorb the space keeps the page on one screen at any window size, and the shared `FaceCamera` accepts a `className`/`frameClassName` so enrollment keeps its square |
| 2026-11-27 | The live camera preview switches the landmarker to `VIDEO` mode and back to `IMAGE` for capture, instead of creating a second landmarker | A second instance would re-run the 15 MB WASM load for one rectangle. `setOptions({runningMode})` does rebuild the graph, but that happens twice per camera session rather than per frame |
| 2026-11-27 | Live frames go through a GPU-backed 2D canvas, never one created with `willReadFrequently` | A software-backed canvas has to be copied back for every GPU upload: 81 ms/frame vs 21 ms at the same size. Passing the video element straight to the graph was also slower (33 ms) |
| 2026-11-27 | Enrollment analysis runs in a module worker; the live preview runs on the main thread | Workers get no GPU delegate from MediaPipe: 50 ms per preview frame there (15 updates/s) versus ~25 ms on the main thread with GPU (29 updates/s). Enrollment is rare and heavy, so keeping it off the main thread costs nothing visible; the preview is what the user watches, so it gets the fast path. Trade-off: the page renders at ~30 fps while the camera is open, and the landmarker is loaded twice (worker + page) |
| 2026-11-27 | Measure preview smoothness against a real camera, not a synthetic `captureStream` canvas | A fake stream that redraws a 1280x720 canvas 20x/s on the page thread added ~50 ms per frame and made the same code read as 12 updates/s at 80 ms rAF; the real camera measured 29 updates/s |
| 2026-11-27 | The live box is returned as fractions of the frame, not pixels | The worker sees a 224px preview while the video element is 1280x720; pixel coordinates from the worker drew the square off-canvas. Fractions keep `drawFaceBox` resolution-independent |
| 2026-11-27 | A dedicated `blaze_face_short_range` FaceDetector for the preview was tried and abandoned | The 230 KB model loaded and its graph ran, but it returned zero detections even at `minDetectionConfidence: 0.25` and in IMAGE mode, in the worker. Do not re-attempt without testing the model standalone first |
| 2026-11-27 | Logo is a monochrome bracket reticle around a dot, drawn in `currentColor`; no separate image asset in the UI | The product's only signature visual is the live face square, so the mark reuses it at 20px. Monochrome keeps it inside the black-and-white theme and lets it inherit `foreground` anywhere; the favicon repeats the mark on a dark tile so it survives a light browser tab |
| 2026-11-20 | Duplicate-enrollment warning at cosine ≥ 0.45 | Above the 0.363 verification threshold so a false duplicate alarm at enrollment does not block legitimate twins/relatives; identical photos score 1.0 and are caught |

## Open questions (resolve before/during implementation)

1. ~~**Face library and embedding model.**~~ **Resolved 2026-11-20:** MediaPipe Face Landmarker + SFace int8 (128-d) via ONNX Runtime Web. Remaining sub-question: the check-in match threshold (0.363 is the OpenCV starting point; tune on enrolled data).
2. **Matching policy.** Cosine distance with HNSW; what threshold? How many enrollment samples per member are required? What happens on ambiguous match (two members close)?
3. **Event selection on the user page.** Admin marks one event active? QR/URL per event? What is the flow on a shared kiosk?
4. **Auth.** Admin dashboard needs at least a simple login. User page may be kiosk-style (no member login) or per-member. Not designed yet.
5. **Two-step vs one-step check-in.** Identify then confirm (safer, more UI) vs identify-and-insert in one request (simpler). Decide before building the user page.
6. **Report export format and filters.** CSV is assumed; add date/event/status filters only if asked.
7. **Photo storage.** Only embeddings, or also a member profile photo? If photos are stored, use object storage, not the DB.

## Next steps (suggested order)

1. Resolve the embedding library/model question (open question 1); document dimension and version here.
2. Backend: add `@nestjs/config`, Postgres connection (`@nestjs/typeorm` or `@nestjs/drizzle`), pgvector setup and migrations for `members`, `face_embeddings`, `events`, `attendance`.
3. Backend: modules for members, events, attendance; schema validation via `StandardSchemaValidationPipe`; enable CORS for the frontend origin; `GET /health`.
4. Backend: enrollment endpoint and identify endpoint implementing threshold lookup + idempotent insert. Unit-test the matching/attendance logic with Vitest.
5. Frontend: API client + `NEXT_PUBLIC_API_URL`; wire admin members and events CRUD (mock-data UIs exist) to the backend; attendance report.
6. Frontend: ~~camera capture, face detection, embedding extraction~~ (done for admin enrollment) → build the check-in page with clear success/duplicate/no-match states, and wire enrollment to `POST /members/:id/embeddings` once the backend endpoint exists.
7. Add auth on admin routes, then hardening: rate limits, embedding deletion, consent copy, no-embedding logging.

## Gotchas

- Relative imports in backend code need the `.js` extension or the build/runtime breaks (ESM + NodeNext).
- Backend tests use Vitest globals (`src/**/*.spec.ts`), not Jest. `vi`, not `jest`.
- `npm run lint` in the backend is oxlint, not ESLint; the frontend uses ESLint.
- Port 3000 is the backend default; frontend dev server falls back to 3001. Point the frontend at the backend explicitly instead of relying on relative URLs.
- `next.config.ts` enables `cacheComponents`/`partialPrefetching`; camera and model code must live in client components.
- `frontend/tsconfig.json` enables typed routes — regenerate types by running the dev server or build; do not hand-write route prop types.
- pgvector index operator class must match the query operator (`<=>` cosine + `vector_cosine_ops`). Changing the embedding dimension requires a new column/table and re-enrollment.
- Do not return embeddings from any API. Do not log them. Treat enrollment data as sensitive personal data.
- Face model assets are staged, not committed: `frontend/public/{models,ort,mediapipe}` are gitignored and regenerated by `scripts/sync-face-assets.mjs` (runs on `predev`/`prebuild`; needs network on a clean checkout).
- ONNX Runtime Web is configured with `env.wasm.wasmBinary` (the downloaded wasm buffer) and `numThreads: 1`; multi-threading needs COOP/COEP cross-origin isolation, which would change headers for the whole app.
- `/models`, `/ort` and `/mediapipe` must keep the `immutable` Cache-Control headers from `next.config.ts`, or the one-time download repeats on every dialog open.
- The first enrollment download is ~43 MB uncompressed (two WASM runtimes, two models). Keep it lazy and keep the progress panel; do not preload it on page load.
- MediaPipe/TFLite logs to the wasm module's stderr ("INFO: Created TensorFlow Lite XNNPACK delegate for CPU."), and the loader defaults `printErr` to `console.error`, which Turbopack reports as an app error. `lib/face/landmarker.ts` passes a `printErr` filter through `globalThis.Module` (tasks-vision hands it to the wasm loader as its module config) so the chatter is downgraded instead. Keep that hook when changing the landmarker setup.

## Useful references

- NestJS docs index: https://docs.nestjs.com/llms.txt
- Backend agent notes: `backend/AGENTS.md` (first-party packages, ESM rules, Observe telemetry)
- Product/architecture detail: `PROJECT.md`
- Stack and commands: `CONVENTIONS.md`
