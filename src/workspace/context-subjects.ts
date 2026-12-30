import { collectSubjectPrompts as coreCollectSubjectPrompts } from "@herdr-bots/bots/workspace";
import { bindRuntime } from "../config/runtime-entries.js";

export const collectSubjectPrompts = bindRuntime(coreCollectSubjectPrompts);

export {
  assertNever, inspectContextSubjectDir, buildContextSubjectStack, skillSourceSpec,
  toolSourceSpec,
} from "@herdr-bots/bots/workspace";
export type {
  ContextSubjectKind, ContextSubjectInstructions, ContextSubjectBase, RepoContextSubject,
  BotContextSubject, TeamContextSubject, RoleContextSubject, ContextSubject,
  StandaloneContextSubjectStack, TeamContextSubjectStack, ContextSubjectStack,
  AutoSkillSourceSpec, SelectSkillSourceSpec, SkillSourceSpec, AutoToolSourceSpec,
  SelectToolSourceSpec, ToolSourceSpec, InspectContextSubjectDirOptions,
  ContextSubjectDirInspection, BuildContextSubjectStackOptions,
} from "@herdr-bots/bots/workspace";
