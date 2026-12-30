#!/usr/bin/env node
import { runAgyHook } from "./core/agy-hook.mjs";

process.stdout.write(JSON.stringify(runAgyHook({
  decision: "herdr-bots: native ask popups through `ask_question` are blocked. Use `bots ask` so the question is tracked on the board and answered through [BOARD_REPLY].",
  schedule: "herdr-bots: native `schedule` is blocked. Use `bots exec -- <cmd>` for managed background work or `bots ask` for user decisions and follow-ups instead of CLI-native scheduling.",
  launch: "herdr-bots: launching a bare coding CLI directly through `hc run` is blocked. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` (with `--bg --async` when delegating) so workspace isolation, Harness rules and board tracking apply.",
  write: name => "herdr-bots: native artifact writes through `" + name + "` (`ArtifactMetadata`) are blocked. Use `bots artifact add <path-or-url>` to register local previews, reports or links for the board.",
})));
