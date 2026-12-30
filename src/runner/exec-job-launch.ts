import { startJob as start } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export type { StartJobOptions } from "@herdr-bots/bots/runner";
export const startJob = bindRuntime(start);
