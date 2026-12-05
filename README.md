# TinyTots AI Studio

Turn your ideas into animated stories. TinyTots AI Studio is a local-first,
provider-agnostic studio for producing kids' animated videos: scripts,
storyboards, characters, images, voice and FFmpeg rendering.

**Current status: Phase 5 — Render & export, implemented and awaiting
review.** Phases 1–4 (foundation, script & storyboard, characters & images,
audio & animation) are complete. Phase 5 adds a durable Node render worker, a
real FFmpeg pipeline, MP4 download, progress, cancel, retry and storage cleanup.

- AI script generation: mock by default; Gemini or Ollama only when configured
- Image generation: labelled mock placeholders by default; optional local
  ComfyUI connector when configured
- Narration: labelled mock tones by default; optional local Piper TTS when
  configured (implemented, not connectivity-verified here)
- Music & SFX: original locally synthesised demo Wave tracks, not AI music
- Animation: provider interface with labelled mock plans only — no video file
- Video export: **implemented** with FFmpeg; 720p/1080p MP4, subtitles, music mix
- Email delivery: console transport only (no provider configured)
- Billing: **not implemented** (Phase 6)

Mock output is always labelled `MOCK` / “simulated”. Nothing in the UI claims
that a mock was a real generation, and a render never completes without a real
MP4 file.

## Quick start

Requirements: Node.js **20.9+** (developed on 24), npm 10+, and FFmpeg/FFprobe
on `PATH` (or `FFMPEG_PATH`/`FFPROBE_PATH`) to render video.

```bash
# 1. Install workspace dependencies
npm install

# 2. Create the local environment file
cp .env.example .env       # Windows PowerShell: Copy-Item .env.example .env
#    Then set SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (bcrypt cost 12).

# 3. Create the SQLite database, apply migrations and seed accounts
npm run db:deploy
npm run db:seed

# 4. Start the development server
npm run dev
```

Open <http://localhost:3000>. The seeded admin can reach `/dashboard/admin`.
API health: <http://localhost:3000/api/health>.

Outside production, `WORKER_INLINE` defaults to true, so `npm run dev` also
starts the render worker inside the Next.js process. For a standalone worker
(including production), run `npm run worker` in a second terminal and set
`WORKER_INLINE=false`.

> The seed script refuses to run without `SEED_ADMIN_EMAIL` and
> `SEED_ADMIN_PASSWORD`; it prints instructions instead of inventing a
> password. Passwords are hashed, never logged.

### Verifying the installation

```bash
npm run typecheck     # strict TypeScript, no emit
npm run lint          # ESLint 9 + Next.js rules
npm test              # 121 Vitest unit/integration tests, disposable SQLite DB
                      # (1 opt-in real-FFmpeg test runs when FFMPEG_PATH/FFPROBE_PATH are set)
npx playwright install chromium   # once
npm run test:e2e      # 30 Playwright checks on desktop + mobile viewports
                      # (1 intentional mobile-navigation skip; 1 real render with FFmpeg)
npm run build         # production build
```

The E2E suite includes a real render check when FFmpeg is available and an
honest failure-path check when it is not; it never fakes a completed MP4.

Phase 6 added SaaS preparation: per-plan usage quotas with server-side
enforcement, a self-hosted billing/subscription layer, audit logging, admin
analytics, a backup helper and a real email provider adapter. See
`docs/BILLING.md`.

```bash
npm run db:backup    # copy SQLite + media into backups/<timestamp>/
```

## What is implemented

