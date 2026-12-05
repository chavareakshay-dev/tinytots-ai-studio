/**
 * Development/demo seed.
 *
 * Creates the accounts declared in `.env`:
 *   - SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD  (required)
 *   - SEED_DEMO_EMAIL  / SEED_DEMO_PASSWORD   (optional, skipped in production)
 *
 * No demo projects, media or usage records are invented — the studio must show
 * real (empty) state on first login. Passwords are hashed with bcrypt and are
 * never printed.
 *
 * Run: npm run db:seed
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const COST = 12;
const MIN_PASSWORD_LENGTH = 10;

function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function readAccount(prefix: "SEED_ADMIN" | "SEED_DEMO", required: boolean) {
  const email = (process.env[`${prefix}_EMAIL`] ?? "").trim().toLowerCase();
  const password = process.env[`${prefix}_PASSWORD`] ?? "";

  if (!email && !password) {
    if (required) {
      fail(
        [
          `${prefix}_EMAIL and ${prefix}_PASSWORD are not set.`,
          "Add them to the root .env file, then run `npm run db:seed` again.",
          "Example:",
          "  SEED_ADMIN_EMAIL=\"admin@tinytots.local\"",
          "  SEED_ADMIN_PASSWORD=\"a-long-unique-password\"",
        ].join("\n"),
      );
    }
    return null;
  }

  if (!email || !password) {
    fail(`${prefix}_EMAIL and ${prefix}_PASSWORD must be set together.`);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(`${prefix}_EMAIL is not a valid email address.`);
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    fail(`${prefix}_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }

  return {
    email,
    password,
    name: (process.env[`${prefix}_NAME`] ?? "").trim() || (prefix === "SEED_ADMIN" ? "Studio Admin" : "Demo Creator"),
  };
}

async function upsertAccount(
  account: { email: string; password: string; name: string },
  role: "ADMIN" | "USER",
) {
  const passwordHash = await bcrypt.hash(account.password, COST);

  const user = await prisma.user.upsert({
    where: { email: account.email },
    update: {
      name: account.name,
      passwordHash,
      role,
      status: "ACTIVE",
    },
    create: {
      email: account.email,
      name: account.name,
      passwordHash,
      role,
      status: "ACTIVE",
      profile: { create: { timezone: "UTC", locale: "en" } },
    },
    select: { id: true, email: true, role: true },
  });

  // Old sessions must not survive a password change made by seeding.
  await prisma.session.deleteMany({ where: { userId: user.id } });

  console.info(`  ✔ ${role.padEnd(5)} ${user.email}`);
  return user;
}

async function main() {
  console.info("\nTinyTots AI Studio · database seed\n");

  const admin = readAccount("SEED_ADMIN", true);
  if (!admin) fail("Missing admin account configuration.");

  console.info("Accounts:");
  await upsertAccount(admin, "ADMIN");

  const demo = process.env.NODE_ENV === "production" ? null : readAccount("SEED_DEMO", false);
  if (demo) {
    await upsertAccount(demo, "USER");
  } else if (process.env.NODE_ENV !== "production") {
    console.info("  · Demo account skipped (SEED_DEMO_EMAIL not set).");
  }

  const totals = await prisma.$transaction([prisma.user.count(), prisma.project.count()]);
  console.info(`\nDone. ${totals[0]} user(s), ${totals[1]} project(s) in the database.`);
  console.info("Passwords were hashed with bcrypt; no plaintext secret is stored.\n");
}

main()
  .catch((error) => {
    console.error("\n✖ Seed failed:\n", error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
