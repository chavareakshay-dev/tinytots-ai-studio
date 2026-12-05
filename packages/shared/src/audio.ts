/**
 * Audio metadata shared by the server and the browser.
 *
 * Nothing here synthesises audio: these are stable ids, labels and limits used
 * by both the voice picker and the local sound library. The actual Wave files
 * are produced server-side and stored under STORAGE_DIR.
 */

export type VoicePreset = {
  id: string;
  name: string;
  provider: string;
  isMock: boolean;
  description: string;
};

/** Deterministic voices offered by the mock TTS provider. */
export const MOCK_VOICE_PRESETS: VoicePreset[] = [
  {
    id: "mock-narrator",
    name: "Narrator",
    provider: "mock",
    isMock: true,
    description: "Warm, even-paced narration tone. A labelled placeholder, not speech.",
  },
  {
    id: "mock-bright",
    name: "Bright",
    provider: "mock",
    isMock: true,
    description: "Higher, playful placeholder tone for energetic characters.",
  },
  {
    id: "mock-calm",
    name: "Calm",
    provider: "mock",
    isMock: true,
    description: "Lower, slow placeholder tone for bedtime narration.",
  },
  {
    id: "mock-storyteller",
    name: "Storyteller",
    provider: "mock",
    isMock: true,
    description: "Mid-range placeholder tone with gentle variation.",
  },
];

export const DEFAULT_MOCK_VOICE_ID = "mock-narrator";

export type AudioLibraryKind = "MUSIC" | "SFX";

export type AudioLibraryTrack = {
  id: string;
  kind: AudioLibraryKind;
  name: string;
  description: string;
  durationSeconds: number;
  mood: string;
};

/**
 * Original, locally synthesised demo tones. They are real Wave audio, but they
 * are simple generated patterns — not licensed music and not AI-generated.
 */
export const AUDIO_LIBRARY: AudioLibraryTrack[] = [
  {
    id: "music-starlight",
    kind: "MUSIC",
    name: "Starlight Lullaby",
    description: "A soft repeating arpeggio for quiet night scenes.",
    durationSeconds: 12,
    mood: "Calm",
  },
  {
    id: "music-meadow",
    kind: "MUSIC",
    name: "Morning Meadow",
    description: "A bright major chord pattern for daytime adventures.",
    durationSeconds: 12,
    mood: "Warm",
  },
  {
    id: "music-tiptoe",
    kind: "MUSIC",
    name: "Tiptoe Adventure",
    description: "A playful plucked pulse for curious exploration.",
    durationSeconds: 10,
    mood: "Playful",
  },
  {
    id: "sfx-sparkle",
    kind: "SFX",
    name: "Sparkle Chime",
    description: "A short rising chime for a magic moment.",
    durationSeconds: 3,
    mood: "Magical",
  },
  {
    id: "sfx-whoosh",
    kind: "SFX",
    name: "Soft Whoosh",
    description: "A gentle filtered sweep for transitions.",
    durationSeconds: 2,
    mood: "Transition",
  },
  {
    id: "sfx-pop",
    kind: "SFX",
    name: "Friendly Pop",
    description: "A tiny rounded pop for playful beats.",
    durationSeconds: 1,
    mood: "Playful",
  },
];

export function getAudioLibraryTrack(id: string): AudioLibraryTrack | null {
  return AUDIO_LIBRARY.find((track) => track.id === id) ?? null;
}

export const AUDIO_LIMITS = {
  musicPerProject: 6,
  sfxPerProject: 12,
} as const;
