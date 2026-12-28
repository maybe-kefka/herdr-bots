import type {
  BotSubject,
  RepoSubject,
  RoleSubject,
  SkillSourceSpec,
  StandaloneSubjectStack,
  TeamSubject,
  TeamSubjectStack,
  ToolSourceSpec,
} from "../src/workspace/subjects.js";

// 编译期负例由 npm run typecheck 实际执行：下方每条必须继续报错（@ts-expect-error 未命中即使失败）。

// @ts-expect-error RepoSubject 不包含 Bot 专有的 extraSkillPaths。
type RepoMustNotExposeBotSkills = RepoSubject["extraSkillPaths"];

// @ts-expect-error BotSubject 不包含 Team 专有的 selectedSkills。
type BotMustNotExposeTeamSkills = BotSubject["selectedSkills"];

// @ts-expect-error TeamSubject 不包含 Role 专有的 extraToolPaths。
type TeamMustNotExposeRoleTools = TeamSubject["extraToolPaths"];

// @ts-expect-error StandaloneSubjectStack 没有 team 成员。
type StandaloneMustNotExposeTeam = StandaloneSubjectStack["team"];

// @ts-expect-error 团队模式必须同时提供 team 与 role，不能只给 team。
const incompleteTeamStackWithoutRole: TeamSubjectStack = {
  mode: "team",
  repo: null,
  bot: null as unknown as BotSubject,
  team: null as unknown as TeamSubject,
};

// @ts-expect-error 团队模式不能缺少 team 与 role 成员。
const incompleteTeamStack: TeamSubjectStack = {
  mode: "team",
  repo: null,
  bot: null as unknown as BotSubject,
};

// @ts-expect-error auto 技能来源使用 roots，不存在 select 专属的 dir 字段。
type AutoSkillSourceHasNoDir = Extract<SkillSourceSpec, { mode: "auto" }>["dir"];

// @ts-expect-error select 工具来源使用 names，不存在 auto 专属的 extraPaths 字段。
type SelectToolSourceHasNoExtraPaths = Extract<ToolSourceSpec, { mode: "select" }>["extraPaths"];

// @ts-expect-error RoleSubject 要求 team/role 归属，不能用 RepoSubject 冒充。
const repoIsNotRole: RoleSubject = null as unknown as RepoSubject;

export type {
  RepoMustNotExposeBotSkills,
  BotMustNotExposeTeamSkills,
  TeamMustNotExposeRoleTools,
  StandaloneMustNotExposeTeam,
  AutoSkillSourceHasNoDir,
  SelectToolSourceHasNoExtraPaths,
};
export { incompleteTeamStackWithoutRole, incompleteTeamStack, repoIsNotRole };
