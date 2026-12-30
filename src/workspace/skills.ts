import { resolveSkills as coreResolveSkills, resolveSkillsFromStack as coreResolveSkillsFromStack } from "@herdr-bots/bots/workspace";
import { bindRuntime } from "../config/runtime-entries.js";

export const resolveSkills = bindRuntime(coreResolveSkills);
export const resolveSkillsFromStack = bindRuntime(coreResolveSkillsFromStack);

export {
  readSkillFile, discoverSkillsFromPaths,
  parseSkillFrontmatter, hasSkillFile,
} from "@herdr-bots/bots/workspace";
export type { ResolvedSkills, SkillReadResult, ResolveSkillsFromStackOptions, SkillEntry, SkillSource } from "@herdr-bots/bots/workspace";
