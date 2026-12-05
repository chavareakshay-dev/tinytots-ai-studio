-- Phase 3: store inline previews for labelled mock image providers.
-- Real providers write files under STORAGE_DIR and leave this column NULL.

ALTER TABLE "GeneratedImage" ADD COLUMN "previewDataUri" TEXT;

CREATE INDEX "GeneratedImage_sceneId_isSelected_idx"
  ON "GeneratedImage"("sceneId", "isSelected");
