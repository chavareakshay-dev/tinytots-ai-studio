import { z } from "zod";

const booleanish = z.enum(["true", "false"]).optional();

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required (see .env.example)."),
  APP_URL: z.string().default("http://localhost:3000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  AUTH_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  AUTH_DEV_RETURN_RESET_LINK: booleanish,
  AUTH_PASSWORD_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),

  AI_SCRIPT_PROVIDER: z.string().default("mock"),
  AI_IMAGE_PROVIDER: z.string().default("mock"),
  AI_VIDEO_PROVIDER: z.string().default("mock"),
  AI_VOICE_PROVIDER: z.string().default("mock"),
  AI_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(600_000).default(60_000),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-2.0-flash"),
  OLLAMA_BASE_URL: z.string().optional(),
  OLLAMA_MODEL: z.string().default("llama3.1"),
  COMFYUI_BASE_URL: z.string().optional(),
  COMFYUI_WORKFLOW_JSON: z.string().optional(),
  PIPER_BINARY_PATH: z.string().optional(),
  PIPER_VOICE_MODEL: z.string().optional(),
  PIPER_VOICES: z.string().optional(),

  FFMPEG_PATH: z.string().default("ffmpeg"),
  FFPROBE_PATH: z.string().default("ffprobe"),
  STORAGE_DIR: z.string().default("./storage"),

  /** Run the render worker inside the web process (dev/E2E convenience). */
  WORKER_INLINE: booleanish,

  // --- Optional cloud (not used yet) -----------------------------------------
  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

  // --- Rate limit backend (Phase 6) -----------------------------------------
  // Upstash REST credentials enable a Redis-backed fixed window. Unset keeps the
  // in-process limiter (single instance).
  RATE_LIMIT_REDIS_REST_URL: z.string().optional(),
  RATE_LIMIT_REDIS_REST_TOKEN: z.string().optional(),

  // --- SaaS billing (Phase 6) -------------------------------------------------
  // Self-hosted billing only: plans are assigned directly by an operator and no
  // payment processor is contacted. There is no Stripe (or other hosted
  // checkout) integration in this build, so no card, checkout or webhook
  // configuration is read. Adding one requires a real server-side integration
  // first — see docs/BILLING.md.
  BILLING_PROVIDER: z.enum(["self_hosted"]).default("self_hosted"),

  // --- Email (Phase 6) -------------------------------------------------------
  // `console` logs messages (local dev / zero-budget). `resend` sends real email
  // through the Resend HTTP API when RESEND_API_KEY is set.
  EMAIL_PROVIDER: z.enum(["console", "resend"]).default("console"),
  EMAIL_FROM: z.string().default(""),
  RESEND_API_KEY: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema> & {
  isProduction: boolean;
  devReturnResetLink: boolean;
  workerInline: boolean;
};

let cachedEnv: AppEnv | null = null;

/**
 * Validated, server-only environment configuration. Never import this module
 * from a client component: it can expose provider secrets.
 */
export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration — ${details}`);
  }

  const data = parsed.data;

  try {
    new URL(data.APP_URL);
  } catch {
    throw new Error(`APP_URL must be an absolute URL, received "${data.APP_URL}".`);
  }

  cachedEnv = {
    ...data,
    isProduction: data.NODE_ENV === "production",
    // Reset links are only surfaced outside production and only when the
    // operator explicitly allows it. There is no mail provider configured yet.
    devReturnResetLink:
      data.NODE_ENV !== "production" && data.AUTH_DEV_RETURN_RESET_LINK !== "false",
    // Local development works out of the box. Production deployments should
    // run `npm run worker` separately unless they explicitly opt in.
    workerInline:
      data.WORKER_INLINE === "true" ||
      (data.WORKER_INLINE !== "false" && data.NODE_ENV !== "production"),
  };

  return cachedEnv;
}

/** Test helper: clears the memoized environment. */
export function resetEnvCache(): void {
  cachedEnv = null;
}
