export type Table = "tasks" | "items" | "artifacts" | "active_task_contexts" | "workspaces" | "delivery_queue";

export const schema = [
  `CREATE TABLE tasks (
    id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)),
    status TEXT AS (data ->> '$.status') STORED NOT NULL,
    owner_epoch INTEGER AS (data ->> '$.ownerEpoch') STORED NOT NULL,
    updated_at TEXT AS (data ->> '$.updatedAt') STORED NOT NULL
  ) STRICT;`,
  "CREATE INDEX tasks_status ON tasks(status);",
  "CREATE INDEX tasks_epoch ON tasks(owner_epoch);",
  "CREATE INDEX tasks_updated ON tasks(updated_at);",

  ...["items", "artifacts", "active_task_contexts", "workspaces"].map(name =>
    `CREATE TABLE ${name} (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))) STRICT;`),

  `CREATE TABLE delivery_queue (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
    data TEXT NOT NULL CHECK(json_valid(data)), target TEXT AS (data ->> '$.target') STORED NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued'
  ) STRICT;`,
  "CREATE INDEX delivery_pending ON delivery_queue(status,target,seq);",

  "CREATE TABLE legacy_imports (table_name TEXT, id TEXT, hash TEXT NOT NULL, PRIMARY KEY(table_name,id)) STRICT;",
  "CREATE TABLE legacy_archive (source TEXT PRIMARY KEY, hash TEXT NOT NULL, backup TEXT NOT NULL) STRICT;",
  "PRAGMA user_version = 1;",
].join("\n");

export const batchSchema = `
  CREATE TABLE delivery_batches (
    head_id TEXT PRIMARY KEY REFERENCES delivery_queue(id), digest TEXT NOT NULL,
    task_id TEXT NOT NULL, owner_epoch INTEGER NOT NULL, target TEXT NOT NULL,
    members TEXT NOT NULL CHECK(json_type(members) = 'array')
  ) STRICT;
  CREATE INDEX delivery_batch_digest ON delivery_batches(digest);
  PRAGMA user_version = 2;`;
