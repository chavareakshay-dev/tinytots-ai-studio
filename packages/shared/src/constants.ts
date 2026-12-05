export const APP_NAME = "TinyTots AI Studio";
export const APP_TAGLINE = "Turn your ideas into animated stories.";
export const APP_DESCRIPTION =
  "A local-first, provider-agnostic studio for turning scripts into animated story videos.";
export const APP_VERSION = "1.0.0";

export const SESSION_COOKIE_NAME = "tinytots_session";

export const USER_ROLES = ["USER", "ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
};

export const PROJECT_STATUSES = ["DRAFT", "IN_PROGRESS", "COMPLETED", "ARCHIVED"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Draft",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  ARCHIVED: "Archived",
};

export const JOB_STATUSES = ["PENDING", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const PROVIDER_KINDS = ["SCRIPT", "IMAGE", "VIDEO", "VOICE"] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const RESOLUTIONS = ["720p", "1080p"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "ar", label: "Arabic" },
  { code: "id", label: "Indonesian" },
] as const;

export const TARGET_AGE_GROUPS = ["2-4", "5-7", "8-10", "11-13"] as const;

/** Hard limits shared by the UI and server-side validation. */
export const LIMITS = {
  nameMax: 80,
  emailMax: 254,
  passwordMin: 10,
  passwordMax: 200,
  projectTitleMax: 120,
  projectDescriptionMax: 2000,
  scriptMax: 50_000,
  profileBioMax: 500,
  uploadMaxBytes: 25 * 1024 * 1024,
  projectsPerUser: 100,
  charactersPerProject: 24,
  imagesPerScene: 24,
  characterNameMax: 80,
  characterDescriptionMax: 1_000,
  characterAppearanceMax: 1_000,
} as const;

/** Mock providers are the default; real script connectors are opt-in. */
export const DEFAULT_PROVIDER_SELECTION = {
  script: "mock",
  image: "mock",
  video: "mock",
  voice: "mock",
} as const;

export const PIPELINE_STEPS = [
  { id: "script", label: "Script", phase: 2 },
  { id: "storyboard", label: "Storyboard", phase: 2 },
  { id: "characters", label: "Characters", phase: 3 },
  { id: "images", label: "Images", phase: 3 },
  { id: "animation", label: "Animation", phase: 4 },
  { id: "voice", label: "Voice", phase: 4 },
  { id: "render", label: "Render", phase: 5 },
] as const;
