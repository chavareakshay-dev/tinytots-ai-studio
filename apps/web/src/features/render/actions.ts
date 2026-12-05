"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@tinytots/shared";
import {
  createRenderSchema,
  fieldErrorsFrom,
  renderJobTargetSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  cancelRenderJob,
  createRenderJob,
  deleteRenderJob,
  RenderServiceError,
  retryRenderJob,
} from "./service";
import { BillingServiceError } from "@/features/billing/service";
import { recordAudit } from "@/features/audit/service";

export type RenderActionState = ActionState & { jobId?: string };

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function renderErrorState(error: unknown): RenderActionState {
  if (error instanceof RenderServiceError) return { ok: false, message: error.message };
  if (error instanceof BillingServiceError) {
    return { ok: false, message: error.message };
  }
  console.error("[render] action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

function revalidateRender(projectId: string): void {
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath("/dashboard/projects");
  revalidatePath("/dashboard/renders");
  revalidatePath("/dashboard/editor");
  revalidatePath("/dashboard");
}

export async function createRenderAction(
  _previous: RenderActionState | null,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("renderJobs", `render:${user.id}`);
  if (!limit.allowed) {
    return { ok: false, message: "You have reached the render limit. Please try again later." };
  }

  const parsed = createRenderSchema.safeParse({
    projectId: field(formData, "projectId"),
    resolution: field(formData, "resolution") || "1080p",
    burnSubtitles: formData.get("burnSubtitles"),
    includeMusic: formData.get("includeMusic"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    const job = await createRenderJob(user.id, parsed.data.projectId, parsed.data);
    revalidateRender(parsed.data.projectId);
    return {
      ok: true,
      jobId: job.id,
      message:
        "Render queued. The background worker picks it up even if you close this page.",
    };
  } catch (error) {
    return renderErrorState(error);
  }
}

export async function cancelRenderAction(
  _previous: RenderActionState | null,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser();
  const parsed = renderJobTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    jobId: field(formData, "jobId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    await cancelRenderJob(user.id, parsed.data.jobId);
  } catch (error) {
    return renderErrorState(error);
  }

  await recordAudit({
    userId: user.id,
    action: "RENDER_CANCELLED",
    targetType: "RENDERING_JOB",
    targetId: parsed.data.jobId,
  });

  revalidateRender(parsed.data.projectId);
  return { ok: true, message: "Render cancelled. Any partial file was discarded." };
}

export async function retryRenderAction(
  _previous: RenderActionState | null,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser();
  const parsed = renderJobTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    jobId: field(formData, "jobId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    await retryRenderJob(user.id, parsed.data.jobId);
  } catch (error) {
    return renderErrorState(error);
  }

  await recordAudit({
    userId: user.id,
    action: "RENDER_RETRIED",
    targetType: "RENDERING_JOB",
    targetId: parsed.data.jobId,
  });

  revalidateRender(parsed.data.projectId);
  return { ok: true, message: "Render queued again." };
}

export async function deleteRenderAction(
  _previous: RenderActionState | null,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser();
  const parsed = renderJobTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    jobId: field(formData, "jobId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    await deleteRenderJob(user.id, parsed.data.jobId);
    revalidateRender(parsed.data.projectId);
    return { ok: true, message: "Render removed and its file deleted." };
  } catch (error) {
    return renderErrorState(error);
  }
}
