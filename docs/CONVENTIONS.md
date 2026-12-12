# Conventions and commands

## Repository layout

```
cognis/
  backend/    NestJS API, self-contained npm project
  frontend/   Next.js app, self-contained npm project
  docs/       Agent knowledge base (this folder)
  README.md   Human quick start
```

Both apps have their own `package.json` and lockfile. Run npm commands from the app directory. Root `.gitignore` covers `node_modules/`, `dist/`, `.next/`, env files, logs, coverage, `*.tsbuildinfo`.

## Commands

Backend (`backend/`):

```bash
npm install
npm run start:dev     # watch mode, http://localhost:3000
npm run start:debug
npm run build
npm run lint          # oxlint --type-aware src/ test/
npm test              # vitest run
npm test:watch
npm test:cov
npm test:e2e
npm run format        # prettier --write src/**/*.ts test/**/*.ts
```

Frontend (`frontend/`):

```bash
npm install
npm run dev           # Next dev; uses 3001 if 3000 is taken
npm run build
npm start
npm run lint          # eslint
```

No frontend test runner is configured yet.

## Backend conventions

- ESM project (`"type": "module"`): relative imports **must** end in `.js` (`./app.module.js`), even from TypeScript.
- `__dirname` does not exist; use `import.meta.dirname` if needed.
- NodeNext module resolution, target ES2023, strict TypeScript, decorators enabled.
- Tests run on **Vitest**. Use `vi.fn()`, not `jest.fn()`. Specs are `*.spec.ts`; e2e specs use `vitest.config.e2e.ts`.
- Prettier: single quotes, trailing commas.
- Linting is oxlint (with `oxlint-tsgolint`), not ESLint.
- Check NestJS first-party packages before adding a library (see `backend/AGENTS.md`): TypeORM/Drizzle, Config, Swagger, Throttler, Terminus, Schedule, BullMQ, etc. Nest docs: https://docs.nestjs.com/llms.txt
- `StandardSchemaValidationPipe` accepts Zod/Valibot/ArkType without decorator metadata; `class-validator` still works via `ValidationPipe`. Prefer schema validation for request payloads.
- `ConfigModule` is global and validates env with a zod schema in `src/config/env.ts`; a missing `DATABASE_URL`, `JWT_SECRET` (< 32 chars) or `ADMIN_PASSWORD` (< 8 chars) stops the app at boot. Read values with `ConfigService.getOrThrow`.
- Postgres is the primary database (TypeORM, `@nestjs/typeorm`). Entities are auto-loaded; `synchronize` is off and migrations run at startup. New tables/columns ship as a migration in `src/database/migrations/` and must also be registered in `src/database/database.module.ts` and `src/database/data-source.ts`.
- The database image is `pgvector/pgvector:pg18`; `vector(128)` columns work through TypeORM's built-in `vector` type (`@Column({ type: 'vector', length: N })`, `number[]` in code). Mark embedding columns `select: false`, query distance with `<=>` and a `$n::vector` cast, and keep the HNSW operator class (`vector_cosine_ops`) matching the operator.
- Request payloads validate with zod passed to the route decorator: `@Body({ schema })` or `@Param('id', { schema })` uses Nest's built-in `StandardSchemaValidationPipe` (transforms are applied, defaults included).
- Auth lives in `src/authorization` (JWT module, `AccessTokenService`, `JwtAuthGuard`, `RolesGuard`, `@Roles`, `@CurrentUser`). Protected controllers use `@UseGuards(JwtAuthGuard, RolesGuard)` plus `@Roles('admin')` or `@Roles('device')`. There are exactly two roles: `admin` and `device`.
- Never store plaintext device tokens or passwords: device tokens are kept as SHA-256 hashes (plaintext returned once at creation/rotation), passwords use scrypt from `node:crypto`.
- CORS is configured from `CORS_ORIGINS` (comma-separated) in `main.ts`; add every browser origin that calls the API.
- No global prefix, Swagger, or `/health` endpoint yet.

## Frontend conventions

