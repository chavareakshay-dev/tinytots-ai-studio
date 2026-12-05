import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import type { User } from "@tinytots/database";

export const TEST_PASSWORD = "Test-password-123";

/** Deleting users cascades to sessions, projects, jobs and media. */
export async function resetDatabase(): Promise<void> {
  // Audit rows survive user deletion (the FK is SetNull by design), so clear
  // them explicitly to keep per-test counts deterministic.
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany();
  await prisma.project.deleteMany();
}

export async function createTestUser(
  overrides: Partial<Pick<User, "email" | "role" | "status" | "name">> = {},
): Promise<User> {
  return prisma.user.create({
    data: {
      email: overrides.email ?? `user-${crypto.randomUUID()}@example.test`,
      name: overrides.name ?? "Test Creator",
      role: overrides.role ?? "USER",
      status: overrides.status ?? "ACTIVE",
      passwordHash: await bcrypt.hash(TEST_PASSWORD, 4),
      profile: { create: { timezone: "UTC", locale: "en" } },
    },
  });
}

export async function createTestProject(userId: string, title = "A Test Story") {
  return prisma.project.create({
    data: {
      userId,
      title,
      description: "Created by the test suite.",
      language: "en",
      aspectRatio: "16:9",
      resolution: "1080p",
      status: "DRAFT",
    },
  });
}
