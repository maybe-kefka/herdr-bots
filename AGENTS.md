# herdr-bots · Agent 开发指南

仓根运行 `node skills/herdr-bots/scripts/bots.mjs <cmd>`（根 `bin.bots`/`scripts.bots` 同入口）。验收用打包 Skill，`dist/` 仅调试。见 [README.md](README.md)、[SKILL.md](skills/herdr-bots/SKILL.md)、`bots --skill`。遵循 [GLOSSARY.md](GLOSSARY.md)、[docs/adr/](docs/adr/)。

## 项目任务分配

Supervisor 对话、授权、验收（`--bg --async` 派发）；Coordinator 任 iteration leader；router 只读路由/征询/拆分任务。设计用 `designer`，咨询审查用 `matt`（rw；只读咨询时传 `--mode ro`），研究 `researcher`，评估 `evolution`，迭代 `iteration`；协作走 `bots reply`/`send`/`close`，纯 watcher `--rm`。

## 架构红线（8 条）

1. **Harness边界**：`Agent = LLM + Harness`，上下文/规则/能力按任务隔离在 `.herdr-bots/bots/<name>/`。唯一公开 Skill：`skills/herdr-bots/`；`assets/`其余（`assets/templates/`含 router/supervisor/coordinator/implementer/inspector）为内部资产
2. **Zero Global State**：工作区按 `--home` 或 `-g/--global`（互斥）→ `$HERDR_BOTS_HOME` → 最近祖先 `.herdr-bots/` 解析；`~/.herdr-bots/` 只作显式个人工作区，普通项目跳过且不静默回退；不读写 `~/.config/herdr-bots` 等全局目录；个人工作区共享 Bot 写边界限于 `~/.herdr-bots/`。Board `defaultWorkspace` 初始为宿主工作区，可配置/API/侧栏切换且只改注册关系。
3. **Zero Project Install 与可选全局命令**：宿主复制完整 Skill 并运行 `node <Skill>/scripts/bots.mjs`，无项目安装/project bin/`npx`；`setup` 幂等且只初始化 `.herdr-bots/`，保留旧入口/配置/用户文件，不改宿主 `package.json`、锁文件、`node_modules`、持久 `PATH` 或全局目录。可选全局命令为私有零依赖 npm 包（`skills/herdr-bots/package.json`：`private=true`、`bin.bots=./scripts/bots.mjs`、无钩子、禁止发布），用 `npm install -g --install-links <Skill 目录>` / `npm uninstall -g herdr-bots`，禁止 `--force`。子进程前置 `<callerHome>/.herdr-bots/runtime/bin/bots`（Windows 生成 `bots`、代码页无关 `bots.cmd` 与 `herdr-bots-launcher.ps1`）；linked worktree 用 `runtime/bin-alt/<hash>/`；`resolve` 只读。
4. **不劫持编码 CLI 全局配置**：不覆盖 `HOME`、`PI_CODING_AGENT_DIR`、`--agent-dir` 等；`launch.env` 拦截系统目录、会话身份与权限保留变量。
5. **`spawn`/`launch`**：`spawn` 支持 `false`/`true`/`"self"`/`"global"`/白名单；校验实时与 `BOTS_CURRENT_SPAWN`、`ro` 不扩权。`launch` 与信任策略：`launches.<name>` 存完整启动配置；`defaults.launch`/`bots[ref].launch`/`roles[team/role].launch` 写内联配置或名称，按 `--launch` → role → bot → default 命中。`--launch` 与 `--cli` 互斥并支持 `--fallback`/`--provider`/`--model`/`--thinking`，fallback 校验未知引用与循环。`trust` 仅设在 `defaults`/Bot/角色；Pi 用 `--approve`/`--no-approve`，AGY 为实际 cwd 授予单次信任并拒绝 `trust=never`。静态 `launch.args` 严格校验；运行时 `-- <cli-args...>` 允许延续与常规参数，拒绝绕过信任/权限/沙箱/工具/模型/上下文/会话隔离的参数及 `--ephemeral`。
6. **上下文主体与写权限边界**：四主体 `repo`/`bot`/`team`/`role` 共用四件套（`AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`；Bot 兼容 `memory.local.md`）。`src/workspace/context-subjects.ts` 以 `ContextSubject` 判别联合与 `buildContextSubjectStack` 建栈，`collectSubjectPrompts` 按 `session → bot → repo → team → role` 输出（shared 先于 local）。技能按名去重 `cwd < repo < bot < team < role`（`bots-cli` 独立）；role 自动发现 `roles/<role>/{skills,tools}/`；工具按 `repo < bot < team < role`（同层 `*.local.*` 覆盖，最终 `ro` 拒 `rw`），team 只加载点名项；`cwd` 禁扫 `cwd/tools`。单 Bot/查询默认调用目录，`--cwd` 覆盖；受控写限所属仓 `cwd`，`bots memory` 强制 `*.local.*`；启动透传 `BOTS_CURRENT_MODE`，有工具仅注 `<available_tools>`，类型在 `assets/types/tool.d.ts`。
7. **Bot 与 Team**：`bots task handlers` 按工作区列 `bot.jsonc` 的 `taskHandler`。创建必选 `--handler`（含 router），`--workspace` 定义来源，`--cwd` 指定执行目录，借用隔离终端与跨仓会话（ADR 0004）。Agent 默认只列本人任务，`bots task ls --all` 查全部。仅当前 Owner（`HC_TERMINAL_ID`）可决策，`handoff` 递增 `ownerEpoch`，有运行中 Worker 须 `--force` 确认。独占 Owner 与本任期运行中 Worker 征询继承 `$BOTS_TASK_ID`，常驻须传 `--task-id`。Worker 向启动者回报。`roles.<role>.spawn` 支持角色与 `team:<name>` 子团队检环，权限只可收窄。`teams.local/` 覆盖共享团队。
8. **Board 单实例与防停转**：顶层 `board` 配 `host`/`iface:<name>`/`port`/`publicUrl`/`defaultWorkspace`（`null` 清除；CLI/环境变量 > 配置 > 默认）。唯一 `bots-board` 以 `--no-parent --outlive-parent --no-notify --rm` detached 启动；自动看板带 `--internal-auto`，租约空闲 `BOTS_BOARD_IDLE_GRACE_MS` 后关停，但有 delivering Ask 或 `working` Task 时保持运行。`kind=board-link` 持租约开精简 TUI；`board`/`board-link` 过滤 Kanban 但参与回收；`--no-board`/`board: false` 可关闭。前台 `bots board start` 保留宿主 `kind` 并在退出/SIGINT/SIGTERM 恢复临时标签。`bots exec` 后台托管慢命令（`--wait [--timeout]`、`ls`/`log`/`stop` 归属保护，日志在 `runtime/jobs`，`hc` 下 `kind=job` 自动 `--rm` 并发单行 `[JOB]`）。防停转用 `hc` 快照/open ask 与 `bots.*` 标签恢复：等待集（含 `labels.reply_to` 流水线）空且空闲满窗口先 `[HARNESS_NUDGE]` 再 `[STALLED]`，异常退出立即 `[CRASHED]`，同 run 全员静止发去重 `[RUN_STALLED]`；定时器 unref 并随 stop 清理。原生工具边界：Codex 恒传 `--disable multi_agent`，Pi 排除 subagent 工具，AGY `PreToolUse` 拦截 `ask_question`/`schedule`/`IsDaemon` 严格为真的 `run_command`/含 `ArtifactMetadata` 的 `write_file` 与 `edit_file`，普通命令与写入不受影响。

