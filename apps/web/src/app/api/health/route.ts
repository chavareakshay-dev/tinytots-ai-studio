import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getProviderStatuses, getVideoEngineStatus, getSystemSnapshot } from "@/lib/system";
import { jsonData } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Public liveness endpoint. Exposes only aggregate status — no secrets, no
 * absolute filesystem paths, no provider configuration values.
 */
export async function GET() {
  let databaseOk = false;
  let databaseError: string | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseOk = true;
  } catch {
    databaseError = "Database is not reachable.";
  }

  const [engine, providers] = await Promise.all([
    getVideoEngineStatus(),
    Promise.resolve(getProviderStatuses()),
  ]);
  const system = getSystemSnapshot();

  const body = {
    status: databaseOk ? "ok" : "degraded",
    version: system.appVersion,
    phase: 5,
    timestamp: new Date().toISOString(),
    checks: {
      database: {
        ok: databaseOk,
        provider: "sqlite",
        ...(databaseError ? { error: databaseError } : {}),
      },
      videoEngine: {
        ready: engine.ready,
        tools: engine.tools.map((tool) => ({
          name: tool.name,
          available: tool.available,
          version: tool.version,
        })),
      },
      providers: {
        mocksAvailable: providers.filter(
          (provider) => provider.isMock && provider.availability === "available",
        ).length,
        realActive: providers.filter(
          (provider) => !provider.isMock && provider.availability === "available",
        ).length,
      },
    },
  };

  return jsonData(body, databaseOk ? 200 : 503);
}

export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}
