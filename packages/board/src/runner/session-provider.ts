import { dirname, relative, sep } from "node:path";
import {
  emptyTranscript, firstPiUserMessage, isUuidV4,
  type SessionContext, type SessionHead, type SessionObservability, type SessionTerminal,
} from "@herdr-bots/bots/observability";
import { createSessionProvider as create } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

const TASK_ENVELOPE = /^\[TASK\]\s+(?:scope=[^|]+\|\s*)?task_id=([\w.-]+)(?=\s*\||$)/;

function dedicatedDirectory(file: SessionHead, { labels }: SessionTerminal): boolean {
  const parts = relative(file.root, dirname(file.path)).split(sep);
  if (labels.team || labels.run || (parts[0] === "teams" && parts.length >= 4)) {
    return parts.length === 4 && parts[0] === "teams" && parts[1] === labels.team &&
      parts[2] === labels.run && parts[3] === labels.role;
  }
  return parts.at(-2) === "task-runs" && isUuidV4(parts.at(-1));
}

function matchesPiTask(context: SessionContext, file: SessionHead): boolean {
  if (!("taskId" in context) || !context.taskId) return true;
  if (!dedicatedDirectory(file, context.terminal)) return false;
  try {
    const text = firstPiUserMessage(file.head)?.trimStart() ?? "";
    const explicit = TASK_ENVELOPE.exec(text);
    if (explicit) return explicit[1] === context.taskId;
    // A role launched by `bots run --role` receives a scoped delegation, without a Board binding.
    // Only an independently verified team descendant may use this form in its exact run directory.
    if (!("taskMember" in context && context.taskMember === true) || context.terminal.labels.task) return false;
    if (!/^\[TASK\]\s+\S/.test(text) || /(?:^|\s|\|)task_id\s*=/.test(text)) return false;
    const scope = /^\[TASK\]\s+scope=([^|]+)\|/.exec(text)?.[1].trim();
    return (scope ?? "") === (context.terminal.labels.scope ?? "");
  } catch { return false; }
}

// Keep the registry's launcher binding and check the same evidence again after the file is reopened.
function withPiTaskChecks(observer: SessionObservability): SessionObservability {
  return {
    ...observer,
    locateSession(input) {
      return observer.locateSession({
        ...input,
        readHead(root, path) {
          const file = input.readHead(root, path);
          return file && matchesPiTask(input, file) ? file : null;
        },
      });
    },
    parseSession(input) {
      return matchesPiTask(input, input.file) ? observer.parseSession(input) : emptyTranscript({ cli: "pi" });
    },
  };
}

export function createSessionProvider(roots?: Readonly<Record<string, string>>) {
  const provider = create(roots, (cli, observer) => cli === "pi" ? withPiTaskChecks(observer) : observer);
  return { resolve: bindRuntime(provider.resolve) };
}
