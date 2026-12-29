import type { sessionRuleSections } from "../src/workspace/session-rules.js";
import type { PromptFileEntry } from "../src/types.js";
import type {
  BotContextSubject,
  RepoContextSubject,
  RoleContextSubject,
  SkillSourceSpec,
  StandaloneContextSubjectStack,
  TeamContextSubject,
  TeamContextSubjectStack,
  ToolSourceSpec,
} from "../src/workspace/context-subjects.js";

// 编译期负例由 npm run typecheck 实际执行：下方每条必须继续报错（@ts-expect-error 未命中即使失败）。

type RequiredText<T extends string> = T;
export type SessionSectionText = RequiredText<ReturnType<typeof sessionRuleSections>[number]["body"]>;
export type PlannedRulesText = RequiredText<Extract<PromptFileEntry, { kind: "memory" }>["rendered"]>;

// @ts-expect-error Only session rules can be supplied in memory.
const inlineRepo: PromptFileEntry = { kind: "memory", layer: "repo", label: "Repo", path: "AGENTS.md", rendered: "Rule" };

// @ts-expect-error RepoContextSubject 不包含 Bot 专有的 extraSkillPaths。
type RepoMustNotExposeBotSkills = RepoContextSubject["extraSkillPaths"];

// @ts-expect-error BotContextSubject 不包含 Team 专有的 selectedSkills。
type BotMustNotExposeTeamSkills = BotContextSubject["selectedSkills"];

// @ts-expect-error TeamContextSubject 不包含 Role 专有的 extraToolPaths。
type TeamMustNotExposeRoleTools = TeamContextSubject["extraToolPaths"];

// @ts-expect-error StandaloneContextSubjectStack 没有 team 成员。
type StandaloneMustNotExposeTeam = StandaloneContextSubjectStack["team"];

// @ts-expect-error 团队模式必须同时提供 team 与 role，不能只给 team。
const incompleteTeamStackWithoutRole: TeamContextSubjectStack = {
  mode: "team",
  repo: null,
  bot: null as unknown as BotContextSubject,
  team: null as unknown as TeamContextSubject,
};

// @ts-expect-error 团队模式不能缺少 team 与 role 成员。
const incompleteTeamStack: TeamContextSubjectStack = {
  mode: "team",
  repo: null,
  bot: null as unknown as BotContextSubject,
};

// @ts-expect-error auto 技能来源使用 roots，不存在 select 专属的 dir 字段。
type AutoSkillSourceHasNoDir = Extract<SkillSourceSpec, { mode: "auto" }>["dir"];

// @ts-expect-error select 工具来源使用 names，不存在 auto 专属的 extraPaths 字段。
type SelectToolSourceHasNoExtraPaths = Extract<ToolSourceSpec, { mode: "select" }>["extraPaths"];

// @ts-expect-error RoleContextSubject 要求 team/role 归属，不能用 RepoContextSubject 冒充。
const repoIsNotRole: RoleContextSubject = null as unknown as RepoContextSubject;

export type {
  RepoMustNotExposeBotSkills,
  BotMustNotExposeTeamSkills,
  TeamMustNotExposeRoleTools,
  StandaloneMustNotExposeTeam,
  AutoSkillSourceHasNoDir,
  SelectToolSourceHasNoExtraPaths,
};
export { incompleteTeamStackWithoutRole, incompleteTeamStack, repoIsNotRole };
