# Deployment

The current build deploys as a Next.js web process plus a Node render worker,
both using a shared SQLite file and media directory. That is the honest
zero-budget target: one small server, one volume, no paid services. The same
image can later point at PostgreSQL and run multiple instances after the
limitations below are addressed.

## Requirements

- Node.js 20.9+ (Docker image uses Node 20)
- npm 10+
- FFmpeg and FFprobe on `PATH` to render video. Without them the health check
  reports the engine as unavailable and render jobs fail with an explicit error.
- A writable directory for SQLite and local media (`DATABASE_URL`,
  `STORAGE_DIR`). Character references, generated images, narration, audio and
  rendered MP4 files are written there.

## Local production run

```bash
npm install
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
# set DATABASE_URL, APP_URL, AUTH_PASSWORD_ROUNDS and seed credentials
npm run db:deploy
npm run db:seed
npm run build

npm start                     # web: http://localhost:3000
npm run worker                # second terminal: durable render worker
```

Run the web process and the worker process separately in production. The worker
polls the database, so renders continue while no browser is open and resume
queued work after a restart. `WORKER_INLINE=true` embeds the worker in the web
process for local development/E2E only; leave it `false`/unset in production so
the two can restart independently.

Set `NODE_ENV=production` and a real `APP_URL`. In production
`AUTH_DEV_RETURN_RESET_LINK` is ignored unless explicitly `"true"`, and the code
only honours it outside production. Leave it `"false"`.

## Docker

```bash
docker compose up -d --build
docker compose exec web npm run db:seed   # requires SEED_ADMIN_* in the environment
docker compose logs -f web
docker compose logs -f worker
```

The image:

- installs dependencies with `npm ci`,
- generates the Prisma client and builds Next.js,
- runs `prisma migrate deploy` at every start (never `migrate reset`),
- runs as the unprivileged `node` user,
- stores SQLite plus media in the `tinytots-data` volume mounted at `/data`,
- exposes a health check against `/api/health`.

The compose file declares two services on the same image and volume: `web`
(Next.js) and `worker` (`npm run worker`). They share the SQLite file and media
directory, so the worker sees the same jobs and writes the same MP4 files.

Set secrets for compose via a local `.env` file (Compose reads it
automatically) or your platform's secret manager:

```dotenv
APP_URL=https://studio.example.com
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=<long unique password>
```

`docker compose down` keeps the volume. `docker compose down -v` **deletes the
database and media** — do not run it casually.

### FFmpeg in Docker

The runtime image installs `ffmpeg`/`ffprobe` from Debian so the worker can
render. If you prefer to keep the image small, remove that install and mount
binaries instead, then set `FFMPEG_PATH`/`FFPROBE_PATH`. Without either, the
health probe reports the engine as unavailable and every render fails loudly.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | — | Required. `file:./dev.db` locally, `file:/data/tinytots.db` in Docker |
| `APP_URL` | `http://localhost:3000` | Public origin, no trailing slash; used for CSRF and links |
| `AUTH_SESSION_TTL_DAYS` | `7` | 1–90 |
| `AUTH_PASSWORD_ROUNDS` | `12` | 10–14; higher is slower but stronger |
| `AUTH_DEV_RETURN_RESET_LINK` | unset | Dev-only reset links; must be false in production |
| `AI_*_PROVIDER` | `mock` | Script accepts `mock`, `gemini`, `ollama`; image accepts `mock`, `comfyui`; voice accepts `mock`, `piper`; video accepts `mock` only |
| `AI_PROVIDER_TIMEOUT_MS` | `60000` | Per-request provider timeout (Ollama defaults to 120s internally) |
| `GEMINI_API_KEY` | empty | Enables Gemini script generation when selected |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Gemini model id |
| `OLLAMA_BASE_URL` | empty | Enables local Ollama script generation when selected |
| `OLLAMA_MODEL` | `llama3.1` | Model that must already be pulled locally |
| `COMFYUI_BASE_URL` | empty | URL of a running ComfyUI server; enables image generation when selected |
| `COMFYUI_WORKFLOW_JSON` | empty | API-format workflow JSON with `{{PROMPT}}`-style tokens |
| `PIPER_BINARY_PATH` | empty | Path to the local Piper executable; required when `AI_VOICE_PROVIDER=piper` |
| `PIPER_VOICE_MODEL` | empty | One `.onnx` voice model path (creates `piper-default`) |
| `PIPER_VOICES` | empty | JSON map of voice id → `.onnx` path, e.g. `{"piper-amy":"/models/amy.onnx"}` |
| `FFMPEG_PATH`, `FFPROBE_PATH` | `ffmpeg`/`ffprobe` | Used by the readiness probe and the render worker |
| `WORKER_INLINE` | `true` outside production | Run the worker inside Next.js (dev/E2E convenience). Set `false` in production. |
| `WORKER_POLL_MS` | `2000` | Queue polling interval for the standalone worker |
| `WORKER_STALE_MS` | `300000` | Requeue a `PROCESSING` job with no heartbeat for this long |
| `STORAGE_DIR` | `./storage` | Writable directory for uploads, generated images, narration, library audio and rendered MP4 files |
| `SUPABASE_*` | empty | Unused currently |
| `BILLING_PROVIDER` | `self_hosted` | Only `self_hosted` is accepted. Plans are assigned by an operator; no payment processor is contacted. |
| `EMAIL_PROVIDER` | `console` | `console` or `resend` (requires `RESEND_API_KEY`) |
| `EMAIL_FROM` | empty | From address for real email sends |
| `RESEND_API_KEY` | empty | Resend API key; enables real transactional email |
| `RATE_LIMIT_REDIS_REST_URL` | empty | Upstash REST base URL; enables Redis-backed rate limiting |
| `RATE_LIMIT_REDIS_REST_TOKEN` | empty | Upstash REST token |

