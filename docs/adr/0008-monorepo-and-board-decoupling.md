# 将编排与看板拆成六个仓内包，按需运行 Board

脚本调用 Bot 时只需要工作区、启动和终端协作。把任务存储、服务发现和界面一起带入会扩大依赖图，也让普通会话收到用不到的任务指令。我们决定让编排库和命令行独立运行，由 Board 负责完整的人机协作，用户仍可复制一份自包含 Skill 离线使用。

## 谁可以依赖谁

原生 `npm workspaces` 管理六个私有包。表中省略 `@herdr-bots/` 前缀，依赖栏仅列直接仓内依赖。

| 包 | 依赖 | 负责的能力 |
| --- | --- | --- |
| `hc` | 无 | Node 下的终端命令、RPC、attach、投递、回执与回收。调用方提供投递进程入口并解释业务标签。 |
| `protocol` | 无 | 浏览器可用的 Task、Handler、Ask、Artifact、Timeline、工作区与终端数据契约、校验和纯函数。文件、进程、密钥和 Markdown 渲染留给消费方。 |
| `bots` | `hc`，按需引用 `protocol` 类型 | 工作区、配置、上下文主体、技能、工具、适配器、按需会话读取器、启动与终端协作。公开通用启动扩展点。 |
| `cli` | `bots`、`hc`，按需引用 `protocol` 类型 | 纯编排命令、手册与内部投递、环境启动入口。 |
| `board-ui` | `protocol` | Preact、终端与 Markdown 展示，构建离线 Web 资产。 |
| `board` | `bots`、`hc`、`protocol`，构建时消费 `board-ui` | Task、Ask、Inbox、Artifact 全部用例与存储，命令、被动客户端、HTTP/SSE、单实例服务、会话与存活检查、快捷启动、预览和交互式 TUI。 |

`cli` 和 `board` 平级消费 `bots`，禁止相互静态或动态导入。六包使浏览器契约、Node 传输、命令解析与库消费能分别验证。代价是需要维护显式导出、构建顺序和两份入口的定位契约。

## 启动与协作

纯 `bots` 会话只注入 `bots` shim、基础规则和 `bots-cli`。`resolve` 只预览。`run`、`team run`、`reply`、`send`、`close` 和 `exec` 直接使用本地能力。`@herdr-bots/bots` 和 `@herdr-bots/cli` 的 Board 代码预算为零字节，涵盖客户端、发现、挂载、租约和任务提示。核心库也独立于 Commander 和交互式命令提示。

可信的上层调用方可提供环境变量、标签、运行时 shim、会话规则片段、预览元数据和执行前后钩子。Board 为自己派生的 Owner 与绑定 Worker 注入 `runtime/bin/board`、`board-cli` 任务规则和对应的任务上下文，并负责校验身份和任期。扩展沿用启动权限、信任与只读限制。

`board task`、`board ask`、`board inbox`、`board artifact` 由 Board 统一处理，包含 Handler、Timeline、表单、元数据和状态机。被动发现客户端 `board-client` 与 `BoardBridge` 归 Board。在线时通过已运行服务的 API 协作，离线 CLI 和 TUI 直接访问同一工作区的存储。离线 Ask 返回标识和空 URL，可从收件箱处理。连接中断时禁止自动重放可能已经提交的写操作。持续提醒、任务简讯和 Web 展示需要用户显式启动服务。

运行入口提供可信的 `botsEntry` 和资产根目录，Board 装配再提供 `boardEntry` 和 Web 目录。服务启动自身用 `boardEntry`。可执行路径由本地装配确定，禁止从请求、全局目录或 `PATH` 推断。

## Board 存储与投递

分散写 JSON 与锁文件无法保证业务变更、入队和回执同时生效。Board 在 Node.js 22.19+ 用内置 `node:sqlite` 的 `DatabaseSync` 读写 `<home>/.herdr-bots/runtime/board/board.db`。`PRAGMA user_version` 管结构版本，WAL 允许并发读，写事务串行，启用外键、`busy_timeout=5000` 和 `synchronous=NORMAL`。Task、Ask、Artifact 元数据、工作区注册与默认选择、Task Context 统一入库。`tasks/<id>/files/` 附件、配置、日志和 `.jsonl` 会话留在原位。

