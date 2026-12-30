# 将编排与看板拆成六个仓内包，按需运行 Board

启动一个 Bot 曾经也意味着管理一个 HTTP 服务、一个终端挂载点及其空闲回收。只想在脚本里派工的用户因此也要处理端口冲突和服务启动失败。我们决定让本地协作独立运行，Board 由用户显式启动。开发仓按依赖方向拆包，用户仍可复制一份完整 Skill 离线使用。

## 谁可以依赖谁

目标是原生 `npm workspaces` 管理的六个私有包。表中省略 `@herdr-bots/` 前缀，依赖栏仅列直接仓内依赖。

| 包 | 依赖 | 负责的能力 |
| --- | --- | --- |
| `hc` | 无 | Node 下的终端命令、RPC、attach、投递、回执与回收。调用方提供投递进程入口并解释 Board 标签。 |
| `protocol` | 无 | 浏览器可用的 Task、Handler、Ask、Artifact、Timeline、工作区与终端数据契约、校验和纯函数。通过明确子路径导出。文件、进程、密钥和 Markdown 渲染留给消费方。 |
| `bots` | `hc`、`protocol` | 工作区、配置、上下文主体、技能、工具、适配器与 runner。`/collab` 管理本地协作，`/observability` 提供按需读取器，`/board-client` 负责被动接入。核心库不加载 HTTP 服务端、Commander、TUI 或 Web。 |
| `cli` | `bots`、`hc`、`protocol` | `bots` 命令解析、手册与内部投递、环境启动入口。 |
| `board-ui` | `protocol` | Preact、终端与 Markdown 展示，构建离线 Web 资产。 |
| `board` | `bots`、`hc`、`protocol`，构建时消费 `board-ui` | HTTP/SSE、工作区注册、单实例服务、会话与存活检查、快捷启动、预览和交互式 TUI。 |

`cli` 和 `board` 平级使用 `bots`，禁止相互静态或动态导入。按 `core`、`bots`、`board` 三分会让浏览器数据契约、Node 终端传输和命令解析共用一个依赖边界，难以单独验证浏览器安全与库消费。六包使这两项可分别通过构建图和外部导入测试检验。代价是需要维护包导出、构建顺序和两份入口的定位契约。

## 启动与协作

`bots run` 和 `bots team run` 永不自动启动 Board。`resolve` 只预览。正常执行时通过 `BoardBridge` 依次检查工作区服务记录、本机 `hc` 标签和配置端口，核对健康响应中的进程、工作区与端口。只在确认服务可用后注册工作区、按需挂载并维护租约。桥接接口只提供预览、发现、注册、租约与鉴权请求，不能启动服务。`--no-board` 或 `board: false` 跳过发现与连接。没有服务时前台直接运行，后台沿用本地终端派发，均无需启动 `board-link`。

本地 Task、Ask、收件箱、Artifact 元数据、终端投递和作业继续使用原有存储、锁与回执。离线 Ask 返回标识和空 URL，可通过 `bots inbox ls/show/reply` 处理。在线时 Task 通过服务接口更新 Timeline，Ask 和 Artifact 提供直达链接，收件箱按需通知服务。`reply`、`send`、`close` 和 `exec` 直接使用本地能力。持续提醒、任务简讯与 Web 展示需要运行中的 Board。连接中断不能把已经提交的写操作当作未执行而自动重放。

由运行入口确定 `RuntimeEntries`，显式区分 `botsEntry`、`boardEntry`、资产根目录和 Web 目录。Board 启动自己时使用 `boardEntry`，快捷启动、Handler、投递进程、运行时命令和环境启动使用 `botsEntry`。可执行路径只来自可信的本地装配，禁止从请求、全局目录或 `PATH` 推断。进程调用保持二者的包依赖独立。

## 分发与迁移

最终只公开一个自包含的 `skills/setup-herdr-bots/`，携带 `scripts/bots.mjs`、`scripts/board.mjs`、分块、适配器、模板、Schema、内部 `bots-cli` Skill 与离线 Web 资产。默认直接执行 `node <skill>/scripts/bots.mjs` 或 `node <skill>/scripts/board.mjs`。初始化引导分别征询是否对称注册宿主任务入口（如 `package.json` 中的 `npm run bots` 和 `npm run board`，或项目采用的 Make、just、Cargo 入口），以及是否安装可选的全局 `bots`。未经同意不写宿主脚本，`setup` 只初始化工作区。全局安装沿用私有零依赖 `herdr-bots` 包，仅提供 `bin.bots`。不发布公共 npm 包，不另设 `herdr-board` 或 `board.entry`，避免多套分发与版本错配。

1. **P0 原地解耦**。切换为被动接入，分离运行路径和存储入口，记录分发体积、冷启动模块及预览契约。仓根 `npm run board` 暂时转发至 `bots board`。双入口可共用同一文件和不同参数。保留显式 Board 生命周期与裸 `bots inbox` TUI，目录和依赖数量保持原状。
2. **P1 基础包**。启用工作区、包导出、TypeScript 项目引用和有序构建。先迁 `hc` 与 `protocol`，允许旧路径临时转发。对新旧目录共同检查依赖图、文件无环和行数上限，验证独立导入、浏览器安全与导出边界。
3. **P2 编排与命令**。迁 `bots` 与 `cli`，以外部脚本直接消费库，验证核心与命令层均可脱离服务端、TUI 和 Web 运行。过渡命令兼容留在外层装配。
4. **P3 看板**。依次迁 `board-ui` 与 `board`，分别打包两个入口。移除 `bots board`、裸 `bots inbox` TUI 及遗留的自动启动、自动空闲回收与 `board-link` 路径。独立 Board 提供 `start`、`--bg`、`web`、`tui`、`inbox`、`status`、`stop`。仓根脚本直指 `board.mjs`，用 esbuild 元数据验证 `bots.mjs` 加载图。
5. **P4 初始化引导**。切换唯一公开 Skill 目录与手册，更新校验和引导。在无项目安装的外部目录验证复制直跑、可选全局安装、离线与被动接入、Windows 和 linked worktree。

各阶段均独立通过类型检查、构建、全量测试和分发包逐字节比对。

## 已有约束

- [0001](0001-task-ownership.md) 的单 Owner、任期与原启动者回报，以及 [0002](0002-task-timeline.md) 的 Timeline 可见范围同时约束本地和在线用例。两侧通过相同协作接口更新记录。
- [0003](0003-handler-workspace.md) 的 Handler 归属和 [0004](0004-uniform-task-handlers.md) 的显式选择、借用隔离继续生效。接入 Board 不改变工作区归属，也不扩大 [0005](0005-cold-memory-isolation.md) 的记忆可见范围。
- [0006](0006-task-owner-response.md) 的逐事件确认和任务上下文由本地协作保留，运行中的 Board 负责持续提醒和 `[TASK_DIGEST]`。[0007](0007-adapter-session-observability.md) 的两次归属核验、受限读取和按任务投影继续生效。读取历史不得因此自动执行未受信任的工作区扩展。
