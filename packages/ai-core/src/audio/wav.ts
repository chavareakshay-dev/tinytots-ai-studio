/**
 * Small, dependency-free audio synthesis used for two clearly-separated things:
 *
 * 1. Labelled mock narration previews (a tone, not speech).
 * 2. Original demo music/SFX patterns in the local library.
 *
 * Everything is a plain 16-bit PCM Wave file so it plays in every browser and
 * needs no decoder or external binary. These helpers never claim to be TTS.
 */

export const MOCK_VOICE_BASE_FREQUENCY: Record<string, number> = {
  "mock-narrator": 196,
  "mock-bright": 262,
  "mock-calm": 147,
  "mock-storyteller": 220,
};

export function encodeWav(samples: Int16Array, sampleRate: number): Buffer {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  for (let index = 0; index < samples.length; index += 1) {
    buffer.writeInt16LE(samples[index] ?? 0, 44 + index * 2);
  }

  return buffer;
}

/** Reads duration from a PCM Wave header; returns null for anything else. */
export function wavDurationSeconds(bytes: Buffer): number | null {
  if (
    bytes.length < 44 ||
    bytes.toString("ascii", 0, 4) !== "RIFF" ||
    bytes.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let byteRate = 0;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkId = bytes.toString("ascii", offset, offset + 4);
    const chunkSize = bytes.readUInt32LE(offset + 4);
    if (chunkId === "fmt " && offset + 20 <= bytes.length) {
      byteRate = bytes.readUInt32LE(offset + 16);
    }
    if (chunkId === "data" && byteRate > 0) {
      const dataSize = Math.min(chunkSize, bytes.length - offset - 8);
      return dataSize / byteRate;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return null;
}

function midiToFrequency(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

function envelope(position: number, duration: number, attack = 0.02, release = 0.08): number {
  if (position < 0 || position > duration) return 0;
  const attackGain = Math.min(1, position / Math.max(attack, 0.0001));
  const releaseGain = Math.min(1, (duration - position) / Math.max(release, 0.0001));
  return Math.max(0, Math.min(attackGain, releaseGain));
}

function writeSample(samples: Int16Array, index: number, value: number): void {
  if (index < 0 || index >= samples.length) return;
  const clamped = Math.max(-1, Math.min(1, value));
  samples[index] = Math.round(clamped * 32767);
}

function sine(phase: number): number {
  return Math.sin(phase * Math.PI * 2);
}

export interface MockNarrationAudio {
  bytes: Buffer;
  durationSeconds: number;
  mimeType: "audio/wav";
}

/**
 * Builds a soft, pulsed tone whose length follows an estimated reading time.
 * It is deliberately not intelligible speech; the provider metadata says so and
 * the UI labels it as a mock preview everywhere it appears.
 */
export function synthesizeMockNarration(text: string, voiceId: string): MockNarrationAudio {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const estimatedSeconds = Math.max(1, Math.round((words / 2.6) * 10) / 10);
  // Keep placeholder files small: a 60 second ceiling is enough for a preview.
  const durationSeconds = Math.min(60, estimatedSeconds);
  const sampleRate = 11_025;
  const samples = new Int16Array(Math.ceil(durationSeconds * sampleRate));
  const base = MOCK_VOICE_BASE_FREQUENCY[voiceId] ?? MOCK_VOICE_BASE_FREQUENCY["mock-narrator"] ?? 196;
  const syllableRate = 3.2;

  for (let index = 0; index < samples.length; index += 1) {
    const t = index / sampleRate;
    const pulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * syllableRate * t);
    const gate = Math.max(0, Math.min(1, pulse * 1.6));
    const vibrato = 1 + 0.012 * Math.sin(2 * Math.PI * 5.2 * t);
    const fundamental = base * vibrato;
    const value =
      (sine(fundamental * t) * 0.7 + sine(fundamental * 2 * t) * 0.2 + sine(fundamental * 3 * t) * 0.08) *
      gate *
      0.16 *
      envelope(t, durationSeconds, 0.15, 0.25);

    writeSample(samples, index, value);
  }

  return {
    bytes: encodeWav(samples, sampleRate),
    durationSeconds,
    mimeType: "audio/wav",
  };
}

type Note = { at: number; duration: number; midi: number; gain?: number };

function renderNotes(
  durationSeconds: number,
  sampleRate: number,
  notes: Note[],
  waveform: "sine" | "triangle" | "pluck" = "sine",
): Int16Array {
  const samples = new Int16Array(Math.ceil(durationSeconds * sampleRate));

  for (const note of notes) {
    const start = Math.floor(note.at * sampleRate);
    const length = Math.max(1, Math.floor(note.duration * sampleRate));
    const frequency = midiToFrequency(note.midi);
    const gain = note.gain ?? 0.2;

    for (let index = 0; index < length; index += 1) {
      const t = index / sampleRate;
      const position = start + index;
      const frame = position / sampleRate;
      const env =
        waveform === "pluck"
          ? Math.exp(-t * 6) * envelope(t, note.duration, 0.005, 0.02)
          : envelope(t, note.duration, 0.05, 0.2);
      let wave = sine(frequency * t);
      if (waveform === "triangle") {
        wave = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * frequency * t));
      }
      const value = wave * env * gain * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.8 * frame));
      writeSample(samples, position, (samples[position] ?? 0) / 32767 + value);
    }
  }

  return samples;
}

