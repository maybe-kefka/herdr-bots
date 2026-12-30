import type { PromptFileEntry } from "@herdr-bots/bots/types";
import type {
  BotContextSubject,
  RepoContextSubject,
  RoleContextSubject,
  sessionRuleSections,
  SkillSourceSpec,
  StandaloneContextSubjectStack,
  TeamContextSubject,
  TeamContextSubjectStack,
  ToolSourceSpec,
} from "@herdr-bots/bots/workspace";

type RequiredText<T extends string> = T;
type Absent<T extends never> = T;
type Rejected<T extends false> = T;

type MemoryPrompt = Extract<PromptFileEntry, { kind: "memory" }>;
type AutoSkills = Extract<SkillSourceSpec, { mode: "auto" }>;
type SelectedTools = Extract<ToolSourceSpec, { mode: "select" }>;

export type SessionSectionText = RequiredText<ReturnType<typeof sessionRuleSections>[number]["body"]>;
export type PlannedRulesText = RequiredText<MemoryPrompt["rendered"]>;
export type NoInlineRepo = Absent<Extract<"repo", MemoryPrompt["layer"]>>;
export type NoRepoBotSkills = Absent<Extract<"extraSkillPaths", keyof RepoContextSubject>>;
export type NoBotTeamSkills = Absent<Extract<"selectedSkills", keyof BotContextSubject>>;
export type NoTeamRoleTools = Absent<Extract<"extraToolPaths", keyof TeamContextSubject>>;
export type NoStandaloneTeam = Absent<Extract<"team", keyof StandaloneContextSubjectStack>>;
export type NoAutoSkillDir = Absent<Extract<"dir", keyof AutoSkills>>;
export type NoSelectedToolPaths = Absent<Extract<"extraPaths", keyof SelectedTools>>;
export type NoRepoAsRole = Rejected<RepoContextSubject extends RoleContextSubject ? true : false>;
export type TeamRequiresRole = Rejected<Omit<TeamContextSubjectStack, "role"> extends TeamContextSubjectStack ? true : false>;
export type TeamRequiresTeam = Rejected<Omit<TeamContextSubjectStack, "team"> extends TeamContextSubjectStack ? true : false>;
