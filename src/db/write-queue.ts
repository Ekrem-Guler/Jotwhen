import type { Client, InStatement, Transaction } from "@libsql/client";

// Shared across bundles and dev reloads: every client in this process writes to the same file.
const shared = globalThis as { zeronoteWrites?: Promise<void> };

function nextTurn(): Promise<() => void> {
  const previous = shared.zeronoteWrites ?? Promise.resolve();
  let release!: () => void;
  shared.zeronoteWrites = new Promise<void>(resolve => { release = resolve; });
  return previous.then(() => release);
}

async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const release = await nextTurn();
  try { return await run(); } finally { release(); }
}

const isRead = (statement: InStatement | string) =>
  /^\s*(?:select|explain)\b/i.test(typeof statement === "string" ? statement : statement.sql);

// SQLite allows one writer at a time. A transaction stays open across several
// awaits, so a write from another request would fail with SQLITE_BUSY. A busy
// timeout cannot help: it blocks the thread the open transaction needs to finish.
// Inside a transaction callback use only `tx`; an outside write would wait forever.
export function queueWrites(client: Client): Client {
  const execute = client.execute.bind(client) as (statement: InStatement | string, args?: unknown) => ReturnType<Client["execute"]>;
  const batch = client.batch.bind(client);
  const migrate = client.migrate.bind(client);
  const executeMultiple = client.executeMultiple.bind(client);
  const transaction = client.transaction.bind(client) as (mode?: "write" | "read" | "deferred") => Promise<Transaction>;

  client.execute = ((statement: InStatement | string, args?: unknown) =>
    isRead(statement) ? execute(statement, args) : inTurn(() => execute(statement, args))) as Client["execute"];
  client.batch = (statements, mode) => inTurn(() => batch(statements, mode));
  client.migrate = statements => inTurn(() => migrate(statements));
  client.executeMultiple = sql => inTurn(() => executeMultiple(sql));
  client.transaction = (async (mode?: "write" | "read" | "deferred") => {
    const release = await nextTurn();
    try {
      const tx = await transaction(mode);
      const commit = tx.commit.bind(tx);
      const rollback = tx.rollback.bind(tx);
      const close = tx.close.bind(tx);
      // A failed commit leaves the transaction open until it is rolled back.
      tx.commit = async () => { await commit(); release(); };
      tx.rollback = async () => { try { await rollback(); } finally { release(); } };
      tx.close = () => { try { close(); } finally { release(); } };
      return tx;
    } catch (error) {
      release();
      throw error;
    }
  }) as Client["transaction"];
  return client;
}