## 源码与产物映射

| 路径 | 角色与维护规则 |
| --- | --- |
| `src/` | 唯一 TypeScript ESM 源码（`entry.ts`、`cli.ts`、`types.ts`、`commands/`、`adapters/`、`workspace/`、`config/`、`tools/`、`runner/`、`board/{shared,hc,store,server,lifecycle,tui}/`）。领域 DAG 与单文件 ≤500 行由 `test/backend-architecture.test.ts` 守护；共享路径由 `src/workspace/paths.ts` 提供。 |
| `src/board-ui/` | FSD Preact/TSX/CSS（`app/App.tsx` 远低于 500 行），独立 `tsconfig.board-ui.json`，TSX/CSS/HTML 不入 `dist/`；层序与 Tailwind 入口由 `test/board-ui-architecture.test.ts` 守护。 |
| `assets/`、`skills/herdr-bots/` | `assets/` 是随包资产唯一源（`templates/`、`session-rules.md`、`agy-hook.mjs`、`schemas/`）；`skills/herdr-bots/` 含手写 `SKILL.md`/`references/` 与 build 生成的 `scripts/**`、`scripts/assets/**`、`package.json`（生成物禁止手改）；`dist/` 为忽略的编译输出。 |

`scripts/bundle-skill.mjs` 离线打包：`bots.mjs` + `scripts/chunks/*.mjs` 按需加载；独立适配器在 `scripts/adapters/*.mjs`；前端构建到 `scripts/assets/board/`。根 `dependencies` 保持 4 项，Skill 零依赖；`scripts/clean-dist.mjs` 清理旧 `dist/`；`src/runner/launchers.ts` 只服务 runtime shim。

