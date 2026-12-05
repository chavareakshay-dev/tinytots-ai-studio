-- Phase 5: durable render queue.
-- heartbeatAt lets the worker recover jobs left PROCESSING by a crash.
ALTER TABLE "RenderingJob" ADD COLUMN "heartbeatAt" DATETIME;

CREATE INDEX "RenderingJob_projectId_createdAt_idx" ON "RenderingJob"("projectId", "createdAt");
