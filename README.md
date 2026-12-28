<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

**简体中文** · [English](README.en.md)

[快速开始](#快速开始) · [工作方式](#工作方式) · [命令速查](#命令速查) · [团队与交接](#团队与异步交接) · [更多文档](#更多文档)

</div>

---

把 Agent 的指令、技能、工具权限和协作边界存成可移植的 **Bot** 与 **Team**，在任意项目用一条命令启动。`herdr-bots` 是零项目安装、零全局状态的本地 Harness：Pi 是一等公民，也支持 AGY、Codex 和自定义适配器。

## 快速开始

准备 Node.js 22.19+、[herdr-core](https://github.com/herdrdev/herdr-core)（`hc`）和已认证的编码 CLI（默认 Pi 使用其已配置模型）。把完整 Skill 目录复制到项目的 `.agents/skills/herdr-bots/`，无需项目安装、项目 bin 或 `npx` 下载。在项目根运行：

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --home . --cwd . --json
node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .
```

`setup` 只在 `.herdr-bots/` 内初始化，保留已有 Bot、配置和宿主文件，并生成离线 Schema 与 `runtime/types/tool.d.ts`。`doctor` 应退出 0；预览应显示预期的 `home`、`cwd`、`launch`、`mode` 和 `cliCommand.trust`。启动子会话后可直接使用 `bots`（runtime shim 会把它放到 `PATH` 前置）；项目 shell 中把 `bots` 替换成 `node .agents/skills/herdr-bots/scripts/bots.mjs`。本仓开发时用 `npm run build` 重建打包入口，再用 `node skills/herdr-bots/scripts/bots.mjs` 验证。

## 工作方式

- **Bot = 独立 Harness**：每个 Bot 拥有自己的 `AGENTS.md`、`skills/`、`bot.jsonc` 和权限边界；Bot 必须能独立运行。编排、协作契约和验收脚本属于 Team。
- **单一 `launch` 与项目信任**：顶层 `launches.<name>` 存完整启动配置；`defaults.launch`、`bots[ref].launch`、`roles[team/role].launch` 可写内联配置或名称，按 `--launch <name>` → role → bot → default 整套命中，`--launch` 与 `--cli` 互斥并支持 `--fallback`/`--provider`/`--model`/`--thinking`。`trustedRoots` 与 `trust` 独立控制每会话项目信任（Pi/AGY/Codex 各用原生参数，不改全局配置），工具权限另算。
- **上下文主体与写边界**：四个 context subjects（`repo`/`bot`/`team`/`role`）共用四件套（`AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`；Bot 兼容 `memory.local.md`）。提示按 `session → bot → repo → team → role` 注入，shared 先于 local；目标项目 `cwd` 是最高事实源但只保留原生规则与 `.agents/skills/`，不扫描 `cwd/tools`。单 Bot `run`/`resolve`、会话外 `skills`/`tools` 与团队默认使用调用目录，`--cwd <dir>`（含 Bot 目录）可覆盖；-g 个人工作区与跨仓 `<peer>:<bot>` 同规则。AGY 原生读取 `AGENTS.md`，合成包补齐其余指令。受控 `.herdr-bots/` 写限定在所属仓库内，`bots memory` 仅写 `*.local.*`；跨仓会话留在调用方 `runtime/sessions/`。
- **Skills 与 Tools 能力层**：`bots skills ls/read`、`bots tools ls/show/run` 与 `bots resolve` 同源。技能按名去重 `cwd < repo < bot < team < role`（内建 `bots-cli` 独立），角色私有 `roles/<role>/skills/` 自动发现；工具按 `repo < bot < team < role` 叠加，角色 `roles/<role>/tools/` 自动发现并兼容旧 `roles.<role>.tools` 相对路径，team 只加载点名项，同层 `*.local.*` 覆盖、同层同性质重名报错，最终 `ro` 隐藏并拒绝 `rw`。启动只注入精简 `<available_tools>` 索引，完整 Schema 按需 `bots tools show`；离线类型在 `runtime/types/tool.d.ts`。
- **托管命令**：`bots exec [--wait] -- <cmd...>` 默认后台执行慢构建/测试/服务，日志与原子元数据写入 `runtime/jobs/`（0700/0600）；有 `hc` 时为 `kind=job` 子终端并自动 `--rm`，退出后向活跃本地 owner 发一行 `[JOB]`，`--wait` 透传退出码与日志摘要，`bots exec ls`/`log`/`stop` 查看或按归属优雅停止。
- **Board 单实例与防停转**：`bots board` 提供本地 Web UI 与交流板并在租约空闲后关停；顶层 run 自动启用。防停转以 `hc` 快照、open ask 与 `bots.inbox_seq`/`progress_seq`/`nudged_seq`/`stalled_seq`/`state`/`run_stalled_sig` 标签恢复：等待集（活跃子代理/自有 `kind=job`/自有 open ask/指向它的 `reply_to` 流水线）空且空闲满窗口先发 `[HARNESS_NUDGE]`，仍静默给 owner 发 `[STALLED]`，异常退出立即 `[CRASHED]`，同 run 全员静止发去重 `[RUN_STALLED]`；`--no-board` 仅关集中监测。`bots ask` 返回结构化表单直达链接（`--file` 支持 2 MiB 文本/代码与 32 MiB 图片灯箱），`bots inbox` 提供轻量终端收件箱（`bots inbox ls/show/reply` 可脚本化），`bots artifact` 托管制品到沙箱路由。Web UI 的 `文件` 视图逐级浏览与预览，按展开目录 SSE 租约刷新（批次/overflow/降级状态）、ETag/304 缓存与展开恢复、内存预览热更新、虚拟滚动键盘树与右键菜单；目标栏和目录/根入口共用预览弹窗，启动后同视图打开交互终端抽屉。
- **协作原语**：`bots reply` 封装 `[RESULT]`/`[BLOCKED]` 回报并校验 `reply_to`/`owner` 与活跃目标；`bots send` 在协作边界内按地址、角色、scope 或名称路由 Pipeline/Mesh 消息与 `[HANDOFF]`；`bots close` 在护栏保护下自底向上回收终端。序列号与状态写入 `bots.inbox_seq`/`bots.progress_seq`/`bots.state` 标签，`--reply-to <target>` 配合 `--bg` 指定汇聚节点，纯投递 watcher 自动 `--rm` 消失。

## 工作区与可选全局命令

工作区按显式 `--home <dir>` 或 `-g/--global`（互斥）、`$HERDR_BOTS_HOME`、最近祖先 `.herdr-bots/` 顺序解析；普通项目跳过个人工作区。个人工作区位于 `~/.herdr-bots/`，用 `-g` 或 `--global` 显式选择，共享 Bot 写操作需 cwd 位于其内。

仅在需要项目外 `bots` 命令时安装本地 Skill 私有 npm 包（无依赖、无安装钩子、禁止发布）。先检查 `npm prefix -g` 下的 `bots`/`bots.cmd`/`bots.ps1` 与包目录并备份冲突，绝不使用 `--force`：

```bash
npm install -g --install-links <本地 Skill 目录>
npm uninstall -g herdr-bots
```

`--install-links` 复制包，源目录移动/删除后仍可用；npm 的 `-g` 安装范围不选择工作区。启动 Bot 时 runtime shim 生成 `.herdr-bots/runtime/bin/bots` 并前置 `PATH`；linked worktree 跨 checkout 时使用 `runtime/bin-alt/<hash>/`。Windows 同时提供 `bots`、代码页无关的 `bots.cmd` 与 `herdr-bots-launcher.ps1`；请只使用受支持的入口，不要手写启动器。

## 命令速查

| 目的 | 预览 | 执行 |
| --- | --- | --- |
| 长期对话 | `bots resolve console --cwd . --json` | `bots run console --cwd .` |
| 推进单个项目 | `bots resolve coordinator --cwd . --json` | `bots run coordinator --cwd .` |
| 创建/调用 Bot | `bots init reviewer --mode ro --spawn forbidden` | `bots run reviewer --cwd .` |
| 配置启动 | `bots config <bot> --json` / `bots config --role <team/role>` | `bots config --edit` |
| 查看技能/工具 | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| 记忆 | `bots repo path --repo .` / `bots memory path <bot>` | `bots repo write` / `bots memory write` |
| 团队 | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| 异步派发 | `bots resolve <bot> --cwd . --scope s1 --task "..." --bg --async --json` | `bots run <bot> ... --bg --async` |
| 回报/路由/回收 | `bots reply --help` / `bots send --help` / `bots close --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| 看板/提问 | `bots board status --json` | `bots ask ...` / `bots inbox` / `bots board --bg` |
| 制品 | `bots artifact ls --json` | `bots artifact add <path-or-url>` |
| 托管命令 | `bots exec ls --json` / `bots exec log <job-id> --tail 20` | `bots exec [--wait] -- <cmd...>` / `bots exec stop <job-id>` |
| 追加原生参数 | `bots resolve console --cwd . -- --continue` | `bots run console --cwd . -- --continue` |

`resolve` 始终只读。运行时 `--` 透传允许会话延续与常规参数，拒绝绕过信任、权限、沙箱、工具、模型、上下文或会话隔离的参数、NUL 字节及 `--ephemeral` 与延续的组合；静态 `launch.args` 校验更严格。

## 团队与异步交接

[按需组队](skills/herdr-bots/references/choosing-a-team.md)：小任务保持单写者，独立结果或未决问题再加只读角色。团队声明 `roles`、`leader`、`spawn`、`skills` 和 `tools`，权限只可收窄；`--all` 一次校验全部角色，`--role <role>` 核对单个角色。

带 `--bg --async --task/--brief` 的预览与启动返回 `target`、`watcher` 及实际 `runId`；`--reply-to <target>` 配合 `--bg` 指定 Pipeline/Fan-out 汇聚节点且保持 `owner` 归属。纯投递 watcher（无 `--watch`）自动 `--rm` 消失，失败 `[DISPATCH]` 通知携带单行 `reason=` 并指向原目标；显式 `--watch` 保留 watcher 供 `hc read`。收到通知后按 ID 核对目标与回执；`delivery=blocked` 时由操作者在原终端处理提示，watcher 会在 `--blocked-timeout` 内恢复空闲后投递。子级用 `bots reply` 回报、用 `bots send` 在同一 run 内路由或返工，验收后用 `bots close <target...> [--tree]` 回收自有终端。详见[团队与交付](skills/herdr-bots/references/teams.md)。

## 更多文档

- [安装与设置](skills/herdr-bots/references/install-and-setup.md)：工作区、`config.local.jsonc`、启动/fallback/信任与可选全局命令。
- [编写 Bot](skills/herdr-bots/references/authoring-bots.md)：清单、上下文与技能过滤、Skills/Tools、跨仓调用与记忆。
- [组队与首派](skills/herdr-bots/references/choosing-a-team.md) · [团队配置与异步交接](skills/herdr-bots/references/teams.md)
- [Kanban 与交流板](skills/herdr-bots/references/board.md)：Web UI、轻量终端 TUI、交互终端/摘要、制品沙箱与安全。
- [适配新 CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)：模块契约、权限、信任与验证。
- [Skill 总纲](skills/herdr-bots/SKILL.md) · [`bots --skill` 手册与范式](docs/PARADIGM.md)

## 开发

使用 `npm ci` 安装锁定依赖；`npm run typecheck`、`npm run build`、`npm test` 与 `npm run check:bundle` 为常规门禁。测试通过根 devDependencies 的 `@earendil-works/pi-ai` faux provider/model（`test/support/pi-faux-*`）驱动确定性、零网络、零 token 消耗的隔离系统验收，Skill 包保持零依赖。根 `package.json` 的 `bin.bots`/`scripts.bots` 指向打包产物 `skills/herdr-bots/scripts/bots.mjs`；提交前按 [AGENTS.md](AGENTS.md) 同步构建产物与暂存文件。评测与实验位于 [`.benchmark/`](.benchmark/README.md)。License: MIT。
