#!/usr/bin/env node
/**
 * Phase 6 operational backup helper.
 *
 * Copies the SQLite database and the local media storage into a timestamped
 * folder under `backups/`. Manual / operator step — not wired into the app yet.
 *
 * Usage: npm run db:backup
 */

import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { cp, mkdir, readdir, writeFile } from "node:fs/promises";

const root = process.cwd();
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = path.join(root, "backups", timestamp);

function resolveFromEnv(value, fallback) {
  const resolved = value
    ? path.isAbsolute(value)
      ? value
      : path.resolve(root, value)
    : fallback;
  return resolved;
}

function databasePath() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const value = url.startsWith("file:") ? url.slice("file:".length) : url;
  const withoutQuery = value.split("?")[0];
  return path.isAbsolute(withoutQuery) ? withoutQuery : path.resolve(root, "prisma", withoutQuery);
}

async function listFiles(directory) {
  const dirents = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of dirents) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

async function main() {
  const source = databasePath();
  if (!existsSync(source)) {
    throw new Error(`Database not found at ${source}`);
  }

  const storageDir = resolveFromEnv(process.env.STORAGE_DIR, path.resolve(root, "storage"));
  const copied = [];

  await mkdir(backupDir, { recursive: true });
  await cp(source, path.join(backupDir, "tinytots.db"), { errorOnExist: false });
  copied.push(path.relative(root, source));

  if (existsSync(storageDir)) {
    for (const file of await listFiles(storageDir)) {
      const relative = path.relative(root, file);
      const target = path.join(backupDir, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await cp(file, target, { errorOnExist: false });
      copied.push(relative);
    }
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    database: path.relative(root, source),
    storageDir: path.relative(root, storageDir),
    files: copied.sort(),
  };
  await writeFile(path.join(backupDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  console.info(`Backup written to ${backupDir}`);
}

main().catch((error) => {
  console.error("[backup] failed", error);
  process.exit(1);
});
