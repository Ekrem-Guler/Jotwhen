import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { localDataDir } from "@/db/location";

const ALGORITHM = "aes-256-gcm";

const derive = (secret: string) => crypto.createHash("sha256").update(secret).digest();

// A random key that only this user can read. Never replace an existing file:
// everything encrypted with it would be lost.
export function localKey(file: string): Buffer {
  mkdirSync(/*turbopackIgnore: true*/ dirname(file), { recursive: true, mode: 0o700 });
  try { writeFileSync(/*turbopackIgnore: true*/ file, crypto.randomBytes(32), { flag: "wx", mode: 0o600 }); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
  const key = readFileSync(/*turbopackIgnore: true*/ file);
  if (key.length !== 32) throw new Error("The local encryption key is damaged: " + file);
  return key;
}

const keyFile = () => {
  const dir = localDataDir();
  return dir && join(dir, "encryption.key");
};

// The key for new secrets, or null when a remote database has no private secret configured.
function currentKey(): Buffer | null {
  if (process.env.ENCRYPTION_SECRET) return derive(process.env.ENCRYPTION_SECRET);
  const file = keyFile();
  if (file) return localKey(file);
  return process.env.APP_PASSWORD ? derive(process.env.APP_PASSWORD) : null;
}

// Signs login sessions. A damaged key file must not lock the owner out.
export function sessionKey(password: string): string | Buffer {
  if (process.env.ENCRYPTION_SECRET) return process.env.ENCRYPTION_SECRET;
  try { return currentKey() ?? derive(password); } catch { return derive(password); }
}

export function canEncrypt(): boolean {
  try { return currentKey() !== null; } catch { return false; }
}

// Earlier versions used the app password, or this public text when neither
// variable was set. Keep both readable so upgrades and old backups still open.
function readableKeys(): Buffer[] {
  const keys: Buffer[] = [];
  if (process.env.ENCRYPTION_SECRET) keys.push(derive(process.env.ENCRYPTION_SECRET));
  const file = keyFile();
  if (file && existsSync(/*turbopackIgnore: true*/ file)) {
    // A damaged key file must not stop the app from opening.
    try { keys.push(localKey(file)); } catch { /* Saved keys read as missing. */ }
  }
  if (process.env.APP_PASSWORD) keys.push(derive(process.env.APP_PASSWORD));
  keys.push(derive("zero-friction-dev-fallback-secret-change-in-prod"));
  return keys;
}

// Re-encrypts a secret stored with an older key. Returns null if there is nothing to do.
export function upgradeSecret(payload: string): string | null {
  if (!payload) return null;
  const plain = decryptSecret(payload);
  const key = plain && currentKey();
  return key && !decryptSecret(payload, key) ? encryptSecret(plain, key) : null;
}

export function encryptSecret(plainText: string, key = currentKey()): string {
  const trimmed = plainText.trim();
  if (!trimmed) return "";
  if (!key) throw new Error("Set ENCRYPTION_SECRET before saving a secret.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(payload: string | null | undefined, key?: Buffer): string {
  if (!payload) return "";
  if (!key) {
    for (const candidate of readableKeys()) {
      const plain = decryptSecret(payload, candidate);
      if (plain) return plain;
    }
    return "";
  }
  const parts = payload.split(":");
  if (parts.length !== 3) return "";
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      key,
      Buffer.from(ivB64, "base64")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

export function maskApiKey(key: string | null | undefined): string {
  if (!key) return "";
  if (key.length <= 8) return "••••••••";
  return `${key.slice(0, 5)}••••••${key.slice(-4)}`;
}
