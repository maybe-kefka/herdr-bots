import { opendirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SessionContext, SessionLookup, SessionObservability, SessionTerminal } from "../../types.js";
import { isUuidV4 } from "../../types/observability.js";
import { commandBase, launchCommand } from "../shared/launch.js";
import { emptyTranscript } from "../../types/transcript.js";
import { isSessionContinuationArg } from "../../config/passthrough.js";
import { parseAgySteps } from "./parse.js";

function matchTerminal({ launcherEntry, argv, labels, createdMs, status }: SessionTerminal): boolean {
  if (status?.app && !/^(agy|antigravity(-cli)?)$/i.test(status.app)) return false;
  const launchId = labels["bots.launch_id"];
  if (labels.kind !== "agent" || labels["bots.cli"] !== "agy" || !isUuidV4(launchId)) return false;
  if (!labels["bots.home"] || !createdMs || !Number.isSafeInteger(createdMs) || createdMs < 0) return false;
  const [command, ...args] = launchCommand(argv, { AGY_HOOK_LAUNCH_ID: launchId, HERDR_BOTS_HOME: labels["bots.home"] }, launcherEntry);
  return /^agy(?:\.exe|\.cmd)?$/.test(commandBase(command)) &&
    !args.some(arg => isSessionContinuationArg("agy", arg));
}

function binding({ terminal, workspace, root }: SessionContext) {
  if (!matchTerminal(terminal) || terminal.labels["bots.home"] !== workspace) return null;
  const dir = join(workspace, ".herdr-bots", "runtime", "agy-sessions", terminal.labels["bots.launch_id"]);
  try {
    if (realpathSync(dir) !== dir) return null;
    const claims = opendirSync(dir);
    try {
      const claim = claims.readSync();
      if (!claim?.isDirectory() || !isUuidV4(claim.name) || claims.readSync()) return null;
      const brain = root ?? join(homedir(), ".gemini", "antigravity-cli", "brain");
      const path = join(brain, claim.name, ".system_generated", "logs", "transcript.jsonl");
      return { path, root: brain, conversationId: claim.name };
    } finally {
      claims.closeSync();
    }
  } catch {
    return null;
  }
}

function validHead(head: string, terminal: SessionTerminal): boolean {
  try {
    const first = JSON.parse(head.split("\n", 1)[0]);
    // AGY timestamps have second precision. A resident can receive its first input long after launch.
    return first?.type === "USER_INPUT" && first.step_index === 0 && typeof first.created_at === "string" &&
      terminal.createdMs !== null && Date.parse(first.created_at) >= Math.floor(terminal.createdMs / 1000) * 1000;
  } catch {
    return false;
  }
}

function locateSession(input: SessionLookup) {
  const session = binding(input);
  if (!session) return null;
  const { root, path } = session;
  const file = input.readHead(root, path);
  if (!file || !validHead(file.head, input.terminal)) return null;
  return { root, path, identity: file.identity };
}

export const agyObservability: SessionObservability = {
  matchTerminal,
  locateSession,
  parseSession(input) {
    const session = binding(input);
    const { file, terminal } = input;
    if (!session || session.root !== file.root || session.path !== file.path || !validHead(file.head, terminal)) {
      return emptyTranscript({ cli: "agy" });
    }
    return parseAgySteps(input, session.conversationId);
  },
};
