import { channel } from "node:diagnostics_channel";

const COLLAB_SQL_CHANNEL = "herdr-bots:collab:sql";

const sqlChannel = channel(COLLAB_SQL_CHANNEL);

// Minimal test-only tracing seam: publishes constant SQL templates without parameters.
export function traceSql(operation: string, sql: string): void {
  if (sqlChannel.hasSubscribers) sqlChannel.publish({ operation, sql });
}