升级先停旧版写入方和旧 Board，完整备份 `.herdr-bots/`，换新版后按工作区运行 `board migrate --dry-run --json` 只读盘点（含 `sourceFingerprint`、`conflicts`、`orphans`、`skipped`、`estimatedChanges`），再用 `board migrate --json` 显式导入；执行可附 `--fingerprint <hash>` 校验源未变。普通打开遇旧版数据库、损坏文件或未迁移的旧 JSON 会拒绝且不写入，不再隐式首读迁移（ADR 0009 修订）。建库前若发现同工作区 `server.json` 的 PID 仍存活，拒绝迁移。此检查无法覆盖所有离线写入方。单事务导入并核对 ID、内容与数量，提交后才将核验过的 JSON 和残留锁移入 `legacy-json-backup-<timestamp>-<uuid>/`。导入回执防重复，归档中断可接续；已 v3 重跑只复核并续做归档。核查警告和跳过清单，保留未核验原件，按[恢复步骤](../../skills/herdr-bots/references/board.md#sqlite-upgrade-and-recovery)复核后重启新版服务并刷新页面。

`packages/hc` 为 `bots send`、`bots reply` 与 Board 按目标串行投递，业务决策留在 Board。Board 在业务事务内将 Task 事件、Ask 答复、Worker 回报、提醒和简讯的原件写入 Durable Outbox（`delivery_queue`），在事务外调用终端。出队时复核目标、任期、结单、选中任务与回执，取消失效项。连续追信息按序合并并保留事件 ID 和附件，同任务重复提醒只留最新。当前任务的多类消息可组成有序分段的 Batch Envelope，保留各段来源、机器头和正文，送达后在一个事务内逐条确认。非当前任务只发 `[TASK_DIGEST]` 索引，按 [ADR 0006](0006-task-owner-response.md) 切入并逐项回应。

Board 重启接续仍有效的 `queued`，保留 `id` 等待。跨过发送边界而结果 `unknown` 的原件不再归并或自动重放，须人工核实未送达才可重试。收件箱待处理只计 `open`，已答 `delivering` 在已归档或全部中解释等待原因，`delivery_failed` 单列。启动宽限期后确认终端消失的 Worker 转归档，保留 `trace` 供回看。恢复范围限于编排与 Board 的记录和投递，不承诺恢复 `hc` 或外部 CLI 的逐步工具调用。

## 无头 API 与多前端

Board 采用 API-First 设计。`board/server/` 支持仅提供 API/SSE 的无头运行，静态前端可选。`/api/health` 报告 `protocolMajor` 与 `capabilities`，供客户端判断协议兼容性与可用功能；当前要求 `protocolMajor: 2` 与 `scoped-assets`，旧服务端触发升级与重启提示（ADR 0009）。`board/tui/` 只通过协议和 API 或存储接口访问数据，独立于服务端内部实现。Web 端仅依赖 `@herdr-bots/protocol` 和统一的 `apiBase` / token 抽象，支持随包托管、独立托管和未来的 `herdr-app` mod。

## 分发与迁移

用户长期直接运行 Skill 内的双脚本，项目脚本和会话启动器也依赖稳定路径。因此唯一公开目录永久保留为 `skills/herdr-bots/`，Skill 声明 `name: herdr-bots`。完整复制到宿主项目的 `.agents/skills/herdr-bots/` 后，默认使用以下两个入口。

- `node .agents/skills/herdr-bots/scripts/bots.mjs` 负责纯编排。
- `node .agents/skills/herdr-bots/scripts/board.mjs` 负责看板与协作。

默认不安装全局命令。[初始化引导](../../skills/herdr-bots/SKILL.md)分别征询是否成对注册宿主脚本、安装全局 `bots`、初始化工作区。每项均可跳过，写入须明确同意。宿主脚本沿用项目的 npm、Make 或 just 入口。可选的全局安装使用私有零依赖 `herdr-bots` 包，仅提供 `bin.bots`。Board 保持独立脚本入口。`setup` 仅初始化 `.herdr-bots/`。

1. **P0 原地解耦**。切换为被动接入，分离运行路径和存储入口，记录分发体积、冷启动模块及预览契约。仓根 `npm run board` 当时通过编排入口转发。
2. **P1 基础包**。启用工作区、包导出、TypeScript 项目引用和有序构建。先迁 `hc` 与 `protocol`，允许旧路径临时转发。对新旧目录共同检查依赖图、文件无环和行数上限，验证独立导入、浏览器安全与导出边界。
3. **P2 编排与命令**。迁 `bots` 与 `cli`，用外部消费者和独立 CLI 验证离线运行。独立 esbuild 构建检查 `metafile.inputs`，禁止引入 Board、Task、Ask、Inbox、Artifact、发现、存活检查、TUI 或 Web 模块。这一阶段由仓根过渡层负责五组协作命令和被动桥接。
4. **P3 看板**。依次迁 `board-ui` 与 `board`，实现无头服务和多前端边界。用两次完全独立的 esbuild 构建生成 `scripts/bots.mjs` 和 `scripts/board.mjs`，各自分块，将零字节输入检查应用到正式编排入口。删除过渡层与旧转发，五组命令转至独立 Board 入口，仓根 `npm run board` 直指 `board.mjs`。保留显式 `start`、`--bg`、`web`、`tui`、`status`、`stop`。
5. **P4 初始化引导**。保留原名和目录。两套分块分别位于 `scripts/chunks/` 和 `scripts/board-chunks/`，随包提供适配器、模板、Schema、内部 Skill 与离线 Web 资产。在无项目安装的外部目录验证复制直跑、可选全局安装、离线和在线协作、Windows 和 linked worktree。

各阶段的验收包括类型检查、构建、全量测试和分发包逐字节比对。

[升级](../../skills/herdr-bots/references/install-and-setup.md#upgrades)时保留工作区，完整更新 Skill。已选装的全局副本须单独更新。新会话加载新规则，运行中的 Board 需经授权重启并刷新页面。

## 已有约束

- [0001](0001-task-ownership.md) 的单 Owner、任期与原启动者回报，以及 [0002](0002-task-timeline.md) 的 Timeline 可见范围同时约束本地和在线用例。
- [0003](0003-handler-workspace.md) 的 Handler 归属和 [0004](0004-uniform-task-handlers.md) 的显式选择、借用隔离继续生效。接入 Board 不改变工作区归属，也不扩大 [0005](0005-cold-memory-isolation.md) 的记忆可见范围。
- [0006](0006-task-owner-response.md) 的逐事件确认和任务上下文适用于 Board 的离线存储与服务。运行中的服务负责持续提醒和 `[TASK_DIGEST]`。[0007](0007-adapter-session-observability.md) 的两次归属核验、受限读取和按任务投影继续生效。读取历史不得因此自动执行未受信任的工作区扩展。
