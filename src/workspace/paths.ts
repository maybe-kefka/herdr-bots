import { resolveBotsPaths as coreResolveBotsPaths, sessionRulesPath as coreSessionRulesPath } from "@herdr-bots/bots/workspace";
import { bindRuntime } from "../config/runtime-entries.js";

export const resolveBotsPaths = bindRuntime(coreResolveBotsPaths);
export const sessionRulesPath = bindRuntime(coreSessionRulesPath);

export { PACKAGE_ROOT, runtimeEntries } from "../config/runtime-entries.js";
export { TASK_RUNS_DIR_NAME } from "./session-dirs.js";
export {
  HERDR_BOTS_DIR_NAME, expandTilde, normalizeHomePath, isBotsHomeCandidate,
  isSamePath, canonicalWorkspacePath, isPersonalWorkspace, personalWorkspaceMetaDir, isInsidePath,
  findAncestorBotsHome, findHomeDir, resolveHomeDir,
  assertSafeAgentCwd,
} from "@herdr-bots/bots/workspace";