function renderChime(durationSeconds: number, sampleRate: number): Int16Array {
  const samples = new Int16Array(Math.ceil(durationSeconds * sampleRate));
  const notes = [72, 76, 79, 84];
  notes.forEach((midi, index) => {
    const start = Math.floor(index * 0.18 * sampleRate);
    const frequency = midiToFrequency(midi);
    for (let offset = 0; offset < durationSeconds * sampleRate - start; offset += 1) {
      const t = offset / sampleRate;
      const env = Math.exp(-t * 3.2);
      const value = sine(frequency * t) * env * 0.16;
      writeSample(samples, start + offset, (samples[start + offset] ?? 0) / 32767 + value);
    }
  });
  return samples;
}

function renderWhoosh(durationSeconds: number, sampleRate: number): Int16Array {
  const samples = new Int16Array(Math.ceil(durationSeconds * sampleRate));
  let previous = 0;
  let seed = 12_345;
  const total = samples.length;

  for (let index = 0; index < total; index += 1) {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    const noise = (seed / 2_147_483_648) * 2 - 1;
    previous = previous * 0.94 + noise * 0.06; // simple low-pass
    const progress = index / total;
    const env = Math.sin(Math.PI * progress) ** 2;
    writeSample(samples, index, previous * env * 0.55 * (0.5 + progress));
  }

  return samples;
}

function renderPop(durationSeconds: number, sampleRate: number): Int16Array {
  const samples = new Int16Array(Math.ceil(durationSeconds * sampleRate));
  for (let index = 0; index < samples.length; index += 1) {
    const t = index / sampleRate;
    const frequency = 420 + 620 * Math.exp(-t * 14);
    const env = Math.exp(-t * 8);
    writeSample(samples, index, sine(frequency * t) * env * 0.35);
  }
  return samples;
}

export interface LibraryAudio {
  bytes: Buffer;
  durationSeconds: number;
  mimeType: "audio/wav";
}

/** Builds one of the original demo tracks listed in `@tinytots/shared`. */
export function synthesizeLibraryTrack(trackId: string): LibraryAudio | null {
  const sampleRate = 22_050;

  if (trackId === "music-starlight") {
    const notes: Note[] = [];
    const pattern = [72, 76, 79, 84, 79, 76];
    for (let repeat = 0; repeat < 8; repeat += 1) {
      pattern.forEach((midi, step) => {
        notes.push({ at: repeat * 1.5 + step * 0.25, duration: 0.4, midi, gain: 0.12 });
      });
    }
    return {
      bytes: encodeWav(renderNotes(12, sampleRate, notes, "sine"), sampleRate),
      durationSeconds: 12,
      mimeType: "audio/wav",
    };
  }

  if (trackId === "music-meadow") {
    const notes: Note[] = [];
    const chords = [
      [60, 64, 67],
      [62, 65, 69],
      [64, 67, 71],
      [60, 64, 67],
    ];
    chords.forEach((chord, index) => {
      chord.forEach((midi) => {
        notes.push({ at: index * 3, duration: 2.9, midi, gain: 0.07 });
      });
    });
    return {
      bytes: encodeWav(renderNotes(12, sampleRate, notes, "triangle"), sampleRate),
      durationSeconds: 12,
      mimeType: "audio/wav",
    };
  }

  if (trackId === "music-tiptoe") {
    const notes: Note[] = [];
    const pattern = [60, 64, 67, 64, 62, 65, 69, 65];
    for (let repeat = 0; repeat < 5; repeat += 1) {
      pattern.forEach((midi, step) => {
        notes.push({ at: repeat * 2 + step * 0.25, duration: 0.2, midi, gain: 0.16 });
      });
    }
    return {
      bytes: encodeWav(renderNotes(10, sampleRate, notes, "pluck"), sampleRate),
      durationSeconds: 10,
      mimeType: "audio/wav",
    };
  }

  if (trackId === "sfx-sparkle") {
    return {
      bytes: encodeWav(renderChime(3, sampleRate), sampleRate),
      durationSeconds: 3,
      mimeType: "audio/wav",
    };
  }

  if (trackId === "sfx-whoosh") {
    return {
      bytes: encodeWav(renderWhoosh(2, sampleRate), sampleRate),
      durationSeconds: 2,
      mimeType: "audio/wav",
    };
  }

  if (trackId === "sfx-pop") {
    return {
      bytes: encodeWav(renderPop(1, sampleRate), sampleRate),
      durationSeconds: 1,
      mimeType: "audio/wav",
    };
  }

  return null;
}
