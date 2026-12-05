# Roadmap

TinyTots AI Studio is built in phases. Each phase must be tested and approved
before the next begins. **Phases 1–5 are complete. Phase 6 and its stabilization
pass (Phase 6.1) are implemented and awaiting review.**

## Phase 1 — Foundation (shipped)

Goal: a real, secure, zero-budget base that later AI and video work can plug into
without rewrites.

Delivered:

- npm workspaces monorepo: `apps/web` + five shared packages.
- Email/password authentication with hashed, revocable, database-backed sessions.
- Forgot/reset password flow (console mail transport; dev-only link).
- Responsive dashboard with light/dark themes and accessible components.
- Project management: create, list, search, filter, edit, duplicate, soft delete.
- Admin user management: roles, suspension, immediate session revocation,
  self-protection.
- Settings: profile, password change, session revocation, theme, provider matrix,
  system readiness.
- Full Prisma schema and initial migration for the whole pipeline.
- Provider abstraction with four deterministic, clearly labelled mocks.
- FFmpeg/FFprobe readiness probe (no rendering).
- PWA manifest, icons, service worker and offline page.
- Health endpoint and authenticated projects JSON API.
- 43 Vitest tests, 18 Playwright checks, ESLint, strict TypeScript, production
  build, Docker image and documentation.

Explicitly not in Phase 1: script/storyboard editors, real AI calls, image/voice/
video generation, rendering, worker, billing, email delivery.

Exit criteria (met): all tests pass, typecheck/lint/build pass, no fake success
states, docs describe real behaviour, manual smoke test of every shipped flow.

## Phase 2 — Script & storyboard (approved)

Goal: turn a project into an editable script and scene list.

Delivered:

- Script editor with debounced autosave, manual save and word count.
- Script generation through `ScriptProvider`: deterministic mock by default,
  optional Gemini and Ollama connectors behind environment configuration.
- Scene splitting into `Scene` rows with narration, visual prompt, camera and
  animation notes, duration and stable ordering.
- Scene editing, add, reorder (up/down) and delete with automatic renumbering.
- Provider usage logging in `UsageLog` for successful and failed attempts.
- Honest error states: a failed provider call shows the reason and saves nothing.
- Tests for generation, normalisation, ordering, ownership and provider errors.

Out of scope: images, voice, rendering.

Exit criteria (met): 56 Vitest tests, 19 passing E2E checks (1 intentional
desktop skip), typecheck, lint and production build pass; mock output is labelled;
real connectors make no request unless configured.

## Phase 3 — Characters & images (approved)

Goal: give every scene a reusable cast and a selected still image.

Delivered:

- Character library per project: name, description, appearance and up to 24
  characters per project.
- Reference-image uploads (PNG, JPEG, WebP) validated server-side for type and
  size, stored locally and served only to their owner.
- Scene cast assignment so character appearance is added to image prompts.
- Scene image generation and regeneration through `ImageProvider`, with every
  version kept as history and an explicit selected image.
- Deterministic mock image provider that draws labelled `MOCK PREVIEW` SVG
  placeholders and never calls a model.
- Optional local ComfyUI connector selected with `AI_IMAGE_PROVIDER=comfyui`
  plus `COMFYUI_BASE_URL` and `COMFYUI_WORKFLOW_JSON`; real images are decoded,
  written to `STORAGE_DIR` and served through an ownership-checked route.
- Image selection, per-version deletion with automatic replacement, and
  studio-wide Characters and Images pages.
- Per-user image generation rate limit, usage logging and honest provider
  failure states.
- Tests for character CRUD, uploads, limits, ownership, prompt building, image
  history, selection and ComfyUI workflow token replacement.

Out of scope: voice, animation, rendering and video export. The ComfyUI
connector is implemented but has not been verified against a live server on
this machine.

Exit criteria (met): 78 Vitest tests, 22 Playwright checks (1 intentional
desktop skip), typecheck, lint and production build pass; mock output is
labelled; real connectors make no request unless configured.

## Phase 4 — Audio & animation (approved)

Goal: give every scene narration, sound and an animated-motion plan, with an
honest timeline preview.

Delivered:

- Optional local Piper TTS connector (`AI_VOICE_PROVIDER=piper`) with an
  injectable runner, strict configuration, timeouts and per-character voice
  models via `PIPER_VOICE_MODEL` / `PIPER_VOICES`.
- Per-character voice assignment in the character library, passed into scene
  narration generation.
- One narration take per scene through `VoiceProvider`; files are written to
  `STORAGE_DIR/voiceovers` and served only to their owner.
- Labelled mock narration: a real PCM Wave tone that follows the estimated
  reading time and never claims to be speech.
- Original locally synthesised music and SFX library (six tracks), attached per
  project with duplicate and limit enforcement.
- Animation provider interface: mock plans store prompt, duration and provider
  metadata in `GeneratedVideo` with status `SIMULATED`; no video file is
  fabricated.
- Read-only timeline preview with a duration bar, selected stills, narration
  playback and a scene preview dialog.
- Studio-wide Voice and Timeline pages, dashboard stats, setup checklist and
  Phase 4 copy across the landing, settings, roadmap and footer.
- Usage logging for voice and animation attempts, with zero cost for local
  providers and explicit mock metadata.
- Tests for Wave encoding/duration, library synthesis, Piper parsing and injected
  execution, narration storage/replacement/deletion, track limits, motion plans,
  ownership and validation.

Out of scope: real speech verification on this machine (no Piper binary/model
installed), ComfyUI connectivity, audio mixing, subtitle burn-in and MP4 export.
Animation stores plans only.

Exit criteria (met): 91 Vitest tests, 24 Playwright checks (23 pass, 1 intentional
desktop skip), typecheck, lint and production build pass; mock audio and motion
plans are labelled; unconfigured providers fail loudly.

## Phase 5 — Video engine (complete)

Goal: turn the saved storyboard, stills, narration and music into a real MP4
without keeping a browser open.

Delivered:

- Durable queue stored in `RenderingJob`: `PENDING`, `PROCESSING`, `COMPLETED`,
  `FAILED`, `CANCELLED`, with progress, attempts, timestamps and sanitised errors.
- Conditional job claiming (`updateMany` guarded by `status = PENDING`) so two
  workers cannot process the same row; one active job per project.
- Standalone `apps/worker` process (`npm run worker`) that loads the root `.env`
  before Prisma and handles SIGINT/SIGTERM gracefully. Development/E2E can run
  the same loop inline with `WORKER_INLINE=true`; production keeps it separate.
- Heartbeats every 1.5s, cancellation polling, immediate requeue on graceful
  shutdown, and stale-job recovery that requeues a `PROCESSING` row whose
  heartbeat is older than `WORKER_STALE_MS`.
- `packages/video-engine` plan/render pipeline: one FFmpeg clip per scene from
  the selected still (or a solid colour card if no real file exists) plus
  narration or silence, lossless concat, optional first-music-track mix and
  optional subtitle burn-in.
- 720p and 1080p H.264/AAC MP4 export at the project aspect ratio, with
  `+faststart`; progress is parsed from FFmpeg `-progress` output.
- Owner-only download at `/api/media/render/<jobId>`; queued, failed, cancelled
  and foreign jobs return 404. Partial files are removed on failure,
  cancellation, graceful shutdown and before a retried attempt starts; stale
  scratch directories are removed at startup.
- Render service and server actions for queue, cancel, retry (max 3 attempts) and
  delete, with a per-user rate limit and ownership checks.
- Project-page Render & export panel, studio-wide `/dashboard/renders` page,
  nav entry, dashboard statistics and honest engine-readiness states.
- Full Phase 5 verification on this machine with FFmpeg 9.1 (opt-in
  `phase5.real-verify.test.ts`): a three-scene, 24s project produced 720p and
  1080p H.264/AAC MP4s; `ffprobe` confirmed dimensions and duration; a full
  decode pass reported no errors; the 3 kHz music tone measured 46 dB above the
  no-music render; burned-in captions were confirmed on extracted frames; the
  1080p job reported intermediate progress; cancellation left no output file;
  and a failed attempt retried to completion as attempt 2 while removing the
  attempt-1 file.