## 分发包一致性与改动联动

开发仓用 `npm ci`；经授权 `npm run hooks:install` 启用 `.githooks/pre-commit`（恢复用 `git config --local --unset core.hooksPath`）。`npm run check:bundle` 逐字节校验 `scripts/**` 与 `skills/herdr-bots/package.json`；改动后 `npm run build` 并暂存。

- **CLI/配置/适配器**：同步 `src/commands/`、`src/workspace/skill-manual.ts`、`SKILL.md`、`references/`、README/AGENTS；launch/config/trust 同步 `src/config/{launch,launch-env,local-config,project-trust}.ts`、`src/commands/config.ts`、`assets/schemas/config.schema.json` 及配置测试；Adapter 实现 `src/adapters/<cli>.ts` 的 `AgentAdapter`（`.herdr-bots/adapters/<cli>.local.{mjs,js}` → `<cli>.{mjs,js}` → 内置）与测试/文档；AGY 去重 `cwd` 原生规则，物化 `PreToolUse`/上下文、镜像 Skills、拆分 >20 KB 提示，Codex 恒传 `--disable multi_agent`，Pi 默认排除 subagent 工具。
- **资产/前端/Skill**：`npm run build` 确认 `scripts/assets/` 与源一致；运行 `test/skill-bundle*.test.ts`、`test/skill-package.test.ts`、`test/board-ui*.test.ts`、`test/board-*-offline-ui.test.ts`、`test/task-*-ui.test.ts` 与 `check:bundle`。
- **Skills/Tools/Board/Runner**：同步 `src/workspace/skills.ts`、`src/workspace/context-subjects.ts`、`src/tools/`、`src/board/`、`src/board-ui/`、`src/runner/`、commands/Schema/手册；运行 `test/skills-tools.test.ts`、`test/global-docs.test.ts`、`test/subject-contract.test.ts`、`test/default-cwd.test.ts`、架构护栏、`test/local-cli-e2e.test.ts`；Windows 用 `test/windows-regression.mjs`。

## 开发与验证标准

Node.js `>= 22.19`（`node:test` + TS ESM；TUI/前端依赖仅 `devDependencies`）。门禁：`npm run typecheck`、`npm run build`、`npm test`、`npm run check:bundle`。

- `test/support/isolated-env.mjs` 清理 `BOTS_*`/`HERDR_BOTS_HOME`/`HC_TERMINAL_ID`/`HC_SCOPE` 并隔离 `BOTS_BOARD_PORT`。改 runner/适配器/打包/清单文档时过 `test/local-cli-e2e.test.ts`、`test/skill-package.test.ts`、`test/windows-launchers.test.ts`、`test/global-workspace.test.ts`。
- `hc` 测试终端在 `finally` 中 `hc kill` + `hc rm`；不测真实看板的 E2E 传 `--no-board` 或隔离 `PATH`；`npm test` 串行不触碰真实 4317 看板。
- `.worktrees/`、`.scratch/` 写 `.git/info/exclude`；版本文件不含本机路径或私有服务名；`README.md` 中文、`README.en.md` 英文，CLI/代码/测试用英文。**Code is Truth**，见 [coding-standards.md](docs/agents/coding-standards.md)、[subject-contract.md](docs/agents/subject-contract.md)。

## Agent skills

- **Issue tracker**：本地 `.scratch/<feature-slug>/` Markdown，见 [issue-tracker.md](docs/agents/issue-tracker.md)。
- **Domain docs**：single-context（`GLOSSARY.md` + `docs/adr/`），见 [domain.md](docs/agents/domain.md)。