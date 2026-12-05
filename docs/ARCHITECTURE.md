# Architecture

TinyTots AI Studio is an npm-workspaces monorepo with a Next.js application, a
standalone render worker, and a set of framework-free TypeScript packages. The
browser only talks to the Next.js server; all database, provider and FFmpeg
access happens server-side.

```
┌──────────────────────────── Browser ────────────────────────────┐
│  React 19 client components (forms, dialogs, menus, theme)      │
│  PWA: manifest, service worker, /offline fallback               │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTP (cookies, JSON, server actions)
┌───────────────────────────────▼─────────────────────────────────┐
│ apps/web — Next.js 15 App Router (Node runtime)                  │
│  app/            routes, layouts, route handlers, manifest       │
│  features/       auth, projects, script, characters, images,     │
│                  audio, render, dashboard, settings, admin       │
│  components/     design system + product components              │
│  lib/            env, db, auth, mail, rate limit, api helpers    │
└───────┬───────────────────┬─────────────────────┬───────────────┘
        │                   │                     │
┌───────▼────────┐ ┌────────▼────────┐ ┌──────────▼─────────────┐
│ packages/      │ │ packages/       │ │ packages/              │
│ database       │ │ ai-core         │ │ video-engine           │
│ Prisma client  │ │ provider API +  │ │ render plans, FFmpeg   │
│ singleton      │ │ mock providers  │ │ commands, worker loop  │
└───────┬────────┘ └─────────────────┘ └──────────┬─────────────┘
        │                                          │
        │                             ┌────────────▼─────────────┐
        │                             │ apps/worker              │
        │                             │ durable polling process  │
        │                             └──────────────────────────┘
┌───────▼─────────────────────────────────────────────────────────┐
│ SQLite via Prisma (PostgreSQL-ready schema)                     │
└─────────────────────────────────────────────────────────────────┘
```

`packages/shared` and `packages/validation` are imported by both server and
client code and contain no secrets or Node-only APIs.

## Runtime boundaries

| Layer | Runs on | May import |
| --- | --- | --- |
| Client components (`"use client"`) | Browser | `shared`, `validation`, UI components |
| Server components / actions / route handlers | Node | everything, including `database`, `ai-core`, `video-engine` |
| Render worker (`apps/worker`) | Node process | `database`, `video-engine`, `shared`; never `next/*` |
| `middleware.ts` | Edge | `shared` only (cookie name) — it cannot use Prisma |
| Packages | wherever imported | must stay free of `next/*` imports |

`lib/env.ts` is server-only. `NEXT_PUBLIC_*` variables are not used: there are no
browser-visible secrets or configuration values today.

## Request flow

1. **Middleware** (`src/middleware.ts`) matches `/dashboard/:path*`. It performs
   an optimistic cookie-presence check and redirects anonymous visitors to
   `/login?next=…&reason=auth`.
2. **Dashboard layout** (`app/dashboard/layout.tsx`) performs the real
   database-backed session lookup. Invalid/expired/suspended sessions are
   rejected and redirected. Admin pages additionally require `role === "ADMIN"`.
3. **Server components** read data through feature services
   (`features/projects/service.ts`) rather than calling Prisma directly, so
   ownership filters and soft-delete rules are applied consistently.
4. **Mutations** use React server actions or the JSON API. Both validate with
   the same Zod schemas from `packages/validation`, enforce rate limits and
   re-check authorisation server-side.
5. **Route handlers** return the `{ data }` / `{ error }` envelope documented in
   [API.md](API.md).

Server actions are the default for form flows because they keep validation and
redirects on the server. The JSON API exists for programmatic clients and
health checks.

## Authentication model

- Email + password, bcrypt hashing (`AUTH_PASSWORD_ROUNDS`, 10–14, default 12).
- Sessions are rows in `Session`. The browser holds a random 256-bit token in an
  `httpOnly`, `SameSite=Lax` cookie (`tinytots_session`), `Secure` in production.
  Only the SHA-256 hash of the token is stored.
