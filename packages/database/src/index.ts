import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __tinytotsPrisma?: PrismaClient;
};

/**
 * A single Prisma client per process. The global cache prevents connection
 * churn during Next.js hot reloads in development.
 */
export const prisma =
  globalForPrisma.__tinytotsPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__tinytotsPrisma = prisma;
}

export * from "@prisma/client";
