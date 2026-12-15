# cognis docs

Agent-facing knowledge base for this repository. Read `MEMORY.md` first when resuming work; read `PROJECT.md` for product scope and architecture. Working rules live in the root [AGENTS.md](../AGENTS.md).

| File | Contents |
| --- | --- |
| `PROJECT.md` | What cognis is, requirements, architecture, draft data model and API |
| `CONVENTIONS.md` | Stack, commands, code conventions, repo gotchas |
| `MEMORY.md` | Current state, decisions log, open questions, next steps |

Last updated: 2026-12-12 (Postgres + pgvector + JWT auth backend; admin Devices, Members and Events pages are wired to the API, Attendance is still a mock-data UI; Members dialog enrolls faces through `POST /members/:id/embeddings` with MediaPipe + SFace; `/check-in` shows the live camera with the face square and is gated by a device token).

## Quick reference

```
backend/    NestJS 12 API (ESM, Vitest, oxlint, Prettier)   http://localhost:3000
frontend/   Next.js 16 App Router + Tailwind 4              http://localhost:3001
```

```bash
# backend
npm run start:dev   # in backend/
npm run lint
npm test
npm run build

# frontend
npm run dev         # in frontend/
npm run lint
npm run build
```

PostgreSQL 18 is part of `docker-compose.yml` (`db` service); migrations run when the backend starts. Both apps are packaged with Docker Compose; see the root README for commands.
