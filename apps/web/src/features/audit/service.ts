import { prisma } from "@/lib/db";
import type { AuditLog } from "@tinytots/database";

export type AuditAction =
  | "AUTH_LOGIN_FAILED"
  | "AUTH_LOGIN_SUCCESS"
  | "AUTH_LOGOUT"
  | "AUTH_PASSWORD_RESET_REQUEST"
  | "AUTH_PASSWORD_RESET_COMPLETED"
  | "ADMIN_ACCESS_UPDATE"
  | "BILLING_PLAN_UPDATE"
  | "BILLING_SUBSCRIPTION_CANCELED"
  | "PROJECT_CREATED"
  | "RENDER_CANCELLED"
  | "RENDER_RETRIED";

/** Entity an audit event points at. Stored as a plain string column. */
export type AuditTargetType = "USER" | "SUBSCRIPTION" | "PROJECT" | "RENDERING_JOB";

export interface RecordAuditInput {
  userId: string | null;
  action: AuditAction;
  targetType?: AuditTargetType | null;
  targetId?: string | null;
  ipHash?: string | null;
  metadataJson?: string | null;
}

/**
 * Appends an immutable operational audit event.
 *
 * Audit writes are best-effort: a failure is logged and swallowed so that an
 * audit problem can never break the business action it describes. Callers must
 * still treat the returned value as optional.
 */
export async function recordAudit(input: RecordAuditInput): Promise<AuditLog | null> {
  try {
    return await prisma.auditLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        ipHash: input.ipHash ?? null,
        metadataJson: input.metadataJson ?? null,
      },
    });
  } catch (error) {
    console.error("[audit] failed to write audit log", error);
    return null;
  }
}

export type ListAuditLogsOptions = {
  userId?: string;
  action?: string;
  take?: number;
};

export async function listAuditLogs(
  options: ListAuditLogsOptions = {},
): Promise<AuditLog[]> {
  const where = {
    ...(options.userId ? { userId: options.userId } : {}),
    ...(options.action ? { action: options.action } : {}),
  };

  return prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: options.take ?? 50,
  });
}

export type AuditStats = {
  total: number;
  byAction: Record<string, number>;
  last24h: number;
};

export async function getAuditStats(): Promise<AuditStats> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [total, last24h] = await Promise.all([
    prisma.auditLog.count(),
    prisma.auditLog.count({ where: { createdAt: { gte: since } } }),
  ]);

  const rows = await prisma.auditLog.groupBy({
    by: ["action"],
    _count: { _all: true },
  });

  const byAction: Record<string, number> = {};
  for (const row of rows) {
    byAction[row.action] = row._count._all;
  }

  return { total, byAction, last24h };
}
