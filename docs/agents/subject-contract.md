# Context Subject Contract（上下文主体契约与组合启动规范）

本文件定义 `herdr-bots` 四大受控**上下文主体（Context Subject）**的目录契约、严格类型建模与启动组合层级。实现以 `packages/bots/src/workspace/context-subjects.ts` 及相关测试护栏为唯一事实源（Code is Truth）。

## 1. 四件套目录契约

每个受控上下文主体共享同一套目录结构，各自独立维护自身规则、技能与工具：

```text
<context-subject-dir>/
├── AGENTS.md          # 共享规则（tracked，可选）
├── AGENTS.local.md    # 本机覆盖 / 私有记忆（gitignored，可选；bot 兼容旧 memory.local.md）
├── skills/            # 自管理技能目录（<name>/SKILL.md，可选）
└── tools/             # 自管理受控工具目录（*.ts/*.js/*.mjs，同层 *.local.* 覆盖共享，可选）
```

## 2. 完整加载层级：外部边界 + 四大上下文主体

注意区分 **`cwd`（目标工作目录自身）** 与 **`repo`（`.herdr-bots/repos/<repo>/` 内的目标仓本地记忆）**：前者是目标仓随代码维护的原生上下文，后者是位于 `.herdr-bots/` 内部、穿透 git worktree 的外部仓库记忆与私有扩展（仅在跨仓或显式 `--repo` 时启用；`cwd` 位于当前工作区内时默认跳过）。

| 层级 | 物理路径 | 角色定位 | Prompts（指令） | Skills（技能） | Tools（工具） |
| --- | --- | --- | --- | --- | --- |
| **0. Harness 底座** | 随包 `assets/` | 运行时固定底座 | `session-rules.md`（必选） | 内置 `bots-cli`（受 `includeBotsSkill` 控制） | — |
| **1. `cwd`（工作目录原生）** | `<cwd>/` | 目标仓最高事实源（非受控主体） | CLI 原生加载（AGY 去重） | `cwd/.agents/skills/`（受 `inheritCwdContext` / `skills.cwd` 控制） | **禁止**（不执行外部目录代码） |
| **2. `repo`（上下文主体）** | `.herdr-bots/repos/<repo>/` | `.herdr-bots/` 内对应目标仓的本机记忆与私有扩展 | `AGENTS.md` + `AGENTS.local.md` | 自动扫描（受 `skills.repo` 过滤） | 自动扫描（受 `tools.repo` 过滤） |
| **3. `bot`（上下文主体）** | `.herdr-bots/bots/<name>/` | 个体人格、默认权限与基础能力 | `AGENTS.md` + `AGENTS.local.md` | 自动扫描 + `bot.jsonc.skills`（受 `skills.bot` 过滤） | 自动扫描 + `bot.jsonc.tools`（受 `tools.bot` 过滤） |
| **4. `team`（上下文主体）** | `.herdr-bots/teams/<team>/` | 多角色协作协议与队内共享池 | `AGENTS.md` + `AGENTS.local.md` | 队内按角色点名（`roles.<role>.skills`） | 队内按角色点名（`roles.<role>.tools`） |
| **5. `role`（上下文主体）** | `.herdr-bots/teams/<team>/roles/<role>/` | 岗位专有职责与能力（与 Bot 对称） | `AGENTS.md` + `AGENTS.local.md` | 自动扫描 `roles/<role>/skills/` | 自动扫描 `roles/<role>/tools/`（兼容相对路径） |

## 3. 严格类型建模（最小 Base + 判别联合）

在 `packages/bots/src/workspace/context-subjects.ts` 中通过最小公共基类与判别联合表达四类上下文主体及主体栈，使非法组合和跨主体属性访问在编译期直接报错：

- **`ContextSubjectBase`（最小基类）**：仅保留四类上下文主体全部具备的物理四件套（`id`、`dir`、`instructions: { shared, local }`、`skillsDir`、`toolsDir`）。
- **`ContextSubject = RepoContextSubject | BotContextSubject | TeamContextSubject | RoleContextSubject`**：按 `kind` 区分变体，各自仅持有本上下文主体合法的专有字段：
  - `RepoContextSubject`：`contextEnabled`、`skillFilter`、`toolFilter`
  - `BotContextSubject`：`contextEnabled`、`extraSkillPaths`、`extraToolPaths`、`skillFilter`、`toolFilter`
  - `TeamContextSubject`：`selectedSkills`、`selectedTools`
  - `RoleContextSubject`：`team`、`role`、`extraToolPaths`
- **`ContextSubjectStack = StandaloneContextSubjectStack | TeamContextSubjectStack`**：按 `mode: "standalone" | "team"` 区分单 Bot 与团队启动，编译期消除“有 `role` 无 `team`”等非法组合。
- **通道来源**：`SkillSourceSpec` 与 `ToolSourceSpec` 均按 `mode: "auto" | "select"` 拆为判别联合，配合 `switch` + `never` 穷尽检查分发。

## 4. 组合启动五阶段

1. **身份解析与权限单调收窄**：解析上下文主体链（单 Bot `[repo?, bot]`；团队 `[repo?, bot, team, role]`）；`mode` 与 `spawn` 只可沿 `bot → role → CLI/env` 收窄，`launch` 按 `--launch → role → bot → defaults` 整套命中。
2. **统一探测与构栈**：`inspectContextSubjectDir()` 统一完成四件套探测与受控路径/symlink 边界校验，`buildContextSubjectStack()` 构造 `ContextSubjectStack`。
3. **三通道合并与覆盖顺序**：
   - **Prompts**：CLI 原生加载 `cwd` 规则；Harness 按 `session → bot → repo → team → role` 顺序追加（同主体先 `shared` 后 `local`）。
   - **Skills**：按 `cwd < repo < bot < team < role` 合并，按 `name` 去重且高优先级覆盖低优先级（内置 `bots-cli` 独立保留）。
   - **Tools**：按 `repo < bot < team < role` 合并（同层 `*.local.*` 覆盖非 local，同层同性质重名报错），最后统一执行 `ro` 门禁隐藏并拒绝一切 `rw` 工具。
4. **Adapter 投影**：将 CLI 无关的组合结果按 `pi` / `codex` / `agy` 各自能力投影，不劫持编码 CLI 全局配置。
5. **运行时同源**：启动透传会话环境变量。纯编排将仅有 `bots` 的 `runtime/bin-core/` 置于 `PATH` 首位，保留可信入口 `runtime/bin/bots`。任务会话前置包含 `bots` 与 `board` 的 `runtime/bin/`。跨 linked worktree 使用 `runtime/bin-alt/<hash>/`。会话内 `bots skills` / `bots tools` 复用同一 `buildContextSubjectStack()`，与启动视图保持一致。
