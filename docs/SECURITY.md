# Security

This document describes what the current build (through Phase 6) actually
enforces, and where the limits are. Security claims are scoped to the code in
this repository.

## Authentication

- Email + password only. Passwords are hashed with bcrypt (`AUTH_PASSWORD_ROUNDS`,
  10–14, default 12) and never logged or returned.
- Password policy: 10–200 characters, at least one letter and one number.
- Login failures return the same message for unknown emails and wrong passwords,
  and run a dummy bcrypt comparison to reduce timing differences.
- Registration and login are rate-limited per IP. Password reset requests are
  rate-limited and always return the same confirmation, whether or not the email
  exists.
- `lastLoginAt` is recorded on successful sign-in.

## Sessions

- A random 256-bit token is generated per sign-in and sent in an `httpOnly`,
  `SameSite=Lax`, `Path=/` cookie. `Secure` is set when `NODE_ENV=production`.
- Only the SHA-256 hash of the token is stored (`Session.tokenHash`), so a
  database leak does not expose usable session cookies.
- Sessions have an absolute expiry (`AUTH_SESSION_TTL_DAYS`, 1–90). `lastUsedAt`
  is refreshed at most hourly.
- Sign-out deletes the row and the cookie.
- Changing a password revokes all other sessions; "revoke other sessions" in
  settings does the same on demand.
- Completing a password reset revokes **all** sessions for that user.
- Suspending a user from the admin screen deletes all of their sessions
  immediately. The next request fails the database-backed check.
- Middleware only checks cookie presence; every dashboard layout/page performs
  the real database lookup. A forged cookie value is useless.

## Password reset

- Reset tokens are random, hashed at rest, single-use and time-limited.
- Requesting a new token invalidates the user's earlier unused tokens.
- The token is marked used and the password changed in one transaction, then all
  sessions are revoked.
- There is **no mail provider** yet. The default transport logs to the console. In
  non-production only, and only when `AUTH_DEV_RETURN_RESET_LINK` is not
  `"false"`, the UI may show the reset link. Production never returns it.
- Do not enable the dev reset link on a public server.

## Authorization

- Every project query filters by the signed-in `userId`. Another user's project
  returns 404, not 403, so existence is not leaked.
- Server actions re-check the session and ownership; UI hiding is never the only
  control.
- Admin actions call `requireAdmin()` on the server. The admin page and nav are
  also gated, but that is defence in depth, not the control.
- Admins cannot change their own role or status. There is no automatic
  “last admin” guard yet: avoid demoting the only remaining admin (documented
  limitation).

## CSRF and request integrity

- Session cookies are `SameSite=Lax`.
- JSON mutations (`POST`/`PATCH`/`DELETE`) reject `Sec-Fetch-Site: cross-site`
  and any `Origin` that is neither the request origin nor `APP_URL`.
- Server actions are protected by Next.js's action-origin checks plus the same
  session/ownership checks.
- JSON bodies are parsed defensively; invalid JSON returns 400.
- All input is validated with Zod before it reaches Prisma.

## Injection and output

- Prisma parameterises queries; no raw SQL is used except `SELECT 1` for health.
- React escapes rendered strings by default. No `dangerouslySetInnerHTML` is used
  for user content.
- Mock images are generated as SVG data URIs from escaped text
  (`escapeXml`), not from user HTML.
- External links (if added later) should use `rel="noopener noreferrer"`.

## Rate limiting

Fixed-window, in-memory limits:

| Bucket | Limit | Window |
| --- | --- | --- |
| Login | 8 | 15 minutes |
| Register | 5 | 60 minutes |
| Password reset | 5 | 60 minutes |
| Sensitive account actions | 20 | 15 minutes |
| Image generation | 40 | 60 minutes |
| Render queue actions | 20 | 60 minutes |
| JSON API | 120 | 1 minute |

The client IP is taken from the first `X-Forwarded-For` entry, then
`X-Real-IP`, else `unknown`. **Only trust these headers behind a proxy you
control** that strips client-supplied values. In-memory limits reset on restart
and are per process; move to Redis before scaling out.

## HTTP headers

Applied to every response in `next.config.ts`:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `X-Powered-By` is disabled.

A Content-Security-Policy is **not** configured yet because Next.js's inline
bootstrap scripts require nonces/hashes. Add a tested CSP at the proxy or with a
nonce before handling untrusted content at scale.

## Secrets and configuration

- Server-only `.env` at the repository root; `.env*` is git-ignored (except
  `.env.example`).