There are no `NEXT_PUBLIC_*` variables. Any secret would be server-side.

## Reverse proxy and HTTPS

Run behind nginx, Caddy or your platform's load balancer:

- Terminate TLS and forward to port 3000.
- Preserve `Host` and set `X-Forwarded-For` / `X-Forwarded-Proto`.
- Strip client-supplied `X-Forwarded-*` headers at the edge; the app trusts the
  first forwarded IP for rate limiting.
- Set a request body limit (current JSON bodies are tiny).
- Point health checks at `/api/health` (HEAD is cheap) and require 200.

Cookies are `Secure` when `NODE_ENV=production`, so HTTPS is required for a
smooth login experience.

## Database operations

```bash
npm run db:deploy   # apply committed migrations (also run by Docker)
npm run db:seed     # create admin/demo accounts from env
npm run db:studio   # inspect data (local only)
npm run db:backup  # copy SQLite + media into backups/<timestamp>/
```

- Back up by copying the SQLite file **while the app is stopped**, or use
  `sqlite3 tinytots.db ".backup backup.db"`.
- Test restores before relying on them.
- `npm run db:reset` and `docker compose down -v` are destructive.

When moving to PostgreSQL, see `docs/DATABASE.md`. Change the datasource
provider, create a new migration, update `DATABASE_URL`, and re-seed. Do not
reuse the SQLite migration.

## Platform notes

- **Single instance only.** Rate limiting is in-memory, and SQLite does not suit
  multiple writers. Use one replica or move to Postgres + Redis first. Run one
  worker process per database; it claims jobs conditionally, but the queue is
  designed for a single worker at this scale.
- **Serverless hosts** with read-only filesystems will not work without external
  storage and a Postgres database. Use a container host or VM.
- **Background work:** `npm run worker` is a long-running process. It polls the
  database and does not depend on an open browser. A graceful stop (`SIGINT` /
  `SIGTERM`) requeues the active job immediately; after a crash, the next worker
  requeues jobs whose heartbeat is stale (`WORKER_STALE_MS`).
- **Email:** the current build uses a console transport. Password reset emails are
  not delivered. Do not promise self-service reset until a mail provider is added.

## Verification after deploy

```bash
curl -fsS https://your-host/api/health
# expect status "ok", phase 5, and videoEngine.ready true when FFmpeg is installed
```

Then in a browser:

1. Register or sign in with the seeded admin.
2. Create, edit, duplicate and delete a project.
3. Check `/dashboard/settings` shows real configuration and `/dashboard/admin`
   is restricted to admins.
4. Open a project, generate a mock script and edit a scene. Confirm the result
   is labelled MOCK unless you configured a real provider.
5. Add a character with a reference image, assign it to a scene, then generate an
   image. Confirm the placeholder is labelled MOCK, reload to confirm the image
   version persisted, and check `/dashboard/images` lists it.
6. If you configured ComfyUI, repeat with `AI_IMAGE_PROVIDER=comfyui` and confirm
   the generated file is served from `/api/media/image/<id>`. This path is
   implemented but was not connectivity-verified on the development machine.
7. Queue a render from the project page, confirm progress reaches 100%, then
   download the MP4 from the job or `/dashboard/renders`. `ffprobe` the file to
   confirm an H.264 video stream and AAC audio at the chosen resolution.
8. Cancel a running render and confirm no MP4 is left behind; retry a failed job
   and confirm it is requeued.

## Rollback

- Keep the previous image tag and the database backup from before the deploy.
- Stop the new container, restore the previous image and database file/volume.
- Migrations are additive; still, restore the backup rather than editing
  migration history.
