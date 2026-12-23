import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { eq, asc } from "drizzle-orm";
import * as schema from "./schema";
import { queueWrites } from "./write-queue";
import { databaseUrl, DEFAULT_DB_URL } from "./location";
import { upgradeSecret } from "@/lib/crypto";

function resolveDbUrl(): string {
  const url = databaseUrl();
  if (url === DEFAULT_DB_URL) {
    const dataDir = path.join(process.cwd(), "data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  }
  return url;
}

let clientSingleton: Client | null = null;
let dbSingleton: LibSQLDatabase<typeof schema> | null = null;
let initPromise: Promise<void> | null = null;

export function getDbClient(): Client {
  if (!clientSingleton) {
    const url = resolveDbUrl();
    const client = createClient({
      url,
      authToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    });
    clientSingleton = url.startsWith("file:") ? queueWrites(client) : client;
  }
  return clientSingleton;
}

export function getDb(): LibSQLDatabase<typeof schema> {
  if (!dbSingleton) {
    dbSingleton = drizzle(getDbClient(), { schema });
  }
  return dbSingleton;
}

// Move API keys saved by earlier versions, or restored from an old database
// copy, to the current encryption key.
async function upgradeStoredKeys(settings: typeof schema.appSettings.$inferSelect, db: LibSQLDatabase<typeof schema>, client: Client) {
  const upgraded: Partial<typeof schema.appSettings.$inferInsert> = {};
  for (const column of ["encryptedGeminiKey", "encryptedOpenaiKey", "encryptedHfKey", "encryptedGroqKey"] as const) {
    const next = upgradeSecret(settings[column]);
    if (next) upgraded[column] = next;
  }
  if (!Object.keys(upgraded).length) return;
  await db.update(schema.appSettings).set(upgraded).where(eq(schema.appSettings.id, settings.id));
  // SQLite leaves the replaced text in unused space until the file is rewritten.
  if (databaseUrl().startsWith("file:")) await client.execute("VACUUM").catch(() => {});
}

const DEFAULT_SPACES: Array<typeof schema.spaces.$inferInsert> = [
  {
    id: "tasks",
    userId: "owner",
    name: "Tasks",
    kind: "tasks",
    description:
      "Action items, to-dos, meetings, reminders, and concrete next steps.",
    icon: "check-square",
    position: 0,
    isSystem: true,
    createdAt: Date.now(),
  },
  {
    id: "resources",
    userId: "owner",
    name: "Tools & Resources",
    kind: "resources",
    description:
      "Software tools, SaaS products, libraries, links, concepts, and research references.",
    icon: "wrench",
    position: 1,
    isSystem: true,
    createdAt: Date.now(),
  },
  {
    id: "ideas",
    userId: "owner",
    name: "Ideas",
    kind: "ideas",
    description:
      "Product ideas, brainstorming notes, strategies, and freeform thoughts.",
    icon: "lightbulb",
    position: 2,
    isSystem: true,
    createdAt: Date.now(),
  },
];

export async function ensureDbReady(): Promise<LibSQLDatabase<typeof schema>> {
  const db = getDb();
  if (!initPromise) {
    initPromise = (async () => {
      const client = getDbClient();
      await client.executeMultiple(`
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL DEFAULT 'owner',
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          color TEXT NOT NULL DEFAULT 'emerald',
          position INTEGER NOT NULL DEFAULT 0,
          is_default INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sprints (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL DEFAULT 'owner',
          project_id TEXT NOT NULL DEFAULT 'default',
          name TEXT NOT NULL,
          goal TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'active',
          starts_at INTEGER NOT NULL,
          ends_at INTEGER NOT NULL,
          completed_at INTEGER,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS spaces (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL DEFAULT 'owner',
          name TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'custom',
          description TEXT NOT NULL DEFAULT '',
          icon TEXT NOT NULL DEFAULT 'folder',
          position INTEGER NOT NULL DEFAULT 0,
          is_system INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL DEFAULT 'owner',
          project_id TEXT NOT NULL DEFAULT 'default',
          parent_id TEXT,
          space_id TEXT NOT NULL,
          raw_text TEXT NOT NULL,
          input_type TEXT NOT NULL DEFAULT 'text',
          status TEXT NOT NULL DEFAULT 'processing',
          title TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL DEFAULT '',
          metadata_json TEXT NOT NULL DEFAULT '{}',
          suggested_space TEXT,
          provider_used TEXT NOT NULL DEFAULT 'gemini',
          used_byok INTEGER NOT NULL DEFAULT 0,
          input_tokens INTEGER NOT NULL DEFAULT 0,
          output_tokens INTEGER NOT NULL DEFAULT 0,
          cost_usd REAL NOT NULL DEFAULT 0,
          remind_at INTEGER,
          reminded_at INTEGER,
          board_stage TEXT NOT NULL DEFAULT 'todo',
          sprint_id TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_notes_space_created
          ON notes (space_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS notion_connection (
          id TEXT PRIMARY KEY, secret TEXT NOT NULL, destination TEXT NOT NULL,
          kind TEXT NOT NULL, title_key TEXT NOT NULL, name TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS notion_exports (
          note_id TEXT PRIMARY KEY, batch TEXT NOT NULL, url TEXT, started_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS notion_batch ON notion_exports(batch);
        CREATE TABLE IF NOT EXISTS saved_reviews (
          id TEXT PRIMARY KEY, project_id TEXT NOT NULL, source_ids TEXT NOT NULL,
          question TEXT NOT NULL, answer TEXT NOT NULL, created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS reviews_by_project ON saved_reviews(project_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS note_trash (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, payload TEXT NOT NULL, deleted_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS workspace_revision (id INTEGER PRIMARY KEY, version INTEGER NOT NULL);
        INSERT OR IGNORE INTO workspace_revision VALUES (1, 0);

        CREATE TABLE IF NOT EXISTS app_settings (
          id TEXT PRIMARY KEY,
          user_context TEXT NOT NULL DEFAULT '',
          active_provider TEXT NOT NULL DEFAULT 'gemini',
          ai_language TEXT NOT NULL DEFAULT 'auto',
          prefer_byok INTEGER NOT NULL DEFAULT 1,
          encrypted_gemini_key TEXT NOT NULL DEFAULT '',
          encrypted_openai_key TEXT NOT NULL DEFAULT '',
          encrypted_hf_key TEXT NOT NULL DEFAULT '',
          hf_model TEXT NOT NULL DEFAULT 'meta-llama/Llama-3.1-8B-Instruct',
          encrypted_groq_key TEXT NOT NULL DEFAULT '',
          groq_model TEXT NOT NULL DEFAULT 'qwen/qwen3.8-27b',
          monthly_system_budget_usd REAL NOT NULL DEFAULT 2.0,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS entity_cache (
          normalized_key TEXT PRIMARY KEY,
          research_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);

      // Safe migration for existing local.db without project_id / parent_id
      try {
        await client.execute(
          `ALTER TABLE notes ADD COLUMN project_id TEXT NOT NULL DEFAULT 'default'`
        );
      } catch {
        // Column already exists
      }
      try {
        await client.execute(`ALTER TABLE notes ADD COLUMN parent_id TEXT`);
      } catch {
        // Column already exists
      }
      try {
        await client.execute(
          `ALTER TABLE app_settings ADD COLUMN encrypted_hf_key TEXT NOT NULL DEFAULT ''`
        );
      } catch {
        // Column already exists
      }
      try {
        await client.execute(
          `ALTER TABLE app_settings ADD COLUMN hf_model TEXT NOT NULL DEFAULT 'Qwen/Qwen2.5-7B-Instruct'`
        );
      } catch {
        // Column already exists
      }
      try {
        await client.execute(
          `ALTER TABLE app_settings ADD COLUMN ai_language TEXT NOT NULL DEFAULT 'auto'`
        );
      } catch {
        // Column already exists
      }
      try {
        await client.execute(`ALTER TABLE notes ADD COLUMN remind_at INTEGER`);
      } catch {
        // Column already exists
      }
      try {
        await client.execute(`ALTER TABLE notes ADD COLUMN reminded_at INTEGER`);
      } catch {
        // Column already exists
      }
      try {
        await client.execute(
          `ALTER TABLE notes ADD COLUMN board_stage TEXT NOT NULL DEFAULT 'todo'`
        );
      } catch {
        // Column already exists
      }
      try {
        await client.execute(`ALTER TABLE notes ADD COLUMN sprint_id TEXT`);
      } catch {
        // Column already exists
      }
      try {
        await client.execute(
          `ALTER TABLE app_settings ADD COLUMN encrypted_groq_key TEXT NOT NULL DEFAULT ''`
        );
      } catch {
        // Column already exists
      }
      try {
        await client.execute(
          `ALTER TABLE app_settings ADD COLUMN groq_model TEXT NOT NULL DEFAULT 'qwen/qwen3.8-27b'`
        );
      } catch {
        // Column already exists
      }
      const columns = await client.execute("PRAGMA table_info(app_settings)");
      if (!columns.rows.some(row => row.name === "mcp_hidden_projects"))
        await client.execute("ALTER TABLE app_settings ADD COLUMN mcp_hidden_projects TEXT NOT NULL DEFAULT '[]'");
      if (!columns.rows.some(row => row.name === "engine"))
        await client.execute("ALTER TABLE app_settings ADD COLUMN engine TEXT NOT NULL DEFAULT 'api'");
      await client.execute(
        `CREATE INDEX IF NOT EXISTS idx_notes_project_created ON notes (project_id, created_at DESC)`
      );
      await client.execute(
        `CREATE INDEX IF NOT EXISTS idx_notes_parent_created ON notes (parent_id, created_at ASC)`
      );

      const existingProjects = await db
        .select()
        .from(schema.projects)
        .orderBy(asc(schema.projects.position));

      if (existingProjects.length === 0) {
        await db
          .insert(schema.projects)
          .values({
            id: "default",
            userId: "owner",
            name: "General",
            description: "Daily ideas, quick tasks, and general tool research.",
            color: "emerald",
            position: 0,
            isDefault: true,
            createdAt: Date.now(),
          })
          .onConflictDoNothing();
      } else {
        // Migrate legacy Turkish default labels to English seamlessly
        await client.executeMultiple(`
          UPDATE projects SET name = 'General', description = 'Daily ideas, quick tasks, and general tool research.' WHERE id = 'default' AND name = 'Genel Alan';
          UPDATE spaces SET name = 'Tasks', description = 'Action items, to-dos, meetings, reminders, and concrete next steps.' WHERE id = 'tasks' AND name = 'Yapılacaklar';
          UPDATE spaces SET name = 'Tools & Resources', description = 'Software tools, SaaS products, libraries, links, concepts, and research references.' WHERE id = 'resources' AND name = 'Araçlar & Kaynaklar';
          UPDATE spaces SET name = 'Ideas', description = 'Product ideas, brainstorming notes, strategies, and freeform thoughts.' WHERE id = 'ideas' AND name = 'Fikirler';
        `);
      }

      await client.executeMultiple(`
        CREATE TABLE IF NOT EXISTS ai_usage (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL, model TEXT NOT NULL,
          used_byok INTEGER NOT NULL, input_tokens INTEGER NOT NULL,
          output_tokens INTEGER NOT NULL, cost_usd REAL NOT NULL, created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS usage_created ON ai_usage(created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS notes_created ON notes(created_at DESC);
        CREATE INDEX IF NOT EXISTS notes_due ON notes(remind_at) WHERE reminded_at IS NULL;
        CREATE TABLE IF NOT EXISTS migrations_done (name TEXT PRIMARY KEY);
        INSERT OR IGNORE INTO ai_usage
          SELECT 'legacy:' || id, 'Legacy', provider_used, used_byok, input_tokens,
            output_tokens, cost_usd, created_at FROM notes
          WHERE NOT EXISTS (SELECT 1 FROM migrations_done WHERE name='usage')
            AND provider_used NOT IN ('raw-only','local-fallback','pending');
        INSERT OR IGNORE INTO migrations_done VALUES ('usage');
        CREATE TABLE IF NOT EXISTS note_changes (id TEXT PRIMARY KEY, version INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS changes_version ON note_changes(version);
      `);

      for (const table of ["notes", "ai_usage", "projects", "spaces", "app_settings"]) {
        for (const event of ["INSERT", "UPDATE", "DELETE"]) {
          // Replace the original counter-only triggers once, keeping their version sequence.
          if (table === "notes") {
            await client.execute(`CREATE TRIGGER IF NOT EXISTS track_notes_${event}
              AFTER ${event} ON notes BEGIN
                UPDATE workspace_revision SET version = version + 1 WHERE id = 1;
                INSERT INTO note_changes VALUES (${event === "DELETE" ? "OLD" : "NEW"}.id,
                  (SELECT version FROM workspace_revision WHERE id = 1))
                ON CONFLICT(id) DO UPDATE SET version = excluded.version;
              END`);
            await client.execute(`DROP TRIGGER IF EXISTS revision_notes_${event}`);
            continue;
          }
          await client.execute(`CREATE TRIGGER IF NOT EXISTS revision_${table}_${event}
            AFTER ${event} ON ${table} BEGIN
              UPDATE workspace_revision SET version = version + 1 WHERE id = 1;
            END`);
        }
      }

      const existingSpaces = await db
        .select()
        .from(schema.spaces)
        .orderBy(asc(schema.spaces.position));

      if (existingSpaces.length === 0) {
        const now = Date.now();
        for (const sp of DEFAULT_SPACES) {
          await db
            .insert(schema.spaces)
            .values({ ...sp, createdAt: now })
            .onConflictDoNothing();
        }
      }

      const existingSettings = await db
        .select()
        .from(schema.appSettings)
        .where(eq(schema.appSettings.id, "owner"));

      if (existingSettings.length === 0) {
        const defaultBudget = Number(
          process.env.MONTHLY_SYSTEM_BUDGET_USD || "2.0"
        );
        await db
          .insert(schema.appSettings)
          .values({
            id: "owner",
            userContext: "",
            activeProvider: "gemini",
            preferByok: true,
            encryptedGeminiKey: "",
            encryptedOpenaiKey: "",
            monthlySystemBudgetUsd:
              Number.isFinite(defaultBudget) && defaultBudget > 0
                ? defaultBudget
                : 2.0,
            updatedAt: Date.now(),
          })
          .onConflictDoNothing();
      } else {
        // Older keys stay readable, so a failure here can wait for the next start.
        await upgradeStoredKeys(existingSettings[0], db, client).catch(() =>
          console.error("Saved API keys were not re-encrypted. Check data/encryption.key."));
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  return db;
}