- The standalone `npm run worker` process rendered a real three-scene, 18s 720p
  job from an isolated database with no browser running (445 KB MP4, music tone
  present, captions visible). A production `next start` smoke test served
  `/api/health` with `phase: 5` and `videoEngine.ready: true`.
- Tests: render plan/SRT/progress/render-command unit tests, service lifecycle
  tests and worker claim/cancel/failure/shutdown/stale-recovery tests.

Out of scope / honest limits:

- Animation remains plans only; there is no image-to-video provider.
- Scenes without a real selected image render as a colour card, not AI art.
- Sound effects are not placed on the timeline; only the first music track is
  mixed.
- Retry restarts the whole render; it does not resume from the last FFmpeg step.
- The worker is single-process and processes one job at a time.
- FFmpeg is not sandboxed; run the worker on a trusted host.

Exit criteria (met): 107 Vitest tests pass, plus one opt-in real-FFmpeg test
when `FFMPEG_PATH`/`FFPROBE_PATH` are set; typecheck, lint and production build
pass; a real MP4 was produced and probed with FFmpeg 9.1; a missing FFmpeg fails
the job explicitly; E2E covers the render flow (or its honest failure path).

## Phase 6 — SaaS preparation

- Usage quotas and enforcement. **Done:** per-plan monthly/lifetime quotas enforced
  server-side (`assertQuota`) for scripts, images, videos, voice, renders and
  projects. Violations surface a specific upgrade message in all six flows
  (script, image, audio, project, render) — not a generic failure.
- Billing-ready subscription model (no paid dependency required to self-host).
  **Done, self-hosted only:** FREE/CREATOR/STUDIO catalogue, one `Subscription`
  row per user, idempotent cancellation, optional-to-absent hosted provider.
  There is **no** Stripe or other payment integration; `BILLING_PROVIDER` accepts
  only `self_hosted`.
- PostgreSQL/Supabase deployment path and Redis-backed rate limiting. **Partly:**
  Redis-backed rate limiting implemented (Upstash REST backend with in-memory
  fallback, exercised with a mocked transport); PostgreSQL/Supabase path
  documented, not executed against a live instance.
- Audit/admin analytics, operational dashboards and backups. **Done:** all eleven
  declared audit actions are emitted (auth, admin, billing, project, render),
  audit writes are best-effort and never break a business action, admin
  analytics cards render on `/dashboard/admin`, `npm run db:backup` writes a
  database copy plus manifest to a gitignored `backups/` folder.
- Email provider for production password reset and notifications. **Done:**
  real Resend provider behind `EMAIL_PROVIDER=resend`, console default. The
  adapter is implemented but has not been exercised against the live API.

### Phase 6.1 — stabilization

Fixes applied after the Phase 6 audit: quota upgrade messages in the script,
image and audio flows; idempotent subscription cancellation; Stripe configuration
removed so the docs match the code; all audit actions wired; narration quota
relabelled to seconds; dead billing code removed; roadmap/billing docs corrected;
`backups/` gitignored.

## Phase 7 — Polish and scale (indicative)

- Multi-language UI and narration QA.
- Accessibility audit with assistive technology.
- Performance budgets and media CDN/object storage.
- Plugin/connector documentation for community providers.

## Standing principles

- Zero-budget path first; paid integrations are optional and opt-in.
- Never claim a feature works before it is implemented and tested.
- Mock output is always labelled; no silent fallbacks.
- Secrets stay server-side; no hardcoded keys.
- AI and rendering run server-side/worker-side, not in the browser.
- Every phase ends with tests, docs and a report before approval.

## Current decision point

Phase 6 and its stabilization pass (Phase 6.1) are complete and awaiting review.
Phase 7 (polish and scale) starts only after this sign-off is accepted.

What is verified: quotas and enforcement with upgrade messages, idempotent
subscription cancellation, the audit trail across all eleven actions, admin
analytics, the backup helper, and the Redis rate limiter's fallback behaviour.

What is not verified here: no hosted deployment (PostgreSQL/Supabase) has been
executed, Resend delivery has not been exercised against the live API, and the
Upstash backend has only been tested with a mocked transport. There is no Stripe
or other payment integration, by design.
