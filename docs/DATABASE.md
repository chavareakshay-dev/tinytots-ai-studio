# Database

The current build uses SQLite with Prisma 6.19. The full pipeline data model is
already in place so later phases add behaviour, not schema churn. The schema
avoids SQLite-only features so it can be switched to PostgreSQL.

- Schema: `prisma/schema.prisma`
- Migrations: `20261201072308_init` (base schema),
  `20261202090000_phase3_image_preview` (mock preview and selected-image index),
  `20261203090000_phase4_audio` (audio/voice tables),
  `20261204120000_phase5_render` (`RenderingJob.heartbeatAt` and the
  `(projectId, createdAt)` queue index) and
  `20261204102121_phase6_saas` (per-user `plan`/`planUpdatedAt`, `Subscription`
  and `AuditLog` tables)
- Client singleton: `packages/database/src/index.ts`
- Seed: `prisma/seed.ts` (`npm run db:seed`)

## Conventions

- IDs are `cuid()` strings.
- Status/role/kind fields are **strings validated in application code** through
  `packages/shared/src/constants.ts`, because SQLite has no native enums. Values
  are listed in comments in the schema.
- Every mutable model has `createdAt`/`updatedAt`.
- JSON payloads are stored as strings in `*Json` fields and parsed at the edges.
- Secrets are never stored in the database. `ProviderConfiguration.settingsJson`
  is explicitly for non-secret settings only.
- Projects use soft deletion (`Project.deletedAt`); everything else cascades.

## Entity overview

```
User ──< Project ──< Scene ──< GeneratedImage ──> Character (optional)
 │          │          ├──< GeneratedVideo
 │          │          ├── Voiceover (1:1)
 │          │          └──>< Character (scene cast, implicit many-to-many)
 │          ├── Script (1:1)
 │          ├── Character ──< CharacterAsset
 │          ├── AudioAsset
 │          ├── RenderingJob
 │          └── UsageLog
 ├── Profile (1:1)
 ├── Session
 ├── PasswordResetToken
 ├── ProviderConfiguration
 ├── UsageLog
 ├── RenderingJob
 └── AudioAsset
```

## Models

### Identity

| Model | Purpose | Key columns |
| --- | --- | --- |
| `User` | Account and role | `email` unique, `passwordHash`, `role` (`USER`/`ADMIN`), `status` (`ACTIVE`/`SUSPENDED`), `lastLoginAt` |
| `Profile` | Optional profile data | `userId` unique, `timezone`, `locale`, `avatarUrl` |
| `Session` | Hashed DB session | `tokenHash` unique, `expiresAt`, `ipHash`, `lastUsedAt` |
| `PasswordResetToken` | Single-use reset | `tokenHash` unique, `expiresAt`, `usedAt` |

### Content

| Model | Purpose | Key columns |
| --- | --- | --- |
| `Project` | Story container | `userId`, `title`, `status`, `language`, `targetAge`, `aspectRatio`, `resolution`, `deletedAt` |
| `Script` | One script per project | `projectId` unique, `content`, `source` (`MANUAL`/`AI`), `wordCount` |
| `Scene` | Storyboard row | `orderIndex`, `narration`, `visualPrompt`, `cameraDirection`, `animationInstruction`, `durationSeconds`, `status` |
| `Character` | Reusable cast member | `projectId`, `name`, `description`, `appearance`, `voiceId` |
| `CharacterAsset` | Reference sheet/expression | `characterId`, `kind`, `filePath`, `mimeType`, `sizeBytes`, dimensions |

`Scene` has a composite unique constraint on `(projectId, orderIndex)`, which
keeps storyboard ordering unambiguous. `Scene.characters` and
`Character.scenes` form an implicit many-to-many join used for the scene cast;
only characters from the same project may be assigned, enforced in the service.

### Generated media

| Model | Purpose | Notes |
| --- | --- | --- |
| `GeneratedImage` | Image attempt/history | `provider`, `prompt`, `seed`, nullable `filePath`, `previewDataUri` (labelled mock SVG), `isSelected`, `status`, optional `characterId` |
| `GeneratedVideo` | Video/animation attempt or plan | `filePath` nullable, `durationSeconds`, `status` (`SIMULATED` when no file exists) |
| `Voiceover` | Current narration per scene | `sceneId` unique, `provider`, `voiceId`, `mimeType`, `durationSeconds`, `filePath` nullable, `metadataJson` |
| `AudioAsset` | Music/SFX library track | `projectId`, optional `userId`, `kind` (`MUSIC`/`SFX`), `license`, `source` |

