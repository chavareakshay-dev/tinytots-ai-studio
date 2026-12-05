import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

/**
 * Creates a throwaway SQLite database for tests. `--force-reset` means each
 * run starts from an empty schema; nothing here touches the development DB.
 */
export default function setup() {
  const appDir = path.dirname(fileURLToPath(import.meta.url));
  const schemaPath = path.resolve(appDir, "../../prisma/schema.prisma");
  const prismaCli = require.resolve("prisma/build/index.js");

  // Run the Prisma CLI with the current Node binary: spawning `npx.cmd`
  // directly is not possible on Windows without a shell.
  execFileSync(
    process.execPath,
    [prismaCli, "db", "push", `--schema=${schemaPath}`, "--skip-generate", "--force-reset"],
    {
      cwd: appDir,
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
    },
  );
}
