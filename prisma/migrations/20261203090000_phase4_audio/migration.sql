-- Phase 4: narration metadata. Populated for mock tones and real Piper output.
-- GeneratedVideo.status may now be SIMULATED for mock motion plans (no file).

ALTER TABLE "Voiceover" ADD COLUMN "mimeType" TEXT;
ALTER TABLE "Voiceover" ADD COLUMN "metadataJson" TEXT;