Nullable `filePath` is intentional: mock providers must never fabricate a file
path. Mock images instead carry an inline `previewDataUri` explicitly stamped
`MOCK PREVIEW`. Mock narration is a real Wave file, but its metadata marks it
`isMock` and the UI labels it a tone, not speech. Animation plans store status
`SIMULATED` with no file. Only a real provider populates a video `filePath`, and
those files are written under `STORAGE_DIR`. Every image generation is kept as
history; `isSelected` marks the still used by the project, with at most one
selected row per scene. A new narration take replaces the previous row and file.

### Operations

| Model | Purpose | Notes |
| --- | --- | --- |
| `RenderingJob` | FFmpeg export job | `userId`, `projectId`, `status` (`PENDING`/`PROCESSING`/`COMPLETED`/`FAILED`/`CANCELLED`), `progress`, `resolution`, `format`, `attempts`, `outputPath`, `errorMessage`, `startedAt`, `heartbeatAt`, `completedAt`, `metadataJson` |
| `ProviderConfiguration` | Per-user provider preferences | Unique on `(userId, kind, provider)`; non-secret settings only |
| `UsageLog` | Audit of provider/render calls | `kind`, `provider`, `units`, `costCents`, `status`, `metadataJson` |
| `Subscription` | Per-user plan/billing state | One row per user (`userId` unique), `plan` (`FREE`/`CREATOR`/`STUDIO`), `status` (`ACTIVE`/`TRIALING`/`PAST_DUE`/`CANCELED`/`INCOMPLETE`), `provider` (only `self_hosted` is written), optional period + `cancelAtPeriodEnd` |
| `AuditLog` | Operational audit trail | `userId`, `action`, `targetType`, `targetId`, `ipHash`, `metadataJson`, `createdAt`; indexes on user/action/target |

`User` carries a derived `plan` column (`FREE` by default) maintained together
with its `Subscription` row. Monthly usage quotas are computed from `UsageLog`
rows with `status = "SUCCESS"` inside the current UTC month; the lifetime project
count comes from `Project.deletedAt IS NULL`.

## Referential actions

- Most child rows use `onDelete: Cascade` from `Project` and `Scene`.
- `GeneratedImage.characterId` and `AudioAsset.userId` use `SetNull` so media can
  outlive a deleted optional reference.
- `UsageLog.projectId` uses `SetNull`.
- Deleting a `User` cascades to projects, sessions, tokens, jobs, audio assets,
  provider preferences and usage logs.

`prisma/seed.ts` does not delete data. Tests use `prisma/test.db`, and E2E uses
`prisma/e2e.db`; neither touches `prisma/dev.db`.

## Indexing

Indexes cover the access paths used today and the planned pipeline:

- `Project(userId, deletedAt)` and `Project(userId, updatedAt)` for list views.
- `Session(userId)` and `Session(expiresAt)` for lookup/cleanup.
- `Scene(projectId)`, `Scene(status)`, `GeneratedImage(sceneId, status)`,
  `GeneratedImage(sceneId, isSelected)`, `GeneratedImage(characterId)`,
  `GeneratedVideo(sceneId, status)`.
- `RenderingJob(status, createdAt)` for the worker queue and
  `RenderingJob(projectId, createdAt)` for per-project history.
- `UsageLog(userId, createdAt)` and `(provider, createdAt)` for reporting.
- `AuditLog(userId, createdAt)`, `AuditLog(action, createdAt)` and
  `AuditLog(targetType, targetId)` for the operational trail.
- `Subscription(status, createdAt)` for plan/billing lookups.

Render jobs also store `heartbeatAt`; the worker uses it to distinguish a live
render from a row left behind by a stopped process. Failed or cancelled jobs can
be requeued until `attempts` reaches 3, at which point the UI asks for a new job.

## SQLite → PostgreSQL

The schema is portable by design. When moving:

1. Change `datasource db.provider` to `postgresql`.
2. Point `DATABASE_URL` at the Postgres instance.
3. Create a fresh migration (`prisma migrate dev --name postgres-init`) rather
   than reusing the SQLite migration.
4. Optionally convert the string status fields to native enums and
   `metadataJson` strings to `Json` columns; this requires code changes in
   `packages/shared` and the services.
5. Keep the bcrypt hashes and session rows or force a re-login.

## Local commands

```bash
npm run db:generate   # regenerate the Prisma client after schema edits
npm run db:migrate    # create/apply a development migration
npm run db:deploy     # apply committed migrations (CI/production)
npm run db:seed       # env-driven admin/demo accounts
npm run db:studio     # browse data
```

`npm run db:reset` is destructive and must be used deliberately.

Test databases are recreated automatically:

- Vitest: `apps/web/vitest.global-setup.ts` runs `prisma db push --force-reset`
  against `file:./test.db`.
- Playwright: `apps/web/playwright.config.ts` resets and seeds `file:./e2e.db`
  before starting the server on port 3100.
