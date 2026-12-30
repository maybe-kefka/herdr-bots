<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

**简体中文** · [English](README.en.md)

[快速开始](#快速开始) · [工作方式](#工作方式) · [命令速查](#命令速查) · [团队与交接](#团队与异步交接) · [更多文档](#更多文档)

</div>

---

把 Agent 的指令、技能、工具权限和协作边界存成可移植的 **Bot** 与 **Team**，在任意项目用一条命令启动。`herdr-bots` 是零项目安装、零全局状态的本地 Harness：Pi 是一等公民，也支持 AGY、Codex 和自定义适配器。

## 快速开始

准备 Node.js 22.19+、[herdr-core](https://github.com/herdrdev/herdr-core)（`hc`）和已认证的编码 CLI（默认 Pi）。把完整 Skill 目录复制到项目的 `.agents/skills/herdr-bots/`，无需项目安装、项目 bin 或 `npx`。在项目根运行：

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-router --with-supervisor --with-coordinator --with-implementer --with-inspector
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
node .agents/skills/herdr-bots/scripts/bots.mjs run implementer --home . --cwd .
```

`setup` 只写 `.herdr-bots/`，保留已有 Bot、配置和宿主文件，刷新离线 Schema 与 `runtime/types/tool.d.ts`。Handler 可选 `--with-router`（独占路由，ro、`spawn=false`）、`--with-supervisor`（常驻交付、协调与审查，rw、`spawn="self"`）。其他 Bot 可选 `--with-coordinator`（单次协调，rw、`spawn="self"`）、`--with-implementer`（按范围执行，rw、`spawn=false`）、`--with-inspector`（独立检查，ro、`spawn=false`）。`spawn` 支持 `false`/`true`/`"self"`/`"global"`/白名单，本地 `bots.<ref>.spawn` 可覆盖或映射跨工作区；团队支持 `team:<name>` 子团队与环检测。`doctor` 校验规则节，成功退出 0。预览核对 `home`、`cwd`、`launch`、`mode`、`cliCommand.trust`。子会话可用 `bots`（runtime shim 前置到 `PATH`），项目 shell 用 `node .agents/skills/herdr-bots/scripts/bots.mjs`；本仓开发先 `npm run build`。

`bots resolve` 只读展示 `sessionProfile` 和计划路径 `sessionRulesPath`。`run` 时 Pi、Codex、AGY 按身份、模式与派发权限加载规则。会话内 `bots --skill` 显示适用指引，会话外或 `bots --skill --all` 显示完整手册。权限以实时策略和任期为准。

## 工作方式

- **Bot = 独立 Harness**：每个 Bot 拥有自己的 `AGENTS.md`、`skills/`、`bot.jsonc` 和权限边界；编排、契约和验收脚本属于 Team。术语见 [GLOSSARY.md](GLOSSARY.md)，任务归属、时间线与处理器归属决策见 [docs/adr/](docs/adr/)。
- **单一 `launch` 与项目信任**：`launches.<name>` 存完整启动配置；`defaults.launch`、`bots[ref].launch`、`roles[team/role].launch` 可写内联配置或名称，按 `--launch` → role → bot → default 整套命中（`--launch` 与 `--cli` 互斥，支持 `fallback`/`provider`/`model`/`thinking`）。`trustedRoots` 与 `trust` 独立控制每会话项目信任，不改全局配置；工具权限另算。
- **上下文主体（context subjects）**　`repo`/`bot`/`team`/`role` 共用 `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`（Bot 兼容 `memory.local.md`）。提示按 `session → bot → repo → team → role` 注入，shared 优先加载。技能按 `cwd < repo < bot < team < role` 去重（内建 `bots-cli` 独立）。工具顺序相同，排除 `cwd/tools`，role 自动发现，team 按名加载，同层 `*.local.*` 覆盖、重名报错，`ro` 隐藏并拒绝 `rw`。启动注入 `<available_tools>`，可用 `bots resolve` 核对。单 Bot、会话外查询与团队默认用调用目录，可传 `--cwd`。受控写限所属仓，`bots memory` 仅写 `*.local.*`。
- **托管命令**：`bots exec [--wait] -- <cmd...>` 默认后台执行慢构建/测试/服务，日志与原子元数据写入 `runtime/jobs/`；有 `hc` 时为 `kind=job` 子终端并自动 `--rm`，退出后向活跃本地 owner 发一行 `[JOB]`，`--wait` 透传退出码，`bots exec ls`/`log`/`stop` 管理任务。
- **看板**　手动运行 `bots board` 或 `bots board --bg`。本仓根目录用 `npm run board`，后台启动加 `-- --bg`，查状态用 `npm run board -- status`。`bots run` 和 `bots team run` 只接入已运行的 Board，否则静默离线。`--no-board` 或 `board: false` 跳过发现和连接。离线用 `bots inbox` 或 `bots inbox ls/show/reply` 处理征询。
- **任务页**　`bots board web` 开任务流（Task Feed），`bots board tui` 进收件箱。`#task=<id>` 看说明和 Timeline，Markdown 超三行可展开。输入框悬浮，上滚后点“回到底部”。每帖可粘贴、拖放或选取 6 个附件（单个 ≤5 MiB，合计 ≤8 MiB），可只补图。
- **处理器**　`bots task handlers --json` 按工作区列 `taskHandler`，`defaultWorkspace` 在前。必选 Handler（含 router），同名用 `--workspace` 指明来源。可借用默认工作区的 Handler，用 `--cwd` 在目标目录独立启动，跟进和重试沿用。普通终端列全部任务，Agent 默认仅列本人，`bots task ls --all` 查全部。
- **Event Flow**　仅展示[已核实](skills/herdr-bots/references/adapters.md)的本任务步骤。点头像查跨任务摘要。工作区提供文件预览（SSE 刷新、ETag 缓存）、快捷启动预检和 Team 运行树。
- **常驻 Owner**　同任务消息直达，空闲收到跨任务 `[TASK_DIGEST]` 后逐项 `bots task use <id>` 切入并获取未读正文。查看用 `bots task use`。独立征询可先 `bots task use --clear`，或用 `bots ask --no-task` 保留当前选择。异任务投递或简讯使上下文 stale，写前重选或用 `--task-id <id>` 单次指定。
- **征询**　需用户选择、决策或确认时必须用 `bots ask` 搭配 `--field` 或 `--spec`。独占 Owner 和当届运行中 Worker 继承 `$BOTS_TASK_ID`。Timeline 与收件箱共享答复，默认发给提问者。点收件箱的“查看任务”直达关联任务详情。
- **Owner 回应**　在线使用前请升级旧版 Board。接手或收到 `[TASK_FOLLOWUP]`，无需即时答复的进展用 `bots task reply --task-id <id> --message "进展"` 保持状态，阶段或最终交付用 `--result`。Worker 向启动者报阻塞，Owner 用 `--blocked` 升级。移交限当前 Owner，递增 `ownerEpoch`，有运行中 Worker 须 `--force`。
- **回执**　按 `event_id` 加 `--ack <eventId>`，默认确认本轮前确证送达项。已读或派工仍需回应，切入后默认空闲 9 秒每项至多提醒一次。查 `/api/liveness` 的 `ownerTasks`。
- **防停转**　Board 运行时，委派节点等待集（waiting set）空且持续空闲先收 `[HARNESS_NUDGE]`，再向上级发 `[STALLED]`。异常退出发 `[CRASHED]`，全组静止发 `[RUN_STALLED]`。前台 Board 退出或收到 SIGINT、SIGTERM 时恢复标签。
- **投递**　收件人忙或有草稿时，`bots reply` 和 `bots send` 可返回 `queued`。保留 `id`，等待原投递完成。出现 `unknown` 时先核实未送达再重试。Ask 保持 `delivering`，跟进沿用原 Owner，确证离线才恢复会话。
- **原生边界**　Codex 恒传 `--disable multi_agent`，Pi 排除原生 subagent 工具，AGY `PreToolUse` 拦截 `ask_question`、`schedule`、`IsDaemon` 为真的 `run_command` 与带 `ArtifactMetadata` 的写文件，改为指引 `bots ask`/`bots exec`/`bots artifact`；普通命令与写入保持原权限。

## 工作区与可选全局命令

工作区按显式 `--home` 或 `-g/--global`（互斥）、`$HERDR_BOTS_HOME`、最近祖先 `.herdr-bots/` 解析；个人工作区位于 `~/.herdr-bots/`，普通项目跳过，共享 Bot 写操作需 cwd 位于其内。

仅需项目外 `bots` 命令时安装本地 Skill 私有 npm 包（零依赖、无钩子、禁止发布）。先检查 `npm prefix -g` 下冲突文件并备份，禁止 `--force`：

```bash
npm install -g --install-links <本地 Skill 目录>
npm uninstall -g herdr-bots
```

`--install-links` 复制包，源目录移动/删除后仍可用；npm 的 `-g` 安装范围不选择工作区。启动 Bot 时 runtime shim 生成 `.herdr-bots/runtime/bin/bots` 并前置 `PATH`；linked worktree 跨 checkout 时使用 `runtime/bin-alt/<hash>/`。Windows 同时提供 `bots`、代码页无关的 `bots.cmd` 与 `herdr-bots-launcher.ps1`；请只使用受支持的入口，不要手写启动器。

## 命令速查

| 目的 | 预览 | 执行 |
| --- | --- | --- |
| 按范围执行 | `bots resolve implementer --cwd . --json` | `bots run implementer --cwd .` |
| 协调单次委托 | `bots resolve coordinator --cwd . --json` | `bots run coordinator --cwd .` |
| 创建/调用 Bot | `bots init reviewer --mode ro --spawn false` | `bots run reviewer --cwd .` |
| 配置启动 | `bots config <bot> --json` / `bots config --role <team/role>` | `bots config --edit` |
| 查看技能/工具 | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| 任务与处理器 | `bots task handlers --json` / `bots task show --task-id <id> --json` | `bots task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` / `bots task handoff <handler> --task-id <id> --workspace <source> --cwd <target>` |
| 记忆 | `bots repo path --repo .` / `bots memory path <bot>` | `bots repo write` / `bots memory write` |
| 团队 | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| 异步派发 | `bots resolve <bot> --cwd . --scope s1 --task "..." --bg --async --json` | `bots run <bot> ... --bg --async` |
| 回报/路由/回收 | `bots reply --help` / `bots send --help` / `bots close --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| 看板/提问 | `bots board status --json` | `bots board web` / `bots board tui` / `bots ask ...` / `bots inbox` |
| 制品 | `bots artifact ls --json` | `bots artifact add <path-or-url>` |
| 托管命令 | `bots exec ls --json` / `bots exec log <job-id>` | `bots exec [--wait] -- <cmd...>` / `bots exec stop <job-id>` |

`resolve` 只读。运行时 `--` 透传允许延续与常规参数，拒绝绕过信任/权限/沙箱/工具/模型/上下文/隔离的参数、NUL 字节及 `--ephemeral` 冲突；静态 `launch.args` 更严格。

## 团队与异步交接

[按需组队](skills/herdr-bots/references/choosing-a-team.md)。`--bg --async` 启动后记录 `target`、`watcher` 和 `runId`。`--reply-to <target>` 指定汇聚节点并保留 `owner`。纯投递 watcher 自动 `--rm`，显式 `--watch` 保留供 `hc read`。`delivery=blocked` 由操作者在 `--blocked-timeout` 内处理。验收后用 `bots close <target...> [--tree]` 回收。详见[团队与交付](skills/herdr-bots/references/teams.md)。

## 更多文档

- [安装与设置](skills/herdr-bots/references/install-and-setup.md)
- [编写 Bot](skills/herdr-bots/references/authoring-bots.md)
- [组队与首派](skills/herdr-bots/references/choosing-a-team.md) · [团队配置与异步交接](skills/herdr-bots/references/teams.md)
- [Board 与任务](skills/herdr-bots/references/board.md)：Task Feed/Timeline、工作区页、文件与快捷启动、轻量终端 TUI、制品沙箱与安全。
- [适配新 CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)：模块契约、权限、信任与验证。
- [Skill 总纲](skills/herdr-bots/SKILL.md) · [术语表](GLOSSARY.md) · [架构决策](docs/adr/) · [`bots --skill` 手册与范式](docs/PARADIGM.md)

## 开发

使用 `npm ci`；门禁为 `npm run typecheck`、`npm run build`、`npm test` 与 `npm run check:bundle`。构建后用 `npm run test:only` 复测，可追加 `-- test/tasks.test.ts`。测试用根 devDependencies 的 `@earendil-works/pi-ai` faux provider/model（`test/support/pi-faux-*`）做确定性离线验收，Skill 包保持零依赖。根 `package.json` 的 `bin.bots`/`scripts.bots` 指向打包产物 `skills/herdr-bots/scripts/bots.mjs`；提交前按 [AGENTS.md](AGENTS.md) 同步构建产物。评测位于 [`.benchmark/`](.benchmark/README.md)。License: MIT。