- Session expiry is absolute (`AUTH_SESSION_TTL_DAYS`). `lastUsedAt` is refreshed
  at most hourly.
- Password reset tokens are single-use, hashed, expiring, and invalidate other
  unused tokens for the same user. Completing a reset revokes every session.
- Role (`USER` / `ADMIN`) and status (`ACTIVE` / `SUSPENDED`) are checked on
  every request that reads the session. Suspending a user revokes their
  sessions immediately from the admin screen.

## Projects domain

`features/projects/service.ts` owns all project access:

- Every query filters by `userId`, so one user cannot read or mutate another
  user's project.
- Deletes are soft (`deletedAt`); all list/detail queries exclude deleted rows.
- Duplicate copies descriptive fields only and starts as a new `DRAFT` with no
  scenes, characters or media.
- The dashboard and API share these functions; there is no duplicated SQL.

## Script and storyboard domain

`features/script/service.ts` owns script and scene access:

- Every query joins the owning project and filters by `userId`, so scene IDs
  cannot be used to reach another user's data.
- Manual edits upsert `Script.content` and a word count. Saving blank content
  removes the script row so the pipeline honestly reports “empty”.
- Generation calls the configured `ScriptProvider`, then replaces the script and
  scenes inside one transaction. The UI warns before a destructive regeneration.
- Scene add, update, reorder and delete keep `orderIndex` contiguous. Reordering
  uses a temporary index to satisfy the unique `(projectId, orderIndex)` rule.
- Success and failure both write `UsageLog`; a provider error saves no scenes.

Server actions in `features/script/actions.ts` validate with Zod, enforce an
AI-generation rate limit, re-check authorisation and revalidate only the affected
project.

## Characters and images domain

`features/characters/service.ts` and `features/images/service.ts` own all cast
and still-image access:

- Character queries join the owning project and filter by `userId`; a character
  ID from another user or project cannot be read, edited or assigned.
- The per-project cast limit (24) is enforced inside a transaction so concurrent
  requests cannot exceed it.
- Reference uploads are re-validated server-side for MIME type and size, written
  under `STORAGE_DIR/characters/<characterId>/`, and the row is only created
  after the file is written. Deleting an asset or character removes its files.
- `setSceneCharacters` verifies every character belongs to the same project
  before writing the join rows.
- Image generation builds a deterministic prompt from the scene visual prompt,
  description, project style and assigned character appearance, then calls the
  configured `ImageProvider`. Regeneration appends new rows; it never overwrites
  history.
- The first image for a scene is selected automatically when nothing is selected.
  Deleting the selected version promotes the newest remaining version.
- Mock providers store an inline `previewDataUri` stamped `MOCK PREVIEW`; real
  providers decode their downloads, write them to `STORAGE_DIR/images/` and
  store a relative path served by the owner-checked media route.
- A per-user image-generation rate limit (40/hour) and `UsageLog` rows apply to
  every attempt, including failures.

## AI provider abstraction

`packages/ai-core` defines `ScriptProvider`, `ImageProvider`, `VideoProvider`
and `VoiceProvider` interfaces plus a registry. Script can use the mock provider,
Gemini or Ollama; images can use the mock provider or a local ComfyUI workflow;
voice can use the mock provider or local Piper, depending on configuration. Video
remains mock-only: it returns a plan and never fabricates a file. Requesting an
unconfigured provider throws `ProviderUnavailableError` with an explanation, and
there is no silent fallback.

Mock providers are deterministic for a given request and mark every result with
`isMock`/`simulated` metadata and, for images, an on-image `MOCK PREVIEW` label.
Mock narration is a labelled Wave tone, not speech. See
[AI-PROVIDERS.md](AI-PROVIDERS.md).

## Audio and timeline (Phase 4)

- `packages/ai-core/src/audio/wav.ts` encodes 16-bit PCM Wave files and
  synthesises the original library tracks. No external audio tool is required.