- Next.js 16 App Router under `src/app`. React 19, TypeScript strict.
- Tailwind CSS 4 is wired through Turbopack loaders in `next.config.ts` (`@tailwindcss/turbopack` for `*.css`) — there is no `postcss.config` / `tailwind.config` to edit by default.
- Path alias `@/*` -> `src/*`.
- Typed routes are enabled by Next: route props are generated (`LayoutProps<"/">`), so use those types rather than hand-written params.
- `next.config.ts` enables `cacheComponents` and `partialPrefetching`, so components follow Next 16 caching semantics; keep client-only code (camera, face models) in `"use client"` components and avoid reading browser globals during render.
- Existing global styles live in `src/app/globals.css` and define the Tailwind/theme tokens and fonts (Geist).
- API calls go through `src/lib/api.ts` (`apiRequest`, `ApiError`), which reads `NEXT_PUBLIC_API_URL` (default `http://localhost:3000`). Do not call `fetch` against the backend directly.
- Auth: JWTs are stored in `localStorage` by `src/lib/auth/session.ts` under one key per scope (`admin`, `device`). Client-only pages that need protection wrap their content in `AuthGuard` (`src/components/auth-guard.tsx`); it calls `GET /auth/me` and redirects to `/login` or `/check-in/login`. Tokens never go in cookies or server components.
- Face/ML code lives in `src/lib/face/` and is only imported by client components, via dynamic `import()` inside functions so the runtimes stay out of the initial bundle and out of SSR. `analyzeFace()` in `src/lib/face/enroll.ts` is the single entry point.
- Face model assets (`public/models`, `public/ort`, `public/mediapipe`) are generated by `scripts/sync-face-assets.mjs` on `predev`/`prebuild` and gitignored. Bump the pinned SHA-256 values there when changing models; ESLint ignores `public/` because these are vendored runtimes.
- Keep the embedding model id and dimension in sync across `src/lib/face/config.ts`, `docs/PROJECT.md` and the backend validator. A model change means re-enrollment, not a silent fallback.

## Frontend UI design

The owner's preferred style: dark, minimalistic, black and white. The app is forced dark (no OS light mode) through the theme tokens in `src/app/globals.css`.

- Use the semantic tokens, not raw colors: `bg-background`, `text-foreground`, `bg-surface`, `hover:bg-surface-hover`, `border-line`, `text-muted`, plus `success` / `warning` / `danger` for state. Add or change theme values in `globals.css`, not per component.
- The body paints a CSS dot-grid texture over `--background` (28px fine grid plus an offset 56px accent grid, fading toward the bottom). Keep page-level wrappers transparent (no opaque `bg-background`) so it stays visible; adjust spacing, dot size or opacity in `globals.css` rather than adding another texture.
- Near-black page backgrounds with white/near-white text, grayscale surfaces and thin neutral borders. Build hierarchy from spacing, type scale and borders, not decoration.
- No decorative color, gradients, glows, heavy shadows or illustrations. Keep motion subtle and functional.
- Color is reserved for state that must stand out (success, error, warning, low-confidence match), used sparingly and with accessible contrast.
- Generous whitespace and simple typography (existing Geist fonts). Keep screens calm and sparse; one clear primary action per view.
- Admin tables and forms stay in the same palette: dense but quiet, no colored headers or zebra striping.
- Camera/check-in screens should emphasize the camera feed and the result state, with minimal chrome around them.
- Brand: render the mark with `Logo` / `LogoMark` from `src/components/logo.tsx` (it inherits `currentColor`); never add a colored or bitmap logo. `src/app/icon.svg` is the favicon and repeats the same mark, so change both together.

## Working rules

- Keep types shared across apps in one place if a shared package is added; otherwise duplicate small DTO shapes deliberately and document them.
- Every schema change ships as a migration in the backend, never as ad-hoc SQL in the docs.
- Never log embeddings or raw face images. Never send embeddings back to the client.
- Commit only when asked. Do not add comments unless they explain non-obvious constraints.
- Run the relevant lint + test + build commands after changes. There is no CI, so verification is manual.

## Environment

- Windows, PowerShell 5.1. Use `cmd1; if ($?) { cmd2 }` instead of `&&`.
- Git repo at `D:\Dev\Personal\cognis`. Docker Compose packages both apps plus Postgres 18 (`db` service, `postgres-data` volume); copy `.env.example` to `.env` and set `JWT_SECRET` / `ADMIN_PASSWORD` before `docker compose up`.
