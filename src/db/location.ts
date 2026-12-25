import path from "node:path";
import { dataDir } from "../lib/paths.mjs";

// Encoded, because a user name in the path can contain spaces, # or accents.
const fileUrl = (file: string) => "file:" + file.split(path.sep).map(encodeURIComponent).join("/");

export const databaseUrl = () => process.env.DATABASE_URL?.trim() || fileUrl(path.join(/*turbopackIgnore: true*/ dataDir(), "local.db"));

// The folder of a local database file, or null for a remote or in-memory one.
export function localDataDir(): string | null {
  const url = databaseUrl();
  if (!url.startsWith("file:")) return null;
  const file = url.slice(5).split(/[?#]/)[0].replace(/^\/\/(?:localhost)?(?=\/)/, "").replace(/^\/(?=[A-Za-z]:)/, "");
  return !file || file.startsWith(":memory:") ? null : path.dirname(path.resolve(/*turbopackIgnore: true*/ decodeURIComponent(file)));
}
