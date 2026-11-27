# cognis

Face-recognition based attendance system.

```
cognis/
├── backend/    NestJS API
├── frontend/   Next.js app
└── docs/       Product and technical notes
```

## Run with Docker (recommended)

Everything is packaged with Docker Compose: one image per app, no local Node install needed.

```bash
docker compose up --build
```

| Service  | URL                     | Image            | Source       |
| -------- | ----------------------- | ---------------- | ------------ |
| frontend | http://localhost:3001   | `cognis-frontend` | `frontend/`  |
| backend  | http://localhost:3000   | `cognis-backend`  | `backend/`   |

Both containers listen on port 3000 internally; Compose publishes the frontend on 3001 and the backend on 3000 so they don't collide on the host.

Useful commands:

```bash
docker compose up --build -d    # start detached
docker compose logs -f          # follow logs
docker compose down             # stop and remove containers
docker compose build backend    # rebuild a single image
```

### Configuration

| Variable              | Service  | Default                 | Purpose                                              |
| --------------------- | -------- | ----------------------- | ---------------------------------------------------- |
| `PORT`                | both     | `3000`                  | Port the app listens on inside the container         |
| `NEXT_PUBLIC_API_URL` | frontend | `http://localhost:3000` | Backend URL the browser calls (baked in at build time) |

`NEXT_PUBLIC_API_URL` is inlined into the client bundle during `npm run build`, so changing it needs a rebuild:

```bash
NEXT_PUBLIC_API_URL=https://api.example.com docker compose build frontend
```

On PowerShell:

```powershell
$env:NEXT_PUBLIC_API_URL = "https://api.example.com"; docker compose build frontend
```

The value must be reachable from the **browser**, not from inside the container network, because the frontend calls it client-side.

### Images

- **backend** – multi-stage `node:24-alpine`: installs dependencies, compiles with `nest build`, then ships only the production dependencies and `dist/`.
- **frontend** – multi-stage `node:24-alpine`: runs `npm run build` (which also downloads the face models/runtimes into `public/`) and ships the Next.js `standalone` server plus static assets.
- The frontend build needs network access to fetch the face model files from Hugging Face. They are checksum-verified by `frontend/scripts/sync-face-assets.mjs`.
- Both runtime images run as the unprivileged `node` user.

## Local development (without Docker)

Each app is self-contained with its own dependencies, so install and run them separately.

### Backend (NestJS)

```bash
cd backend
npm install
npm run start:dev
```

Runs on http://localhost:3000

### Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Runs on http://localhost:3001 if the backend is already using port 3000 (Next will ask to use another port).

## Notes

- Both apps use npm and keep their own `package.json` / lockfile.
- Build outputs (`dist/`, `.next/`), `node_modules/` and env files are ignored by the root `.gitignore`.
- Agent-facing docs live in [docs/](docs/README.md).
