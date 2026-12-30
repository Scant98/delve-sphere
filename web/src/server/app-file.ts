import { readFileSync } from "node:fs";
import path from "node:path";

export interface AppFile { version: string; file: string; bytes: number; sha256: string }
/** The Android app that came with this release (deploy/vps/package.sh). Null where there is none, such as a developer's computer. */
export function androidApp(): AppFile | null {
  try { return JSON.parse(readFileSync(path.join(process.cwd(), "public/downloads/app.json"), "utf8")) as AppFile; } catch { return null; }
}
