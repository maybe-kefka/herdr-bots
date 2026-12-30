<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

**简体中文** · [English](README.en.md)

[快速开始](#快速开始) · [工作方式](#工作方式) · [命令速查](#命令速查) · [团队与交接](#团队与异步交接) · [更多文档](#更多文档)

</div>

---

把 Agent 的指令、技能、工具权限和协作边界存成可移植的 **Bot** 与 **Team**，在任意项目用一条命令启动。`herdr-bots` 是零项目安装、零全局状态的本地 Harness：Pi 是一等公民，也支持 AGY、Codex 和自定义适配器。

## 快速开始

检查 Node.js 22.19+、[herdr-core](https://github.com/herdrdev/herdr-core)（`hc`）和已认证的编码 CLI（默认 Pi）。把[完整 Skill](skills/herdr-bots/) 复制至项目的 `.agents/skills/herdr-bots/`。[安装引导](skills/herdr-bots/SKILL.md) 分别征询是否成对注册 `npm run bots` 和 `npm run board`、全局安装 `bots`、初始化工作区。每项均可跳过。

默认不安装全局命令，日常直接用 Node 运行 Skill 内的双脚本，无需项目依赖。在项目根任选一条初始化命令，第二条含 Board 处理器。

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-implementer
```

```sh
node .agents/skills/herdr-bots/scripts/board.mjs setup --home . --with-implementer --with-router --with-supervisor
```

先审阅工作区适配器和工具，再检查环境、预览启动。

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
```

`setup` 只写 `.herdr-bots/`，保留已有 Bot、配置和宿主文件，刷新离线 Schema 与 `runtime/types/tool.d.ts`。`board setup` 可加 `--with-router`（独占路由，ro、`spawn=false`）、`--with-supervisor`（常驻交付、协调与审查，rw、`spawn="self"`）。两入口均支持 `--with-coordinator`（单次协调，rw、`spawn="self"`）、`--with-implementer`（按范围执行，rw、`spawn=false`）、`--with-inspector`（独立检查，ro、`spawn=false`）。可用 `board init router --template router` 单建 Handler。下文以 `bots`、`board` 简写上述 Node 入口。

`bots resolve` 预览 `sessionProfile` 和计划路径 `sessionRulesPath`。会话内 `bots --skill` 显示适用指引，会话外或 `bots --skill --all` 显示完整手册。权限以实时策略和任期为准。

## 工作方式

- **Bot = 独立 Harness**：每个 Bot 拥有自己的 `AGENTS.md`、`skills/`、`bot.jsonc` 和权限边界；编排、契约和验收脚本属于 Team。术语见 [GLOSSARY.md](GLOSSARY.md)，任务归属、时间线与处理器归属决策见 [docs/adr/](docs/adr/)。
- **单一 `launch` 与项目信任**：`launches.<name>` 存完整启动配置；`defaults.launch`、`bots[ref].launch`、`roles[team/role].launch` 可写内联配置或名称，按 `--launch` → role → bot → default 整套命中（`--launch` 与 `--cli` 互斥，支持 `fallback`/`provider`/`model`/`thinking`）。`trustedRoots` 与 `trust` 独立控制每会话项目信任，不改全局配置；工具权限另算。
- **上下文主体（context subjects）**　`repo`/`bot`/`team`/`role` 共用 `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`（Bot 兼容 `memory.local.md`）。提示按 `session → bot → repo → team → role` 注入，shared 优先加载。技能按 `cwd < repo < bot < team < role` 去重（内建 `bots-cli` 独立）。工具顺序相同，排除 `cwd/tools`，role 自动发现，team 按名加载，同层 `*.local.*` 覆盖、重名报错，`ro` 隐藏并拒绝 `rw`。启动注入 `<available_tools>`，可用 `bots resolve` 核对。单 Bot、会话外查询与团队默认用调用目录，可传 `--cwd`。受控写限所属仓，`bots memory` 仅写 `*.local.*`。
- **托管命令**：`bots exec [--wait] -- <cmd...>` 默认后台执行慢构建/测试/服务，日志与原子元数据写入 `runtime/jobs/`；有 `hc` 时为 `kind=job` 子终端并自动 `--rm`，退出后向活跃本地 owner 发一行 `[JOB]`，`--wait` 透传退出码，`bots exec ls`/`log`/`stop` 管理任务。
- **看板**　`bots run` 和 `bots team run` 仅注入 `bots` 和 `bots-cli`。任务 Owner 与绑定 Worker 另有 `board` 和 `board-cli`。`board` 协作命令访问已运行的 Board，离线读写 `.herdr-bots/runtime/board/`。仅看板协作命令用 `--no-board`、`board: false` 或 `BOTS_NO_BOARD=1` 跳过发现与连接。断线先核实写入。用 `board --bg` 启动，纯 API/SSE 用 `board start --api-only`。
- **任务派发**　Owner 用 `board task run <bot>` 或 `board task team <team>`，Worker 用 `board reply` 向启动者回报。验收后用 `board close` 回收终端。
- **任务页**　`board web` 开任务流（Task Feed），`board tui` 进收件箱。`#task=<id>` 看说明和 Timeline，Markdown 超三行可展开。每帖可粘贴、拖放或选取 6 个附件（单个 ≤5 MiB，合计 ≤8 MiB），可只补图。
- **处理器**　`board task handlers --json` 按工作区列 `taskHandler`，`defaultWorkspace` 在前。必选 Handler（含 router），同名用 `--workspace` 指明来源。`--cwd` 指定执行目录，跟进和重试沿用。常驻 Handler 按名称、来源和目录复用，借用时同样适用。发布和移交用 `--target-terminal-id` 选在线实例或 `--start-new` 新开。普通终端列全部任务，Agent 默认仅列本人，`board task ls --all` 查全部。
- **Event Flow**　仅展示[已核实](skills/herdr-bots/references/adapters.md)的本任务步骤。点头像查跨任务摘要。工作区提供文件预览（SSE 刷新、ETag 缓存）、快捷启动预检和 Team 运行树。
- **常驻 Owner**　同任务消息直达，空闲收到跨任务 `[TASK_DIGEST]` 后逐项 `board task use <id>` 切入并获取未读正文。查看用 `board task use`。独立征询可先 `board task use --clear`，或用 `board ask --no-task` 保留当前选择。异任务投递或简讯使上下文 stale，写前重选或用 `--task-id <id>` 单次指定。
- **征询**　需用户选择、决策或确认时必须用 `board ask` 搭配 `--field` 或 `--spec`。独占 Owner 和当届运行中 Worker 继承 `$BOTS_TASK_ID`。Timeline 与收件箱共享答复，默认发给提问者。点收件箱的“查看任务”直达关联任务详情。
- **Owner 回应**　接手或收到 `[TASK_FOLLOWUP]`，无需即时答复的进展用 `board task reply --task-id <id> --message "进展"` 保持状态，阶段或最终交付用 `--result`。Owner 用 `--blocked` 升级。移交限当前 Owner，递增 `ownerEpoch`，有运行中 Worker 须 `--force`。
- **回执**　按 `event_id` 加 `--ack <eventId>`，默认确认本轮前确证送达项。已读或派工仍需回应，切入后默认空闲 9 秒每项至多提醒一次。查 `/api/liveness` 的 `ownerTasks`。
- **防停转**　Board 运行时，委派节点等待集（waiting set）空且持续空闲先收 `[HARNESS_NUDGE]`，再向上级发 `[STALLED]`。异常退出发 `[CRASHED]`，全组静止发 `[RUN_STALLED]`。前台 Board 退出或收到 SIGINT、SIGTERM 时恢复标签。
- **投递**　收件人忙或有草稿时，`bots reply` 和 `bots send` 可返回 `queued`。保留 `id`，等待原投递完成。出现 `unknown` 时先核实未送达再重试。Ask 保持 `delivering`，跟进沿用原 Owner，确证离线才恢复会话。
- **原生边界**　Codex 恒传 `--disable multi_agent`，Pi 排除原生 subagent 工具，AGY `PreToolUse` 拦截 `ask_question`、`schedule`、`IsDaemon` 为真的 `run_command` 与带 `ArtifactMetadata` 的写文件。

## 工作区与可选全局命令

工作区按显式 `--home` 或 `-g/--global`（互斥）、`$HERDR_BOTS_HOME`、最近祖先 `.herdr-bots/` 解析；个人工作区位于 `~/.herdr-bots/`，普通项目跳过，共享 Bot 写操作需 cwd 位于其内。

可选全局包仅提供 `bots`（私有、零依赖、无钩子）。先检查 `npm prefix -g` 下的冲突并备份，禁止 `--force`。

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

卸载用 `npm uninstall -g herdr-bots`。[升级](skills/herdr-bots/references/install-and-setup.md#upgrades)时另行更新已选装的全局副本，新会话加载新规则，运行中的 Board 需择时重启。

`--install-links` 复制包，npm `-g` 不选择工作区。纯会话 `PATH` 首项 `runtime/bin-core/` 仅含 `bots`，保留可信 `runtime/bin/bots`。任务会话前置 `runtime/bin/` 双命令。跨 linked worktree 用 `runtime/bin-alt/<hash>/`。Windows 提供代码页无关的 `bots.cmd` 和 `herdr-bots-launcher.ps1`，不要手写启动器。

## 命令速查

| 目的 | 预览 | 执行 |
| --- | --- | --- |
| 按范围执行 | `bots resolve implementer --cwd . --json` | `bots run implementer --cwd .` |
| 协调单次委托 | `bots resolve coordinator --cwd . --json` | `bots run coordinator --cwd .` |
| 创建 Bot | `bots init --help` | `bots init reviewer --mode ro --spawn false` |
| 配置启动 | `bots config <bot> --json` / `bots config --role <team/role>` | `bots config --edit` |
| 查看技能/工具 | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| 任务与处理器 | `board task handlers --json` / `board task show --task-id <id> --json` | `board task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` / `board task handoff <handler> --task-id <id> --workspace <source> --cwd <target>` |
| 记忆 | `bots repo path --repo .` / `bots memory path <bot>` | `bots repo write` / `bots memory write` |
| 团队 | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| 异步派发 | `bots resolve <bot> --cwd . --scope s1 --task "..." --bg --async --json` | `bots run <bot> ... --bg --async` |
| 回报/路由/回收 | `bots reply --help` / `bots send --help` / `bots close --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| 看板/提问 | `board status --json` | `board web` / `board tui` / `board ask ...` / `board inbox` |
| 制品 | `board artifact ls --json` | `board artifact add <path-or-url>` |
| 托管命令 | `bots exec ls --json` / `bots exec log <job-id>` | `bots exec [--wait] -- <cmd...>` / `bots exec stop <job-id>` |

`resolve` 只读。运行时 `--` 透传允许延续与常规参数，拒绝绕过信任/权限/沙箱/工具/模型/上下文/隔离的参数、NUL 字节及 `--ephemeral` 冲突；静态 `launch.args` 更严格。

## 团队与异步交接

[按需组队](skills/herdr-bots/references/choosing-a-team.md)。`--bg --async` 启动后记录 `target`、`watcher` 和 `runId`。`--reply-to <target>` 指定汇聚节点并保留 `owner`。纯投递 watcher 自动 `--rm`，显式 `--watch` 保留供 `hc read`。`delivery=blocked` 由操作者在 `--blocked-timeout` 内处理。验收后用 `bots close <target...> [--tree]` 回收。见[团队与交付](skills/herdr-bots/references/teams.md)。

## 更多文档

- [安装与设置](skills/herdr-bots/references/install-and-setup.md)
- [编写 Bot](skills/herdr-bots/references/authoring-bots.md)
- [组队与首派](skills/herdr-bots/references/choosing-a-team.md) · [团队配置与异步交接](skills/herdr-bots/references/teams.md)
- [Board 与任务](skills/herdr-bots/references/board.md)：Task Feed/Timeline、工作区页、文件与快捷启动、轻量终端 TUI、制品沙箱与安全。
- [适配新 CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)：模块契约、权限、信任与验证。
- [Skill 总纲](skills/herdr-bots/SKILL.md) · [术语表](GLOSSARY.md) · [架构决策](docs/adr/) · [`bots --skill` 手册与范式](docs/PARADIGM.md)

## 开发

用 `npm ci` 安装开发依赖，依次运行 `npm run typecheck`、`npm run build`、`npm test`、`npm run check:bundle`。构建后可用 `npm run test:only -- test/monorepo-bots-cli.test.ts` 复测。

`packages/cli` 和 `packages/board` 分别基于 `packages/bots` 构建，仓根用 `npm run bots` 和 `npm run board`。离线验收用 `@earendil-works/pi-ai` 的 faux 模型，见 `test/support/pi-faux-*`。按 [AGENTS.md](AGENTS.md) 同步产物。[评测](.benchmark/README.md) · MIT。