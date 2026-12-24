import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createClient } from "@libsql/client";

const folder = mkdtempSync(join(tmpdir(),"zero-keys-"));
const file = join(folder,"local.db");
const keyFile = join(folder,"encryption.key");
process.env.DATABASE_URL = "file:"+file;
process.env.APP_PASSWORD = "";
delete process.env.ENCRYPTION_SECRET;
const oldKey = (secret: string) => createHash("sha256").update(secret).digest();
const publicKey = oldKey("zero-friction-dev-fallback-secret-change-in-prod");

test("a key saved by an earlier version moves to a private random key", async t => {
  const { encryptSecret, decryptSecret } = await import("../src/lib/crypto");
  const before = encryptSecret("gsk-test-only",publicKey);
  const old = createClient({url:"file:"+file});
  await old.execute(`CREATE TABLE app_settings (id TEXT PRIMARY KEY, user_context TEXT NOT NULL DEFAULT '',
    active_provider TEXT NOT NULL DEFAULT 'groq', prefer_byok INTEGER NOT NULL DEFAULT 1,
    encrypted_gemini_key TEXT NOT NULL DEFAULT '', encrypted_openai_key TEXT NOT NULL DEFAULT '',
    encrypted_groq_key TEXT NOT NULL DEFAULT '', monthly_system_budget_usd REAL NOT NULL DEFAULT 2, updated_at INTEGER NOT NULL)`);
  await old.execute({sql:"INSERT INTO app_settings (id,encrypted_groq_key,updated_at) VALUES ('owner',?,1)",args:[before]});
  old.close();
  assert.ok(readFileSync(file).includes(before));

  const { ensureDbReady, getDbClient } = await import("../src/db/index");
  await ensureDbReady();
  t.after(() => getDbClient().close());
  const row = (await getDbClient().execute("SELECT * FROM app_settings")).rows[0];
  const after = String(row.encrypted_groq_key);
  assert.notEqual(after,before);
  assert.equal(decryptSecret(after,publicKey),"","the public key must no longer open it");
  assert.equal(decryptSecret(after,readFileSync(keyFile)),"gsk-test-only");
  assert.equal(decryptSecret(after),"gsk-test-only");
  assert.equal(row.encrypted_gemini_key,"");
  if (process.platform !== "win32") assert.equal(statSync(keyFile).mode & 0o777,0o600);
  assert.ok(!readFileSync(file).includes(before),"no copy may remain in unused database space");

  const { PUT } = await import("../src/app/api/settings/route");
  const { settings } = await (await PUT(new Request("http://localhost/",{method:"PUT",body:JSON.stringify({openaiApiKey:"sk-test-only"})}))).json();
  assert.deepEqual([settings.hasGroqByok,settings.hasOpenaiByok],[true,true]);
});

test("changing the configuration keeps saved keys readable", async t => {
  const { canEncrypt, decryptSecret, encryptSecret, upgradeSecret } = await import("../src/lib/crypto");
  t.after(() => { process.env.APP_PASSWORD = ""; delete process.env.ENCRYPTION_SECRET; process.env.DATABASE_URL = "file:"+file; });
  const local = encryptSecret("value");
  assert.equal(upgradeSecret(local),null);
  assert.equal(upgradeSecret("damaged"),null);

  process.env.APP_PASSWORD = "secret password";
  const byPassword = encryptSecret("value",oldKey("secret password"));
  assert.equal(decryptSecret(local),"value");
  assert.equal(decryptSecret(upgradeSecret(byPassword)!,readFileSync(keyFile)),"value");

  process.env.ENCRYPTION_SECRET = "configured later";
  assert.equal(decryptSecret(local),"value");
  assert.equal(decryptSecret(upgradeSecret(local)!,oldKey("configured later")),"value");

  // A remote database must not fall back to the public key.
  process.env.DATABASE_URL = "libsql://example.invalid";
  delete process.env.ENCRYPTION_SECRET;
  process.env.APP_PASSWORD = "";
  assert.equal(canEncrypt(),false);
  assert.throws(() => encryptSecret("value"),/ENCRYPTION_SECRET/);
  assert.equal(upgradeSecret(encryptSecret("value",publicKey)),null);
  assert.equal(decryptSecret(encryptSecret("value",publicKey)),"value");
});

test("login sessions are signed with the private key", async t => {
  const { computeSessionToken } = await import("../src/lib/auth");
  const sign = (key: string | Buffer) => createHmac("sha256",key).update("owner:pass").digest("hex");
  t.after(() => { delete process.env.ENCRYPTION_SECRET; });
  assert.equal(computeSessionToken("pass"),sign(readFileSync(keyFile)));
  assert.notEqual(computeSessionToken("pass"),sign("zero-friction-session-signing-key"));
  process.env.ENCRYPTION_SECRET = "configured";
  assert.equal(computeSessionToken("pass"),sign("configured"),"existing sessions stay valid");
});

test("a damaged key file is reported, not replaced", async () => {
  const { canEncrypt, decryptSecret, encryptSecret } = await import("../src/lib/crypto");
  const original = readFileSync(keyFile);
  const saved = encryptSecret("value");
  writeFileSync(keyFile,"short");
  assert.equal(decryptSecret(saved),"");
  assert.equal(canEncrypt(),false);
  assert.ok((await import("../src/lib/auth")).computeSessionToken("pass"),"login keeps working");
  assert.equal(readFileSync(keyFile,"utf8"),"short");
  writeFileSync(keyFile,original);
  assert.equal(decryptSecret(saved),"value");
  assert.ok(existsSync(keyFile));
});
