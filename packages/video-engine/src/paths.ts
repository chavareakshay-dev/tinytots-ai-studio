import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Resolves STORAGE_DIR the same way the web app does: relative paths are
 * anchored at the workspace root, not at the worker's current directory.
 */
export function resolveStorageDir(configured: string, startDir = process.cwd()): string {
  if (path.isAbsolute(configured)) return path.normalize(configured);

  let directory = startDir;
  for (let depth = 0; depth < 8; depth += 1) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8")) as {
        workspaces?: unknown;
      };
      if (manifest.workspaces) return path.resolve(directory, configured);
    } catch {
      // Keep walking; not every parent directory has a package.json.
    }
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }

  return path.resolve(startDir, configured);
}

/** Resolves a database-relative media path inside the storage root. */
export function resolveMediaPath(storageDir: string, relativePath: string): string {
  const root = path.resolve(storageDir);
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error("Media path escaped the configured storage root.");
  }
  return resolved;
}
