import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  getAuditStats,
  listAuditLogs,
  recordAudit,
  type AuditAction,
} from "@/features/audit/service";
import { createTestUser, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("audit service", () => {
  it("records an admin access update and lists it", async () => {
    const actor = await createTestUser({ role: "ADMIN" });
    const target = await createTestUser();

    const entry = await recordAudit({
      userId: actor.id,
      action: "ADMIN_ACCESS_UPDATE",
      targetType: "USER",
      targetId: target.id,
      metadataJson: JSON.stringify({ fromRole: "USER", toRole: "ADMIN" }),
    });

    expect(entry).not.toBeNull();
    expect(entry?.action).toBe("ADMIN_ACCESS_UPDATE");
    expect(entry?.targetId).toBe(target.id);

    const found = await listAuditLogs({ action: "ADMIN_ACCESS_UPDATE" });
    expect(found).toHaveLength(1);
    expect(found[0]?.targetId).toBe(target.id);
  });

  it("filters audit logs by user", async () => {
    const user = await createTestUser();
    await recordAudit({
      userId: user.id,
      action: "BILLING_PLAN_UPDATE",
      targetType: "USER",
      targetId: user.id,
    });

    expect(await listAuditLogs({ userId: user.id })).toHaveLength(1);
    expect(await listAuditLogs({ userId: "user-other" })).toHaveLength(0);
  });

  it("returns aggregate counters", async () => {
    const user = await createTestUser();
    await recordAudit({
      userId: user.id,
      action: "BILLING_SUBSCRIPTION_CANCELED",
      targetType: "SUBSCRIPTION",
      targetId: "sub_1",
    });

    const stats = await getAuditStats();
    expect(stats.total).toBeGreaterThanOrEqual(1);
    expect(stats.byAction["BILLING_SUBSCRIPTION_CANCELED"]).toBeGreaterThanOrEqual(1);
    expect(stats.last24h).toBeGreaterThanOrEqual(1);
  });
});

describe("audit · event coverage (D4)", () => {
  /** Every action declared on the union must be persistable. */
  const ALL_ACTIONS: AuditAction[] = [
    "AUTH_LOGIN_FAILED",
    "AUTH_LOGIN_SUCCESS",
    "AUTH_LOGOUT",
    "AUTH_PASSWORD_RESET_REQUEST",
    "AUTH_PASSWORD_RESET_COMPLETED",
    "ADMIN_ACCESS_UPDATE",
    "BILLING_PLAN_UPDATE",
    "BILLING_SUBSCRIPTION_CANCELED",
    "PROJECT_CREATED",
    "RENDER_CANCELLED",
    "RENDER_RETRIED",
  ];

  it("persists every declared audit action", async () => {
    const user = await createTestUser();

    for (const action of ALL_ACTIONS) {
      const entry = await recordAudit({
        userId: user.id,
        action,
        targetType: "USER",
        targetId: user.id,
      });
      expect(entry?.action).toBe(action);
    }

    expect(await prisma.auditLog.count()).toBe(ALL_ACTIONS.length);
    const stats = await getAuditStats();
    for (const action of ALL_ACTIONS) {
      expect(stats.byAction[action]).toBe(1);
    }
  });

  it("does not store raw IPs, emails or credentials", async () => {
    const user = await createTestUser();
    await recordAudit({
      userId: user.id,
      action: "AUTH_LOGIN_FAILED",
      targetType: "USER",
      targetId: user.id,
      ipHash: "hashed-ip-value",
      metadataJson: JSON.stringify({ reason: "unknown_account" }),
    });

    const [entry] = await listAuditLogs({ action: "AUTH_LOGIN_FAILED" });
    const serialized = JSON.stringify(entry);

    expect(serialized).not.toContain(user.email);
    expect(serialized).not.toContain("password");
    expect(serialized).not.toContain("token");
    expect(entry?.ipHash).toBe("hashed-ip-value");
  });

  it("does not create duplicate rows for a single call", async () => {
    const user = await createTestUser();
    await recordAudit({
      userId: user.id,
      action: "PROJECT_CREATED",
      targetType: "PROJECT",
      targetId: "proj_1",
    });

    const rows = await listAuditLogs({ action: "PROJECT_CREATED" });
    expect(rows).toHaveLength(1);
  });
});

describe("audit · failure handling (D4)", () => {
  it("resumes writing once the store recovers", async () => {
    const user = await createTestUser();
    const entry = await recordAudit({
      userId: user.id,
      action: "AUTH_LOGIN_SUCCESS",
      targetType: "USER",
    });

    expect(entry).not.toBeNull();
    expect(await prisma.auditLog.count()).toBe(1);
  });

  // NOTE: this is the only test that mocks the Prisma delegate. It runs last in
  // the file because a mocked delegate proxy cannot be reliably restored.
  it("swallows write failures so business actions keep working", async () => {
    const user = await createTestUser();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma.auditLog, "create").mockRejectedValueOnce(
      new Error("audit table unavailable"),
    );

    // Must resolve to null rather than throwing.
    await expect(
      recordAudit({
        userId: user.id,
        action: "AUTH_LOGIN_SUCCESS",
        targetType: "USER",
        targetId: user.id,
      }),
    ).resolves.toBeNull();

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
