# HTTP API

The app exposes a small, authenticated JSON API for projects plus a public
health endpoint. Script, storyboard and account mutations are delivered through
server-rendered pages and server actions.

## Conventions

- All responses are JSON. Success: `{ "data": … }`. Failure:
  `{ "error": { "code": "…", "message": "…", "fieldErrors": { … } } }`.
- Authentication uses the `tinytots_session` cookie. There are no bearer tokens.
- Mutating endpoints (`POST`, `PATCH`, `DELETE`) require a same-origin `Origin`
  (or at least not `Sec-Fetch-Site: cross-site`). Mismatches return 403
  `INVALID_ORIGIN`.
- Rate limits are per user for API endpoints; exceeding them returns 429 with
  `Retry-After`-style guidance in the message.
- All timestamps are ISO-8601 strings.
- Requests and responses are dynamic (`force-dynamic`); nothing is cached.

## `GET /api/health`

Public liveness/readiness probe. Returns 200 when the database is reachable, 503
otherwise. `HEAD` always returns 200 for basic uptime checks.

```json
{
  "data": {
    "status": "ok",
    "version": "1.0.0",
    "phase": 5,
    "timestamp": "2026-12-01T12:00:00.000Z",
    "checks": {
      "database": { "ok": true, "provider": "sqlite" },
      "videoEngine": {
        "ready": false,
        "tools": [
          { "name": "ffmpeg", "available": false, "version": null },
          { "name": "ffprobe", "available": false, "version": null }
        ]
      },
      "providers": { "mocksAvailable": 4, "realActive": 0 }
    }
  }
}
```

No secrets, absolute paths or environment values are exposed. `realActive` counts
real providers whose configuration is present (Gemini, Ollama, ComfyUI or
Piper); it reports configuration, not a live connectivity check.

## `GET /api/media/:kind/:id`

Serves an uploaded character reference, a stored generated image, a narration
take, a library audio track or a completed render to its owner. `kind` is
`character` (`CharacterAsset`), `image` (`GeneratedImage`), `voiceover`
(`Voiceover`), `audio` (`AudioAsset`) or `render` (`RenderingJob`). The handler
authenticates the session, verifies that the record belongs to the requested
user, then streams the file with its stored or declared MIME type.

- Missing, deleted or foreign records return **404** (no existence leak).
- `render` only serves `COMPLETED` jobs with an `outputPath` and uses
  `video/mp4`; a queued, failed or cancelled job returns 404.
- Mock images have no file and are rendered inline from their SVG data URI, so
  this route is only used for real files.
- Audio and video responses support `Range` requests (`206`/`416`) so the browser
  can seek.
- Responses are marked private and are not cached by shared proxies.

## `GET /api/projects`

Returns projects owned by the current user, excluding soft-deleted ones.

| Query | Type | Notes |
| --- | --- | --- |
| `q` | string ≤120 | Case-insensitive title search |
| `status` | enum | `DRAFT`, `IN_PROGRESS`, `COMPLETED`, `ARCHIVED` |
| `limit` | int 1–100 | Default 50 |

```json
{
  "data": {
    "items": [
      {
        "id": "clx…",
        "title": "The Little Cloud",
        "description": "A gentle story",
        "status": "DRAFT",
        "language": "en",
        "targetAge": "5-7",
        "aspectRatio": "16:9",
        "resolution": "1080p",
        "createdAt": "2026-12-01T12:00:00.000Z",
        "updatedAt": "2026-12-01T12:00:00.000Z",
        "counts": { "scenes": 0, "characters": 0 }
      }
    ],
    "total": 1
  }
}
```

Errors: `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`.

## `POST /api/projects`

Creates a draft. Body is validated with `createProjectSchema`.

```json
{
  "title": "The Little Cloud",
  "description": "A gentle story",
  "language": "en",
  "targetAge": "5-7",
  "aspectRatio": "16:9",
  "resolution": "1080p"
}
```

