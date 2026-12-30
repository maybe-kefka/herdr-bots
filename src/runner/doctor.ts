import { runDoctor as diagnose } from "@herdr-bots/bots/runner";
import { readSessionRules } from "../workspace/session-rules.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { bindRuntime } from "../config/runtime-entries.js";
import type { HomeInput } from "../types.js";

export const runDoctor = bindRuntime((homeOpts?: HomeInput) => diagnose(homeOpts, {
  readRules: readSessionRules,
  configChecks(config) {
    try {
      const board = resolveBoardSettings({ config, env: process.env });
      const detail = `${board.host}:${board.port}${board.publicUrl ? ` (${board.publicUrl})` : ""}`;
      return [{ name: "board", ok: true, detail }];
    } catch (err) {
      return [{ name: "board", ok: false, detail: err instanceof Error ? err.message : String(err) }];
    }
  },
}));
