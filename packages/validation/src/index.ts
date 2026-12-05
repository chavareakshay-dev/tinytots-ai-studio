import { z } from "zod";
import {
  ASPECT_RATIOS,
  LIMITS,
  PLAN_IDS,
  PROJECT_STATUSES,
  RESOLUTIONS,
  SUPPORTED_LANGUAGES,
  TARGET_AGE_GROUPS,
  USER_ROLES,
  USER_STATUSES,
} from "@tinytots/shared";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const emailSchema = z
  .string()
  .trim()
  .min(3, "Email is required.")
  .max(LIMITS.emailMax, "Email is too long.")
  .regex(EMAIL_PATTERN, "Enter a valid email address.")
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `Password must be at least ${LIMITS.passwordMin} characters.`)
  .max(LIMITS.passwordMax, "Password is too long.")
  .regex(/[A-Za-z]/, "Password must include a letter.")
  .regex(/[0-9]/, "Password must include a number.");

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters.")
  .max(LIMITS.nameMax, "Name is too long.");

export const idSchema = z
  .string()
  .trim()
  .regex(ID_PATTERN, "Invalid identifier.");

export const resetTokenSchema = z
  .string()
  .trim()
  .regex(TOKEN_PATTERN, "This reset link is invalid.");

export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(LIMITS.passwordMax),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: resetTokenSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })
  .refine((value) => value.currentPassword !== value.password, {
    message: "Choose a password you have not used here before.",
    path: ["password"],
  });

export const updateProfileSchema = z.object({
  name: nameSchema,
  bio: z
    .string()
    .trim()
    .max(LIMITS.profileBioMax, "Bio is too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  timezone: z.string().trim().min(1).max(64).default("UTC"),
  locale: z.string().trim().min(2).max(10).default("en"),
});

const languageCodes = SUPPORTED_LANGUAGES.map((language) => language.code);

export const createProjectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give your project a title.")
    .max(LIMITS.projectTitleMax, "Title is too long."),
  description: z
    .string()
    .trim()
    .max(LIMITS.projectDescriptionMax, "Description is too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  language: z.enum(languageCodes).default("en"),
  targetAge: z.enum(TARGET_AGE_GROUPS).optional(),
  aspectRatio: z.enum(ASPECT_RATIOS).default("16:9"),
  resolution: z.enum(RESOLUTIONS).default("1080p"),
});

export const updateProjectSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required.").max(LIMITS.projectTitleMax),
    description: z.string().trim().max(LIMITS.projectDescriptionMax).optional(),
    language: z.enum(languageCodes),
    targetAge: z.enum(TARGET_AGE_GROUPS).nullable().optional(),
    aspectRatio: z.enum(ASPECT_RATIOS),
    resolution: z.enum(RESOLUTIONS),
    status: z.enum(PROJECT_STATUSES),
  })
  .partial();

export const projectListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// ---------------------------------------------------------------------------
// Script & storyboard (Phase 2)
// ---------------------------------------------------------------------------

export const saveScriptSchema = z.object({
  projectId: idSchema,
  content: z.string().max(LIMITS.scriptMax, "Script is too long."),
});

export const generateScriptSchema = z.object({
  projectId: idSchema,
  prompt: z
    .string()
    .trim()
    .min(8, "Describe the story in at least 8 characters.")
    .max(2_000, "The story idea is too long."),
  tone: z
    .string()
    .trim()
    .max(60, "Tone is too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  durationSeconds: z.coerce.number().int().min(24).max(180).default(48),
});

const optionalDuration = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? undefined : value,
  z.coerce.number().min(1, "Duration must be at least 1 second.").max(60, "Keep scenes under 60 seconds.").optional(),
);

export const updateSceneSchema = z.object({
  projectId: idSchema,
  sceneId: idSchema,
  title: z.string().trim().max(160, "Scene title is too long.").optional(),
  description: z.string().trim().max(2_000, "Description is too long.").optional(),
  narration: z.string().trim().max(4_000, "Narration is too long.").optional(),
  visualPrompt: z.string().trim().max(4_000, "Visual prompt is too long.").optional(),
  cameraDirection: z.string().trim().max(300, "Camera direction is too long.").optional(),
  animationInstruction: z
    .string()
    .trim()
    .max(500, "Animation instruction is too long.")
    .optional(),
  durationSeconds: optionalDuration,
});

export const sceneTargetSchema = z.object({
  projectId: idSchema,
  sceneId: idSchema,
});

export const moveSceneSchema = sceneTargetSchema.extend({
  direction: z.enum(["up", "down"]),
});

// ---------------------------------------------------------------------------
// Characters & images (Phase 3)
// ---------------------------------------------------------------------------