- Narration is generated per scene through `VoiceProvider`. Mock takes are stored
  as real Wave files with `isMock` metadata; Piper takes are read from the
  connector's temporary output.
- `Voiceover` stores one current take per scene (`sceneId` unique) with provider,
  voice, MIME type, duration and safe metadata. A new take replaces the old file.
- `AudioAsset` stores project-level music/SFX tracks with their source id and
  license note. Limits are six music tracks and twelve effects per project.
- `GeneratedVideo` stores animation plans with status `SIMULATED` when no file
  exists. The UI never presents a plan as a finished clip.
- The timeline is a read-only client view: it computes total duration from scene
  durations (falling back to narration length), shows selected stills and plays
  narration. Mixing and rendering are handled by the render worker.

## Render pipeline (Phase 5)

`packages/video-engine` owns the deterministic render pipeline:

- `plan.ts` converts a project's scenes into a `RenderPlan`: resolution and
  aspect-ratio dimensions, clamped scene durations (1–30s, 4s fallback), subtitle
  wrapping and SRT cues, and the FFmpeg concat list.
- `render.ts` renders one MP4 clip per scene from its selected still (or a solid
  colour card when no real file exists) plus narration (or silence), concatenates
  the clips, optionally mixes the first music track at low volume, and optionally
  burns subtitles. Every command runs through an injectable `CommandRunner`.
- `ffmpeg.ts` spawns FFmpeg/FFprobe, parses `-progress` output and maps failures
  to explicit errors. There is no fake output: a missing binary, unreadable input
  or non-zero exit rejects the job.
- `worker.ts` implements the durable queue. `claimNextRenderJob` uses a
  conditional `updateMany` so two workers cannot claim the same row. The worker
  heartbeats every 1.5s, polls the row for cancellation, updates progress, and
  writes `COMPLETED`, `FAILED` or `CANCELLED` with a sanitised error message.
  `recoverStaleRenderJobs` requeues `PROCESSING` rows whose heartbeat is older
  than `WORKER_STALE_MS`.
- Scratch files live under `STORAGE_DIR/.render-work/<jobId>` and are removed in
  a `finally` block. Finished files live at
  `STORAGE_DIR/renders/<projectId>/<jobId>.mp4` and are served only to their owner
  by `/api/media/render/<id>`.

`apps/worker` is the standalone process (`npm run worker`). It loads the root
`.env` before importing Prisma. In development and E2E, `WORKER_INLINE=true`
starts the same loop inside Next.js via `instrumentation.ts`; production defaults
to off so the web and worker processes can be scaled and restarted independently.

## PWA and offline behaviour

- `app/manifest.ts` produces the web app manifest; PNG icons are generated by
  `scripts/generate-icons.mjs`.
- `public/sw.js` caches the app shell and the offline page. It deliberately does
  **not** cache dashboard HTML or API responses, so private data cannot be
  served from the cache after sign-out.
- AI work and rendering run on the server/worker, not in the browser, so closing
  the tab does not interrupt a queued or in-flight render.

## Design system

Tailwind CSS 4 with CSS custom properties in `app/globals.css`. Components live
in `src/components/ui` and are composed rather than copied. Radix primitives are
used only for dialog and dropdown-menu behaviour (focus management, portals);
all styling is original. Light/dark themes are class-based with a no-flash
inline script and a persisted user preference.

## Scaling notes

The current architecture is intentionally single-process:

- Rate limiting is in memory (replace with Redis before multi-instance).
- Sessions and data are in SQLite (move to PostgreSQL).
- The render queue is durable in the database, but the worker is single-process
  and one job is processed at a time. Add a dedicated queue (e.g. BullMQ/Redis)
  or run one worker per host before scaling out.
- File storage is local (`STORAGE_DIR`): uploads live under
  `characters/<characterId>/`, generated images under `images/`, narration under
  `voiceovers/`, library audio under `audio/` and renders under `renders/`. Later
  phases can move to S3-compatible storage behind the same media route.

None of these are hidden: `/dashboard/settings` and `/dashboard/roadmap` state
what is active today.
