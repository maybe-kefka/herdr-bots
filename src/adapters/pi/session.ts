import { basename, dirname, relative, sep } from "node:path";
import { createPiObservability, isUuidV4, type SessionTerminal } from "@herdr-bots/bots/observability";
import { TASK_RUNS_DIR_NAME } from "../../workspace/session-dirs.js";
import { piSessionTaskId } from "./transcript.js";

export { parsePiInvocation, resolveRegisteredSessionDir } from "@herdr-bots/bots/observability";

function dedicatedDirectory(dir: string, root: string, terminal: SessionTerminal): boolean {
  if (basename(dirname(dir)) === TASK_RUNS_DIR_NAME && isUuidV4(basename(dir))) return true;
  const [prefix, team, run, role, extra] = relative(root, dir).split(sep);
  return prefix === "teams" && team === terminal.labels.team && run === terminal.labels.run && role === terminal.labels.role && !!role && !extra;
}

export const piObservability = createPiObservability((context, file) => {
  if (!("taskId" in context) || !context.taskId) return true;
  return dedicatedDirectory(file.dir, file.root, context.terminal) && piSessionTaskId(file.head) === context.taskId;
});
