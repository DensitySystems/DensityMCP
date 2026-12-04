import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let cached: string | undefined;

export function productVersion(): string {
  if (cached) return cached;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.resolve(here, "..", "package.json");
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown };
  if (typeof parsed.version !== "string" || !/^\d+\.\d+\.\d+$/.test(parsed.version)) {
    throw new Error("package.json version must be major.minor.patch.");
  }
  cached = parsed.version;
  return cached;
}
