"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@tinytots/shared";
import {
  createProjectSchema,
  fieldErrorsFrom,
  updateProjectSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { consumeRateLimit } from "@/lib/rate-limit";
import { BillingServiceError } from "@/features/billing/service";
import { recordAudit } from "@/features/audit/service";
import {
  createProject,
  deleteProject,
  duplicateProject,
  ProjectServiceError,
  updateProject,
} from "./service";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function optionalField(formData: FormData, key: string): string | undefined {
  const value = field(formData, key).trim();
  return value.length > 0 ? value : undefined;
}

function projectErrorState(error: unknown): ActionState {
  if (error instanceof ProjectServiceError) {
    return { ok: false, message: error.message };
  }
  if (error instanceof BillingServiceError) {
    return { ok: false, message: error.message };
  }
  console.error("[projects] action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

export async function createProjectAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("api", `project:create:${user.id}`);
  if (!limit.allowed) {
    return { ok: false, message: "Too many requests. Please wait a moment and try again." };
  }

  const parsed = createProjectSchema.safeParse({
    title: field(formData, "title"),
    description: optionalField(formData, "description"),
    language: optionalField(formData, "language") ?? "en",
    targetAge: optionalField(formData, "targetAge"),
    aspectRatio: optionalField(formData, "aspectRatio") ?? "16:9",
    resolution: optionalField(formData, "resolution") ?? "1080p",
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  let projectId: string;
  try {
    const project = await createProject(user.id, parsed.data);
    projectId = project.id;
  } catch (error) {
    return projectErrorState(error);
  }

  await recordAudit({
    userId: user.id,
    action: "PROJECT_CREATED",
    targetType: "PROJECT",
    targetId: projectId,
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  redirect(`/dashboard/projects/${projectId}`);
}

export async function updateProjectAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const projectId = field(formData, "projectId");

  const targetAge = optionalField(formData, "targetAge");

  const parsed = updateProjectSchema.safeParse({
    title: field(formData, "title"),
    description: field(formData, "description"),
    language: field(formData, "language"),
    targetAge: targetAge ?? null,
    aspectRatio: field(formData, "aspectRatio"),
    resolution: field(formData, "resolution"),
    status: field(formData, "status"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    await updateProject(user.id, projectId, parsed.data);
  } catch (error) {
    return projectErrorState(error);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  revalidatePath(`/dashboard/projects/${projectId}`);

  return { ok: true, message: "Project details saved." };
}

export async function duplicateProjectAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const projectId = field(formData, "projectId");

  try {
    await duplicateProject(user.id, projectId);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/projects");
    return { ok: true, message: "Project duplicated as a new draft." };
  } catch (error) {
    return projectErrorState(error);
  }
}

export async function deleteProjectAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const projectId = field(formData, "projectId");

  try {
    await deleteProject(user.id, projectId);
  } catch (error) {
    return projectErrorState(error);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  redirect("/dashboard/projects");
}