`language` accepts `en`, `hi`, `es`, `fr`, `de`, `pt`, `ar`, `id`. `aspectRatio`
accepts `16:9`, `9:16`, `1:1`; `resolution` accepts `720p`, `1080p`;
`targetAge` accepts `2-4`, `5-7`, `8-10`, `11-13`. Defaults: `en`, `16:9`,
`1080p`. Title is required (max 120 characters).

Success: `201 { "data": { "id": "clx…" } }`.

Errors: `400 INVALID_BODY`, `403 INVALID_ORIGIN`, `401 UNAUTHORIZED`,
`422 VALIDATION_ERROR` (with `fieldErrors`), `429 RATE_LIMITED`,
`400 PROJECT_CREATE_FAILED`.

The per-user limit is 100 active projects (shared with the UI).

## `GET /api/projects/:id`

Returns one project plus script metadata and counts. Returns 404 for missing,
deleted or other users' projects (no existence leak).

```json
{
  "data": {
    "id": "clx…",
    "title": "The Little Cloud",
    "status": "DRAFT",
    "language": "en",
    "createdAt": "…",
    "updatedAt": "…",
    "script": null,
    "counts": { "scenes": 0, "characters": 0 }
  }
}
```

## `PATCH /api/projects/:id`

Partial update using `updateProjectSchema`; only supplied fields are changed.
Supplying `status: "DELETED"` or an unsupported language/resolution is rejected
with 422. `targetAge: null` clears the field.

Success: `{ "data": { "ok": true } }`.

Errors: `400 INVALID_BODY`, `403 INVALID_ORIGIN`, `401 UNAUTHORIZED`,
`422 VALIDATION_ERROR`, `404 NOT_FOUND`, `429 RATE_LIMITED`,
`400 PROJECT_UPDATE_FAILED`.

## `DELETE /api/projects/:id`

Soft-deletes the project (`deletedAt` is set). It disappears from all lists and
detail views immediately; child rows are retained and can be restored in a later
phase or removed by a maintenance job.

Success: `{ "data": { "ok": true } }`.

Errors: `403 INVALID_ORIGIN`, `401 UNAUTHORIZED`, `404 NOT_FOUND`,
`429 RATE_LIMITED`, `400 PROJECT_DELETE_FAILED`.

## Server actions (browser forms)

These are not JSON endpoints; they are Next.js server actions invoked by the
React forms and return `ActionState` (`{ ok: true, message?, redirectTo? }` or
`{ ok: false, message?, fieldErrors? }`).

| Flow | Location |
| --- | --- |
| Register, login, logout, forgot/reset password | `src/features/auth/actions.ts` |
| Create, update, duplicate, delete project | `src/features/projects/actions.ts` |
| Save script, generate script, edit/add/move/delete scenes | `src/features/script/actions.ts` |
| Create/edit/delete characters, upload/remove references, assign scene cast | `src/features/characters/actions.ts` |
| Generate/regenerate scene images, select and delete versions | `src/features/images/actions.ts` |
| Generate/delete narration, add/remove library audio, plan/remove motion | `src/features/audio/actions.ts` |
| Queue/cancel/retry/delete renders | `src/features/render/actions.ts` |
| Update profile, change password, revoke sessions, preferences | `src/features/settings/actions.ts` |
| Role/status changes, suspend/revoke | `src/features/admin/actions.ts` |

They share the validation schemas and service functions used by the JSON API,
so the rules stay consistent. Successful actions use `redirect()`; failures
render an inline alert and field errors.

## Adding endpoints in later phases

Follow the existing pattern:

1. Define an input schema in `packages/validation`.
2. Put database/business logic in a feature `service.ts` with explicit user
   ownership checks.
3. Create a thin route handler (or server action) that validates, rate-limits,
   checks origin, and maps service errors to the standard envelope.
4. Add unit tests for the service and a Playwright test for the UI path.