- `lib/env.ts` validates configuration at startup and is never imported by
  client components. No `NEXT_PUBLIC_*` values exist.
- Provider API keys are read from the environment and never written to the
  database. `ProviderConfiguration.settingsJson` is for non-secret settings.
- Do not commit `.env`, SQLite files, media, or test artifacts; `.gitignore`
  covers them.

## PWA and caching

- The service worker caches the app shell and the offline page.
- Dashboard HTML and API responses are **not** cached, so private pages are not
  available from the cache after sign-out.
- Cached static assets are public by design (CSS, JS, icons).

## File uploads and media

Character reference uploads, stored generated images, narration, library audio
and rendered MP4 files are implemented through Phase 5:

- Uploads are checked server-side against an allow-list of PNG, JPEG and WebP
  and against `LIMITS.uploadMaxBytes` (25 MiB). Client-side checks are only a
  convenience; the server repeats them.
- Files are written under `STORAGE_DIR` with generated names based on record IDs;
  user-supplied filenames are not used as paths.
- Stored paths are always resolved inside the storage root, so a tampered path
  cannot escape it.
- Media is served by `/api/media/:kind/:id`, which authenticates the session and
  verifies the record belongs to the user before streaming the file.
- Mock images are inline SVG data URIs built from escaped text; user content is
  never injected as raw markup and no uploaded SVG is accepted.
- Narration and library audio are generated server-side, written under
  `STORAGE_DIR/voiceovers` and `STORAGE_DIR/audio`, and served through the same
  owner-checked media route with range support for seeking.
- Rendered MP4 files are written under `STORAGE_DIR/renders/<projectId>/` and
  served only when the job belongs to the signed-in user and has status
  `COMPLETED`. Partial files are deleted on failure, cancellation, graceful
  shutdown and before a retried attempt starts; stale scratch directories are
  removed at startup.
- Deleting a character, asset, narration take, audio track or render job removes
  its file from disk as well as the row.

## Render worker

- The worker is a server-side Node process. It never accepts paths or commands
  from the browser; it builds the FFmpeg plan from database rows owned by the
  job's user.
- FFmpeg and FFprobe are invoked with argument arrays (no shell string
  interpolation), so project titles, narration text and file paths cannot inject
  extra commands. SRT text is written to a scratch file, not passed through a
  shell.
- Job claiming is a conditional database update, so two workers cannot process
  the same row. Heartbeats and stale recovery prevent a crashed render from
  blocking the queue forever.
- Error messages are sanitised to remove the absolute storage path before they
  are stored or shown.
- Only one render per project may be queued or processing at a time, and a job
  can be retried at most three times. These limits are enforced in the service.
- `WORKER_INLINE` is a local convenience. In production, run `npm run worker`
  separately and leave the inline worker off.

Remaining limits:

- Uploaded images are not re-encoded or scanned. Serve this app to trusted users
  or add malware scanning before accepting untrusted media at scale.
- Real image downloads are written as received from the configured provider; only
  configure providers you trust.
- The Piper connector spawns a local binary you configure. Keep the binary and
  voice models on trusted storage; narration text is passed to that process only.
- The ComfyUI connector talks to a server you configure. Keep that server on a
  trusted network and do not expose it publicly without its own authentication.

## Known limitations

- Email is console-only unless `EMAIL_PROVIDER=resend` and `RESEND_API_KEY` are
  set; without that, production password reset links are not delivered.
- No CSP, WAF or bot protection.
- Rate limiting is in-process by default (single instance). Set
  `RATE_LIMIT_REDIS_REST_URL`/`RATE_LIMIT_REDIS_REST_TOKEN` for a shared
  Redis-backed window across instances.
- Audit events are recorded (`AuditLog`) and surfaced read-only on
  `/dashboard/admin`; there is no export or retention policy yet.
- Plan changes with `BILLING_PROVIDER=self_hosted` are administrative actions,
  not payments: no card is collected and no processor is contacted. There is no
  hosted payment integration in this build.
- FFmpeg runs with the worker's OS permissions and is not sandboxed; keep the
  worker on a trusted host and only feed it media you control.
- No automatic last-admin protection.
- SQLite has no encryption at rest; use full-disk/volume encryption.
- The Docker image runs as non-root, but the SQLite volume permissions are your
  responsibility on bind mounts.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Contact the repository
owner privately with steps to reproduce, affected version and impact. Avoid
accessing other users' data while investigating.