export const createCharacterSchema = z.object({
  projectId: idSchema,
  name: z
    .string()
    .trim()
    .min(1, "Give the character a name.")
    .max(LIMITS.characterNameMax, "Character name is too long."),
  description: z
    .string()
    .trim()
    .min(1, "Describe the character in a sentence.")
    .max(LIMITS.characterDescriptionMax, "Description is too long."),
  appearance: z
    .string()
    .trim()
    .max(LIMITS.characterAppearanceMax, "Appearance notes are too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  voiceId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .trim()
      .max(40, "Voice id is too long.")
      .regex(/^[a-z0-9][a-z0-9-]*$/, "Choose a configured voice.")
      .optional(),
  ),
});

export const updateCharacterSchema = createCharacterSchema.extend({
  characterId: idSchema,
});

export const characterTargetSchema = z.object({
  projectId: idSchema,
  characterId: idSchema,
});

export const characterAssetTargetSchema = characterTargetSchema.extend({
  assetId: idSchema,
});

export const setSceneCharactersSchema = z.object({
  projectId: idSchema,
  sceneId: idSchema,
  characterIds: z
    .array(idSchema)
    .max(LIMITS.charactersPerProject, "Too many characters assigned to one scene."),
});

export const generateSceneImagesSchema = z.object({
  projectId: idSchema,
  sceneId: idSchema,
  prompt: z
    .string()
    .trim()
    .max(2_000, "Image prompt is too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  negativePrompt: z
    .string()
    .trim()
    .max(1_000, "Negative prompt is too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  seed: z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().min(0).max(2_147_483_647).optional(),
  ),
});

export const sceneImageTargetSchema = z.object({
  projectId: idSchema,
  sceneId: idSchema,
  imageId: idSchema,
});

// ---------------------------------------------------------------------------
// Audio, narration and animation (Phase 4)
// ---------------------------------------------------------------------------

export const sceneAudioTargetSchema = z.object({
  projectId: idSchema,
  sceneId: idSchema,
});

export const addAudioAssetSchema = z.object({
  projectId: idSchema,
  trackId: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Unknown audio track."),
});

export const audioAssetTargetSchema = z.object({
  projectId: idSchema,
  assetId: idSchema,
});

// ---------------------------------------------------------------------------
// Rendering and export (Phase 5)
// ---------------------------------------------------------------------------

const checkboxSchema = (defaultValue: boolean) =>
  z.preprocess(
    (value) =>
      value === undefined || value === null || value === ""
        ? defaultValue
        : value === true || value === "true" || value === "on" || value === "1",
    z.boolean(),
  );

export const createRenderSchema = z.object({
  projectId: idSchema,
  resolution: z.enum(RESOLUTIONS).default("1080p"),
  burnSubtitles: checkboxSchema(true),
  includeMusic: checkboxSchema(true),
});

export const renderJobTargetSchema = z.object({
  projectId: idSchema,
  jobId: idSchema,
});

export const updateUserRoleSchema = z.object({
  userId: idSchema,
  role: z.enum(USER_ROLES),
});

export const updateUserStatusSchema = z.object({
  userId: idSchema,
  status: z.enum(USER_STATUSES),
});

export const updateUserAccessSchema = z.object({
  userId: idSchema,
  role: z.enum(USER_ROLES),
  status: z.enum(USER_STATUSES),
  plan: z.enum(PLAN_IDS).optional(),
});

export const updateUserPlanSchema = z.object({
  userId: idSchema,
  plan: z.enum(PLAN_IDS),
});

/** Collect the first error message for each field path. */
export function fieldErrorsFrom(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type SaveScriptInput = z.infer<typeof saveScriptSchema>;
export type GenerateScriptInput = z.infer<typeof generateScriptSchema>;
export type UpdateSceneInput = z.infer<typeof updateSceneSchema>;
export type CreateCharacterInput = z.infer<typeof createCharacterSchema>;
export type UpdateCharacterInput = z.infer<typeof updateCharacterSchema>;
export type SetSceneCharactersInput = z.infer<typeof setSceneCharactersSchema>;
export type GenerateSceneImagesInput = z.infer<typeof generateSceneImagesSchema>;
export type SceneAudioTargetInput = z.infer<typeof sceneAudioTargetSchema>;
export type AddAudioAssetInput = z.infer<typeof addAudioAssetSchema>;
export type AudioAssetTargetInput = z.infer<typeof audioAssetTargetSchema>;
export type CreateRenderInput = z.infer<typeof createRenderSchema>;
export type RenderJobTargetInput = z.infer<typeof renderJobTargetSchema>;
export type UpdateUserAccessInput = z.infer<typeof updateUserAccessSchema>;
export type UpdateUserPlanInput = z.infer<typeof updateUserPlanSchema>;
