import { inheritedTaskId } from "@herdr-bots/collab/task-service";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";

// Offline CLI binding stays independent of Board discovery, server and TUI.
export function offlineTaskId(
  home: string,
  env: NodeJS.ProcessEnv = process.env,
  mode: "command" | "standalone" = "command",
): string | undefined {
  return inheritedTaskId(home, env, taskActorInputFromEnv(env), mode);
}
