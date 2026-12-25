import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/**
 * The folder for notes and keys when DATABASE_URL is not set.
 * A project folder that already holds notes keeps them. Everyone else gets a
 * folder outside the program, so updating or deleting Jotwhen never touches notes.
 * @param {{ cwd?: string, env?: Record<string, string | undefined>, platform?: string, home?: string }} [options]
 */
export function dataDir({ cwd = process.cwd(), env = process.env, platform = process.platform, home = homedir() } = {}) {
  if (env.JOTWHEN_DATA) return resolve(/*turbopackIgnore: true*/ cwd, env.JOTWHEN_DATA);
  const project = join(/*turbopackIgnore: true*/ cwd, "data");
  if (["local.db", "encryption.key"].some(name => existsSync(/*turbopackIgnore: true*/ join(/*turbopackIgnore: true*/ project, name)))) return project;
  if (platform === "win32") return join(/*turbopackIgnore: true*/ env.LOCALAPPDATA || join(home, "AppData", "Local"), "Jotwhen");
  if (platform === "darwin") return join(/*turbopackIgnore: true*/ home, "Library", "Application Support", "Jotwhen");
  return join(/*turbopackIgnore: true*/ env.XDG_DATA_HOME || join(home, ".local", "share"), "jotwhen");
}
