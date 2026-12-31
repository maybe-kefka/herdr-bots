import type { Table } from "../sqlite/schema.js";

export interface LegacyRecord { table: Table; id: string; data: object; source: string }
