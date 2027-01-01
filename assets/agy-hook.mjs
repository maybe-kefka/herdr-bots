#!/usr/bin/env node
import { runAgyHook } from "./core/agy-hook.mjs";

process.stdout.write(JSON.stringify(runAgyHook({
  decision: "herdr-bots: native ask popups through `ask_question` are blocked. Use `board ask` so the question is tracked on the board and answered through [BOARD_REPLY].",
  schedule: "herdr-bots: native `schedule` is blocked. Use `bots exec -- <cmd>` for managed background work or `board ask` for user decisions and follow-ups instead of CLI-native scheduling.",
  shell: name => "herdr-bots: native `" + name + "` is blocked. Use the MCP tools `bots_exec`, `bots_exec_manage` or `herdr_cli` for managed commands, job control and orchestration instead.",
  write: name => "herdr-bots: native artifact writes through `" + name + "` (`ArtifactMetadata`) are blocked. Use `board artifact add <path-or-url>` to register local previews, reports or links for the board.",
})));