| Area | Delivered |
| --- | --- |
| Authentication | Register, sign in/out, forgot/reset password, hashed DB sessions, rate limits |
| Projects | Create, list, search, filter, edit, duplicate, soft delete |
| Script | Autosaving editor with word count, manual editing and AI generation |
| Storyboard | Scenes with narration, visual prompt, camera and animation notes, duration |
| Scenes | Add, edit, reorder and delete with stable numbering |
| Characters | Library with descriptions, appearance, reference uploads and scene cast |
| Images | Per-scene generation/regeneration, version history and selected still |
| Voice | Per-character voice assignment, narration takes per scene and playback |
| Sound | Original locally synthesised music and SFX library attached per project |
| Animation | Provider interface recording labelled mock motion plans (no video file) |
| Timeline | Read-only assembly preview with scene previews and narration playback |
| Render | Durable worker, per-scene FFmpeg clips, concat, subtitle burn-in, music mix, 720p/1080p MP4 |
| Render controls | Progress polling, cancel, retry, delete, stale-job recovery and owner-only download |
| Providers | Labelled mock script/image/voice/video providers; optional Gemini, Ollama, ComfyUI and Piper connectors |
| Usage | Every script, image, voice and animation attempt recorded in `UsageLog`; per-plan quotas enforced since Phase 6 |
| Dashboard | Real database statistics, recent projects, setup checklist, provider/FFmpeg readiness, plan & usage page |
| Settings | Profile, password change, revoke other sessions, theme, provider matrix, system facts |
| Admin | User list/search, role and status changes, plan changes, immediate session revocation, self-protection, audit trail and analytics |
| Design | Responsive shell, light/dark themes, accessible dialogs/menus/alerts, original SVG art |
| PWA | Manifest, installable icons, service worker with no caching of private HTML |
| Platform | Health endpoint, JSON projects API, security headers, Prisma schema for the whole pipeline |
| Quality | Vitest (unit + DB integration), Playwright (desktop + mobile), ESLint, strict TS, docs, Docker |

## What is deliberately **not** implemented

- Real image-to-video output (animation stores plans only)
- AI-composed music (the library is original local synthesis)
- Sound-effect placement on the render timeline; only the first music track is mixed
- Resuming a retry from the last completed FFmpeg step (retries restart the render)
- Transactional email, password-reset emails in production (later phase)
- Billing, quotas and multi-instance rate limiting (Phase 6)

The default providers are `mock` and make no network request. Selecting Gemini,
Ollama or ComfyUI requires explicit configuration and sends the prompt to that
provider. An unconfigured or unknown selection fails loudly; it never silently
falls back to mock data.

The ComfyUI image connector is implemented and unit-tested, but it has not been
connected to a live ComfyUI server on this machine. Treat it as “configured, not
connectivity-verified” until you run it yourself. The same applies to the Piper
voice connector: it needs a local binary and voice model, and has not been run
against a real Piper install here.

## Repository layout

```
apps/
  web/            Next.js 15 App Router application
  worker/         Standalone render worker (`npm run worker`)
packages/
  shared/         Constants, domain types, formatting helpers
  validation/     Zod schemas shared by server actions and APIs
  database/       Prisma client singleton + generated model types
  ai-core/        Provider interfaces, registry, mocks, Gemini/Ollama/ComfyUI connectors
  video-engine/   Render plans, FFmpeg pipeline, progress parsing and worker loop
prisma/
  schema.prisma   Full data model (SQLite now, PostgreSQL-ready)
  migrations/     Base, Phase 3, Phase 4 and Phase 5 migrations
  seed.ts         Env-driven admin/demo seeding
scripts/          Icon generator, maintenance scripts
docs/             Architecture, database, API, AI, deployment, security, roadmap
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js on port 3000 |
| `npm run build` / `npm start` | Production build / serve |
| `npm run worker` | Start the durable render worker as a separate process |
| `npm run typecheck` | `tsc --noEmit` over the whole workspace |
| `npm run lint` | ESLint flat config |
| `npm test` | Vitest (unit + SQLite integration) |
| `npm run test:e2e` | Playwright, isolated `prisma/e2e.db`, port 3100 |
| `npm run db:generate` | Regenerate the Prisma client |
| `npm run db:migrate` | Create/apply a development migration |
| `npm run db:deploy` | Apply committed migrations (non-interactive) |
| `npm run db:seed` | Seed admin/demo accounts from `.env` |
| `npm run db:studio` | Prisma Studio |
| `npm run icons` | Regenerate PWA PNG icons (pure Node, no dependency) |
| `npm run check` | Typecheck + lint + tests |

`npm run db:reset` is destructive. It drops the configured database; only run it
intentionally, and make a backup first.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [HTTP API](docs/API.md)
- [AI providers](docs/AI-PROVIDERS.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Security](docs/SECURITY.md)
- [Roadmap](docs/ROADMAP.md)

## License

UNLICENSED / private. Original code and artwork created for this project.
