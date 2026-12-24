import path from "node:path";

export const DEFAULT_DB_URL = "file:./data/local.db";

export const databaseUrl = () => process.env.DATABASE_URL?.trim() || DEFAULT_DB_URL;

// The folder of a local database file, or null for a remote or in-memory one.
export function localDataDir(): string | null {
  const url = databaseUrl();
  if (url === DEFAULT_DB_URL) return path.join(process.cwd(), "data");
  if (!url.startsWith("file:")) return null;
  const file = url.slice(5).split(/[?#]/)[0].replace(/^\/\/(?:localhost)?(?=\/)/, "").replace(/^\/(?=[A-Za-z]:)/, "");
  return !file || file.startsWith(":memory:") ? null : path.dirname(path.resolve(decodeURIComponent(file)));
}
