import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { ensureDbReady } from "@/db";
import { localDataDir } from "@/db/location";
import { aiUsage, notes, projects, reviews, spaces, sprints } from "@/db/schema";

/** Everything Restore can read. Settings, keys and Trash stay out. */
export async function backupData() {
  const db = await ensureDbReady();
  const [projectRows, spaceRows, noteRows, legacySprints, savedReviews, usageHistory] = await db.batch([
    db.select().from(projects), db.select().from(spaces),
    db.select().from(notes), db.select().from(sprints), db.select().from(reviews), db.select().from(aiUsage),
  ]);
  return { version: 2, exportedAt: new Date().toISOString(), projects: projectRows,
    spaces: spaceRows, notes: noteRows, legacySprints, savedReviews, usageHistory };
}

// The daily copy. The choice is kept in backup.json next to the notes, because
// a folder belongs to one computer. `id` is in the file names, so two computers
// can share a folder without replacing or clearing away each other's copies.
type Choice = { id: string; folder: string | null; lastAt?: number; day?: string; hash?: string; error?: string };
const KEEP = 14;
const SUBFOLDER = "Jotwhen backups";
const configFile = () => {
  const dir = localDataDir();
  return dir && path.join(/*turbopackIgnore: true*/ dir, "backup.json");
};

function read(file: string): Choice | null {
  try { return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")); } catch { return null; }
}
function replace(file: string, text: string) {
  const part = `${file}.${randomBytes(3).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ part, text, { mode: 0o600 });
    fs.renameSync(/*turbopackIgnore: true*/ part, file);
  } catch (error) {
    fs.rmSync(/*turbopackIgnore: true*/ part, { force: true });
    throw error;
  }
}
const isFolder = (folder: string) => fs.statSync(/*turbopackIgnore: true*/ folder, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Folders that other programs already copy off this computer, then Documents. */
export function backupPlaces(home = homedir(), env: Record<string, string | undefined> = process.env, platform: string = process.platform) {
  const join = (...parts: string[]) => path.join(/*turbopackIgnore: true*/ home, ...parts);
  const found: [string, string][] = [
    ["OneDrive", env.OneDrive || join("OneDrive")],
    ["Dropbox", join("Dropbox")],
    ["Google Drive", join("Google Drive")],
  ];
  if (platform === "win32") found.push(["Google Drive", "G:\\My Drive"]);
  if (platform === "darwin") {
    found.push(["iCloud Drive", join("Library", "Mobile Documents", "com~apple~CloudDocs")]);
    let mounted: string[] = [];
    try { mounted = fs.readdirSync(/*turbopackIgnore: true*/ join("Library", "CloudStorage")); } catch {}
    for (const name of mounted) {
      const folder = join("Library", "CloudStorage", name);
      if (name.startsWith("GoogleDrive")) found.push(["Google Drive", path.join(/*turbopackIgnore: true*/ folder, "My Drive")]);
      else if (/^(Dropbox|OneDrive)/.test(name)) found.push([name.startsWith("D") ? "Dropbox" : "OneDrive", folder]);
    }
  }
  found.push(["Documents, on this computer only", join("Documents")]);
  const seen = new Set<string>();
  return found.filter(([name, folder]) => !seen.has(name) && isFolder(folder) && seen.add(name))
    .map(([name, folder]) => ({ name, folder: path.join(/*turbopackIgnore: true*/ folder, SUBFOLDER) }));
}

export function backupStatus() {
  const file = configFile();
  if (!file) return { available: false as const };
  const choice = read(file);
  return { available: true as const, asked: !!choice, folder: choice?.folder ?? null, lastAt: choice?.lastAt ?? null,
    error: choice?.error ?? null, places: backupPlaces() };
}

function reason(error: unknown) {
  const { code, message } = error as NodeJS.ErrnoException;
  if (code === "ENOENT" || code === "ENOTDIR") return "The folder is not there. Is the drive connected?";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") return "Jotwhen may not write to this folder.";
  if (code === "ENOSPC") return "The disk is full.";
  return message;
}

/** Writes today's copy. Returns false when nothing changed since the last one. */
async function writeCopy(choice: Choice, now: number) {
  const folder = choice.folder!;
  // Only the last folder is made. Creating the whole path would hide a missing drive.
  if (!isFolder(folder)) fs.mkdirSync(/*turbopackIgnore: true*/ folder, { mode: 0o700 });
  const data = await backupData();
  const hash = createHash("sha256").update(JSON.stringify({ ...data, exportedAt: "" })).digest("hex");
  const mine = () => fs.readdirSync(/*turbopackIgnore: true*/ folder)
    .filter(name => name.startsWith(`jotwhen-${choice.id}-`) && /-\d{4}-\d\d-\d\d\.json$/.test(name)).sort();
  if (hash === choice.hash && mine().length) return false;
  const day = new Date(now).toLocaleDateString("sv-SE");
  replace(path.join(/*turbopackIgnore: true*/ folder, `jotwhen-${choice.id}-${day}.json`), JSON.stringify(data));
  for (const old of mine().slice(0, -KEEP)) fs.rmSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ folder, old), { force: true });
  choice.hash = hash;
  return true;
}

/** Turns the daily copy on, writing the first one at once, or off with null. */
export async function setBackupFolder(folder: string | null, now = Date.now()) {
  const file = configFile();
  if (!file) throw new Error("Daily copies need notes that are kept on this computer.");
  const id = read(file)?.id ?? randomBytes(3).toString("hex");
  const choice: Choice = { id, folder: null };
  if (folder !== null) {
    if (!path.isAbsolute(folder)) throw new Error("Write the full path of the folder.");
    choice.folder = path.normalize(folder);
    try { await writeCopy(choice, now); } catch (error) { throw new Error(reason(error)); }
    choice.lastAt = now;
    choice.day = new Date(now).toLocaleDateString("sv-SE");
  }
  await ensureDbReady();
  replace(file, JSON.stringify(choice) + "\n");
}

/** Called often. Does the work once a day, and tries again after a failure. */
export async function dailyBackup(now = Date.now()) {
  const file = configFile();
  const choice = file ? read(file) : null;
  const day = new Date(now).toLocaleDateString("sv-SE");
  if (!file || !choice?.folder || choice.day === day) return;
  try {
    await writeCopy(choice, now);
    choice.lastAt = now;
    choice.day = day;
    delete choice.error;
  } catch (error) { choice.error = reason(error); }
  // Someone may have changed the folder meanwhile. Their choice wins.
  if (read(file)?.folder === choice.folder) replace(file, JSON.stringify(choice) + "\n");
}
