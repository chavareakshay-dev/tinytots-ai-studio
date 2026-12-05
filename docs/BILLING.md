# Billing, plans and operations

Phase 6 added the SaaS preparation layer on top of the Phase 5 render stack. It
is deliberately additive: the local-first, zero-budget product is unchanged
unless a plan is assigned.

Phase 6.1 corrected the gap between what this document claimed and what the code
does. **No hosted payment integration exists** — see
[Billing provider](#billing-provider).

## Plans

| Plan | Price (self-hosted) | Projects (lifetime) | Scripts / mo | Images / mo | Videos / mo | Narration / mo | Renders / mo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FREE | $0 | 10 | 20 | 40 | 20 | 30 s | 10 |
| CREATOR | $9 | 50 | 100 | 300 | 100 | 250 s | 50 |
| STUDIO | $29 | 200 | 500 | 2,000 | 400 | 1,000 s | 200 |

- `PROJECTS` is a lifetime allowance (counts projects with `deletedAt IS NULL`).
- Every other metric is monthly and resets at the start of each **UTC** month.
- **Narration is measured in seconds**, which is exactly how `UsageLog` records
  VOICE usage (`Math.round(durationSeconds)`, minimum 1). A 30-second allowance
  is 30 seconds of audio, not 30 minutes.
- The catalogue lives in `packages/shared/src/billing.ts` (`PLANS`). Prices and
  limits are unchanged by Phase 6.1.

## Enforcement

- `apps/web/src/features/billing/service.ts` exposes `getEffectivePlan` and
  `assertQuota(userId, metric, units)`.
- Enforcement points: project create/duplicate (`PROJECTS`), script generation
  (`SCRIPT`), image generation (`IMAGE`), animation planning (`VIDEO`),
  narration (`VOICE`), render queueing (`RENDER`).
- Violations throw `BillingServiceError` with code `UPGRADE_REQUIRED`. The
  message names the limit, the unit and the plan, and points at the Plan & usage
  page.
- All six action modules map that error to a user-visible message
  (`scriptErrorState`, `imageErrorState`, `audioErrorState`,
  `projectErrorState`, `renderErrorState`), so a quota stop never degrades into
  "Something went wrong".

## Billing provider

**Self-hosted only.** `BILLING_PROVIDER` accepts exactly one value,
`self_hosted`. There is:

- no Stripe SDK, no checkout session, no webhook handler, no card storage;
- no hosted subscription state machine, no invoice or dunning logic.

Plan changes are administrative actions (admin panel, or self-service plan
switching on `/dashboard/billing`) recorded in `Subscription` and `AuditLog`.
This is intentional: a payment integration must be a real, server-verified
implementation, not a configuration flag that pretends to exist.

Cancellation is **idempotent**: `cancelUserSubscription` upserts, so an account
that never subscribed is downgraded to FREE and recorded as cancelled rather
than throwing. Repeated cancellations update the same row.

## Email

- Default: `EMAIL_PROVIDER=console` — messages are logged, `delivered: false`.
- Real delivery: `EMAIL_PROVIDER=resend` with `RESEND_API_KEY` and `EMAIL_FROM`
  sends through the Resend HTTP API.

The adapter is implemented but has **not** been exercised against the live
Resend API in this environment.

## Operations

- **Audit trail** (`apps/web/src/features/audit/service.ts`). All eleven declared
  actions are emitted:

  | Area | Actions |
  | --- | --- |
  | Auth | `AUTH_LOGIN_SUCCESS`, `AUTH_LOGIN_FAILED`, `AUTH_LOGOUT`, `AUTH_PASSWORD_RESET_REQUEST`, `AUTH_PASSWORD_RESET_COMPLETED` |
  | Admin | `ADMIN_ACCESS_UPDATE` |
  | Billing | `BILLING_PLAN_UPDATE`, `BILLING_SUBSCRIPTION_CANCELED` |
  | Projects | `PROJECT_CREATED` |
  | Renders | `RENDER_CANCELLED`, `RENDER_RETRIED` |

  Audit writes are **best-effort**: `recordAudit` logs and returns `null` on
  failure so an audit problem never breaks the business action. Events never
  contain passwords, tokens, raw IPs (only `hashIp`) or email addresses.
- **Admin analytics**: `/dashboard/admin` shows render totals, 30-day usage and
  audit rollups plus the latest audit entries.
- **Backup**: `npm run db:backup` copies the SQLite database and media storage
  into `backups/<timestamp>/` with a `manifest.json`. `backups/` is gitignored.
- **Rate limiting**: in-process by default; Upstash REST backend when
  `RATE_LIMIT_REDIS_REST_URL` and `RATE_LIMIT_REDIS_REST_TOKEN` are set, with
  automatic fallback to memory if the round-trip fails.

## Status summary

| Capability | Status |
| --- | --- |
| Plans, quotas, server-side enforcement | **Implemented and tested** |
| Quota upgrade messages in all six flows | **Implemented and tested** |
| Subscription model + idempotent cancellation | **Implemented and tested** |
| Audit trail (11 actions) | **Implemented and tested** |
| Admin analytics dashboard | **Implemented** |
| Backup script | **Implemented, run successfully** |
| Redis-backed rate limiting | **Implemented**; verified with a mocked transport, not a live Upstash instance |
| Resend email delivery | **Implemented**; not exercised against the live API |
| Stripe / hosted checkout | **Not implemented** (deliberately absent) |
| PostgreSQL / Supabase deployment | **Documented only**; never executed against a live instance |
