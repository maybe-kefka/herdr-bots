# herdr-bots · Agent 开发指南

本仓库既是 `herdr-bots`（`Simple Harness, Bots Anywhere.`）的开发仓和自包含 Agent Skill 分发仓，也是日常使用和验证产品的试验场。

## 在本仓库使用 herdr-bots

从仓库根目录直接用 Node 运行对外交付的 `skills/herdr-bots/scripts/bots.mjs`，遵循普通项目的零安装流程。由它启动的 Agent 通过内部 runtime shim 直接运行 `bots`。源码与 `dist/` 仅用于开发调试；用户流程验收以打包 Skill（含独立副本）和直接 Node 入口为准。

```bash
node skills/herdr-bots/scripts/bots.mjs setup --with-console --with-coordinator --ignore-repos
node skills/herdr-bots/scripts/bots.mjs doctor
node skills/herdr-bots/scripts/bots.mjs resolve console --cwd .
node skills/herdr-bots/scripts/bots.mjs resolve coordinator --cwd .
```

根 `package.json` 的 `bin.bots` 与 `scripts.bots` 统一指向 `./skills/herdr-bots/scripts/bots.mjs`（`files` 保留 `skills/`）。构建后可用 `npm run bots -- resolve console --cwd .` 预览、`npm run bots -- run console --cwd .` 启动；验证本地 `npx --offline --no --ignore-scripts bots --version` 时使用隔离缓存或直接运行 Node 入口，避免 npm 11 旧缓存残留旧启动器路径。

预览通过后，用 `node skills/herdr-bots/scripts/bots.mjs run console --cwd .` 启动长期对话，或用 `node skills/herdr-bots/scripts/bots.mjs run coordinator --cwd .` 直接推进单个项目。共享 Bot 维护在 `.herdr-bots/bots/`，本机启动配置位于 Git 忽略的 `.herdr-bots/config.local.jsonc`，统一通过 `launch` 接口配置。用 `bots config` 查看生效配置，`bots config --edit` 在交互终端修改。改动源码或随包资产后，先运行 `npm run build`，再用打包 Skill 复验受影响的流程。

## 项目任务分配

- **Console**：负责长期对话、消歧、确认授权、补齐验收条件和核实交付。仅在用户授权委派时，用 `--bg --async` 派给执行者、Coordinator 或 Team，登记回执后立即交还对话。
- **Coordinator**：读目标仓规则，按风险选择 L0–L3，直接执行或组织获准协作，并担任 iteration 团队的 leader。
- **独立咨询与审查**：调用 `matt`（`ask-matt`）澄清需求、选择工程流程、建模、诊断、TDD 与重构；咨询和独立审查使用 `--mode ro`。
- **研究与评测**交给 [researcher](.herdr-bots/bots/researcher/README.md) 独立调查、设计对照或复核结果。需要组织候选改动与独立评估时，获准后启动 [evolution Team](.herdr-bots/teams/evolution/README.md)。评测基础设施保留在 [`.benchmark/`](.benchmark/README.md)，按同一判卷版本复验对照与候选。
- **整轮工程迭代**通过 [iteration Team](.herdr-bots/teams/iteration/README.md) 启动，团队内严格按当前角色的派发列表执行。
- **归属与回报**：同一任务由原负责人推进；子级用 `hc send` 向 `hc get "$HC_TERMINAL_ID"` 核实后的现有 owner 回报。

## 核心理念与架构不变量

所有设计与改动必须守住以下红线（完整范式见 [`docs/PARADIGM.md`](docs/PARADIGM.md)）：

1. **Harness 工程化边界**：`Agent = LLM + Harness`，Harness 由可发现上下文 + 规则 + 能力整体构成，按任务边界隔离在 `.herdr-bots/bots/<name>/`。对外交付的唯一公开 Skill 是 [`skills/herdr-bots/`](skills/herdr-bots/)；内部指针 Skill（`assets/bots-cli/`）与内置模板（`assets/templates/`）作为运行时资产随包打包，不平铺到公开 `skills/` 根目录。
2. **Zero Global State（零全局状态）**：工作区解析严格按显式 `--home` 或 `-g/--global`（二者互斥）→ `$HERDR_BOTS_HOME` → 最近祖先 `.herdr-bots/`。家目录下的 `~/.herdr-bots/` 是显式个人工作区，普通项目的祖先发现跳过它，绝不读写 `~/.config/herdr-bots` 等全局配置，绝不静默回退到 `~/.herdr-bots`。个人工作区的共享 Bot 写边界限于 `~/.herdr-bots/` 内，不扩展到整个家目录。
3. **Zero Project Install（项目零安装）与可选全局命令**：宿主项目只复制完整 Skill 并直接运行 `node <Skill>/scripts/bots.mjs`，无项目安装器、项目 `.herdr-bots/bin/bots`、项目 `npm install -D` 或 `npx` 下载路径。`setup` 幂等且只初始化 `.herdr-bots/`，不改宿主 `package.json`、锁文件、`node_modules`、持久 `PATH` 或全局目录，保留旧项目入口、配置与用户文件并给出人工迁移说明。仅当需要项目外 `bots` 命令时，使用本地 Skill 私有 npm 包：`skills/herdr-bots/package.json` 固定 `name=herdr-bots`、`private=true`、`bin.bots=./scripts/bots.mjs`、版本与根包同步、无依赖无安装钩子、禁止发布；推荐离线 `npm install -g --install-links <本地 Skill 目录>` 与 `npm uninstall -g herdr-bots`，并说明目录链接风险、离线 `.tgz` 替代方案、手写启动器 `EEXIST` 保护与外来包目录替换风险的前置检查，禁止 `--force`。npm 安装范围与 `-g/--global` 个人工作区选择独立。启动子进程时通过 `<callerHome>/.herdr-bots/runtime/bin/bots` 内部 shim 前置到 `PATH`（覆盖前台与 `hc run --bg`；Windows 生成 `bots`、代码页无关的 `bots.cmd` 与内部 ASCII 辅助脚本 `herdr-bots-launcher.ps1`，保持控制台、参数、cwd 和真实退出码）；纯文件系统检测到 CLI 入口位于 linked Git worktree 且与 `callerHome` 属不同 checkout 时，保持主仓 `runtime/bin` 不变，改在 `<callerHome>/.herdr-bots/runtime/bin-alt/<sha256(nodePath + "\0" + cliPath).slice(0, 12)>/` 物化 shim 并前置该目录到子进程 `PATH`；`resolve` 保持严格只读。
4. **不劫持编码 CLI 全局配置**：适配任何 Agent CLI 时，绝不覆盖 `HOME` 或全局配置目录（如 `PI_CODING_AGENT_DIR`、`--agent-dir`），以免丢失用户鉴权、模型配置与 MCP；使用正交 CLI 参数或隔离会话目录/合成提示文件。`launch.env` 校验同样拦截系统目录、会话身份与权限相关保留变量。
5. **单一 `launch` 接口与会话级项目信任**：顶层 `launches.<name>` 直接存放一整套启动配置（含 `cli` 与可选 `provider`/`model`/`thinking`/`command`/`env`/`args`/`fallback`）；`defaults.launch`、`bots[ref].launch`、`roles[team/role].launch` 可直接写启动配置对象，或引用 `launches` 中的名称，按 `--launch <name>` → `roles[team/role].launch` → `bots[ref].launch` → `defaults.launch` 整套命中。`--launch` 与 `--cli` 互斥，可叠加 `--fallback [index]`、`--provider`、`--model` 和 `--thinking`。名称符合 `^[a-z0-9][a-z0-9_-]*$`。`fallback` 数组可混用内联配置和命名引用，合并继承层后检查未知引用与循环，各项从各自定义文件和路径读取环境。项目信任由调用方配置独立控制：顶层 `trustedRoots` 声明可信目录，与 `launch` 同级的 `trust` 只能设在 `defaults`、具体 Bot（`bots[ref]`）或角色（`roles[team/role]`）。Pi 支持单次授权（`--approve`）与拒绝（`--no-approve`）；AGY 通过 `--settings` 仅为实际 `cwd` 授予单次会话级信任并拒绝 `trust=never`；工具权限独立生效。静态 `launch.args` 保持严格校验并禁止会话恢复参数；运行时在 `run`/`resolve`/`team run`/`team resolve` 尾部通过 `-- <cli-args...>` 透传单次原生参数，允许会话延续与常规参数，拒绝绕过托管信任、权限、沙箱、工具、模型、上下文与会话隔离边界的参数及 `--ephemeral` 冲突组合。
6. **基础上下文与写权限边界**：维护 `cwd`（目标仓最高事实源）+ `bot`（`AGENTS.md` / `AGENTS.local.md` / `skills/`）+ `repo`（`.herdr-bots/repos/<repo-path>/`，穿透 Git worktree 定位主仓）三层合成。受控 `bots/` 写操作仅允许在所属仓库 `cwd` 内执行；`bots memory` 强制 `*.local.*` 命名；跨仓调用 `<peer>:<bot>` 的会话隔离在调用方的 `runtime/sessions/`。`bots skills` 与 `bots tools` 复用同一套身份与过滤规则：Skills 与 `resolve` 共享发现逻辑，Tools 只来自受控 `.herdr-bots/` 资产（`role/team > bot > repo`，同层 `*.local.*` 覆盖），`ro` 会话强制隐藏并拒绝 `rw` 工具，任何配置或 CLI 覆盖不可绕过；启动会话透传 `BOTS_CURRENT_MODE` 与 repo 上下文，存在工具时仅注入极简 `<available_tools>` 索引。
7. **Bot 与 Team**：Bot 必须能独立运行。编排、协作契约和验收脚本归属 `teams/<name>/`。团队运行叠加 Team、当前 Role 指令和显式选中的团队技能，权限只可收窄。`teams.local/` 同名覆盖共享团队。Bot、Team、Role 的本地指令统一使用 `AGENTS.local.md`。
8. **Board 单实例与顶层挂载**：工作区 `config.local.jsonc`（含 `extends`）顶层 `board` 配置 `host`（支持 `iface:<name>` 纯 Node `os.networkInterfaces()` 解析）、`port` 与 `publicUrl`，`publicUrl: null` 清除继承值；优先级为 `bots board` 显式 `--host`/`--port`/`--public-url` > `BOTS_BOARD_HOST`/`BOTS_BOARD_PORT`/`BOTS_BOARD_PUBLIC_URL` > 顶层 `board` > 默认值，统一作用于 `board`、`run`、`resolve`、`team run`、`team resolve`、`ask` 与 `inbox`；服务端支持非回环绑定、配置主机发现、`publicUrl` 链接与鉴权/CSRF/SSE/终端流。显式 `bots board` / `--bg` 保持持久模式并提升复用的自动实例；`run`/`team run` 自动启动的看板带 `--internal-auto`，通过 `/api/sessions/acquire`、`/api/sessions/release`、`/api/lifecycle/persist` 管理会话租约，租约归零后按 `BOTS_BOARD_IDLE_GRACE_MS`（默认 30 秒，非负整数）优雅关停并清理 `server.json` 与锁；`/api/health`、`/api/items` 与 SSE `ready`/`lifecycle` 暴露 `{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }` 生命周期快照，`bots board status --json` 报告 `autoShutdown` 与 `activeSessions`。唯一 `bots-board` 服务始终以 `--no-parent --outlive-parent --no-notify --rm` detached 启动。本机 `hc` 可用且未禁用时，顶层 `bots run` / `bots team run` 默认复用或启动该看板；普通终端前台 TTY 以 `--parent <boardTerminalId> --outlive-parent --no-notify` 挂载并自动 `hc attach --history 200`；在 `herdr-app` Tab（调用终端 `labels["herdr.tab"]` 非空）顶层前台直接在当前 Tab 运行 Bot，并由 `src/runner/` 派生一个轻量 `kind=board-link` 子终端（`--parent <callerTabId> --no-notify --rm`，名称 `bots-board-<callerTabId>` <= 32 且冲突加后缀，携 `--internal-parent-tab <callerTabId>` 与 `parent_tab` 标签）持有唯一会话租约并打开当前 Bot 树专属 TUI（`1`/`2`/`3` 或 `Tab` 切换收件箱/子树快控台/200 条动态流，`w` 循环作用域，五类表单与 SSE 草稿保护，附件预览、窥屏/插话/温和中断/清理已结束终端、OSC 0/2 标题提醒与 `o` OSC 8/OSC 52 链接复制；非 TTY、`BOTS_BOARD_LINK_PLAIN=1` 或 `<40×10` 时打印含 token `openUrl` 的状态块），`q`/信号/看板失联与 Bot 退出时恢复终端、释放租约并退出 0，spawn 失败回退包装 PID 租约；显式 `--bg` 保留 `--parent <callerTabId>` 与自身 agent 租约；`kind=board-link` 与 `kind=board` 从 Kanban 过滤但仍参与 `hc` 被动回收。子代理派生保持原父 Agent、`owner` 与通知，严禁抢占 `parent`。前台 `bots board` 报告已打标的 `hcTerminal`，并在 `SIGHUP` 与 `SIGINT`/`SIGTERM` 下同样优雅清理状态与标签。`--no-board` 与配置 `board: false` 可关闭；`resolve` 严格只读并如实反映 `mount`/`parent`/`attach`/`boardParent`（恒 null）与计划 `link` 元数据。前端源码归 `src/board-ui/`，按 Feature-Sliced Design 单向分层（`app → widgets → features → entities → shared`，同层不跨 slice 互引，`src/core/` 仅保留 5 个极薄前端并行兼容重导出），由自动化测试守住层序与单文件体量；`Tailwind CSS v4` 与 `preact`/`@xterm/*`/`marked`/`@earendil-works/pi-tui` 仅开发依赖，经 `npm run build` 用 Tailwind v4 离线编译分片 CSS 与 `@xterm/xterm/css/xterm.css` 到 `skills/herdr-bots/scripts/assets/board/{index.html,app.js,styles.css}` 并打包单文件 `bots.mjs`；终端 TUI 归 `src/board/tui/`。终端抽屉提供 `[ 摘要 | 交互终端 | 只读终端 ]` 三态，`GET /api/terminals/transcript` 与 `/api/terminals/read` 同等级鉴权，仅从已注册工作区 `.herdr-bots/runtime/sessions/` canonical realpath 内的 Pi v3 JSONL 读取结构化摘要（`src/board/store/transcript.ts`，有界截断与内存上限，普通终端返回 `available:false`）；SSE 广播携带 `reason: "reset" | "update"`（首次/重连全量帧为 `reset`，增量为 `update`），前端 `app/providers/snapshot.ts` 以 `requestedAt` 单调栅栏合并快照并保护草稿；全站执行单色注意力层级（working/idle/finished/导航/中性计数为灰蓝石板色，主强调色仅留给待决 open ask、`delivery_failed`、`needs_attention`/blocked 终端与 `isError` 工具失败）。品牌头部 `.c-side-brand` 以 tabular-nums 徽章实时显示 `activeSessions`（活跃/倒计时/常驻中性三态，`title`/`aria-label` 语义完整），保持 52px 对齐；Markdown 走白名单渲染模型，不注入未清洗 HTML。

## 源码与构建产物映射

| 路径 | 角色 | 维护规则 |
| --- | --- | --- |
| `src/` | TypeScript ESM 源码（`entry.ts`、`cli.ts`、`types.ts`、`commands/`、`adapters/` 与五个后端领域：`workspace/`、`config/`、`runner/`、`tools/`、`board/{shared,hc,store,server,lifecycle,tui}/`）；`src/core/` 仅保留 5 个 ≤10 行前端并行兼容重导出（`paths.ts`、`board-markdown.ts`、`terminal-scroll.ts`、`terminal-tree.ts`、`terminal-stream.ts`） | 唯一代码事实源；后端领域单向依赖与单文件 ≤500 行由 `test/backend-architecture.test.ts` 守护 |
| `test/backend-architecture.test.ts` | 后端领域静态架构护栏（DFS 零环、领域 DAG、`commands` 不互引、`board/shared` 无 Node IO、文件 ≤500 行、`src/core/` 白名单 ≤10 行） | 修改后端源码结构或新增后端文件时同步维护并通过 |
| `src/board-ui/` | FSD 前端 TSX/CSS/HTML 源码（`app/`、`widgets/`、`features/`、`entities/`、`shared/`；Preact + `@xterm/xterm` + `@xterm/addon-fit` + `marked` + Tailwind CSS v4），独立 `tsconfig.board-ui.json` 类型检查；TSX/CSS/HTML 不入 Node `dist/`，纯 `.ts` 辅助模块由根 `tsconfig.json` 编译供单测引用 | 唯一前端事实源；由 `esbuild` + Tailwind v4 离线构建到 `skills/herdr-bots/scripts/assets/board/` |
| `assets/` | 随包资产（`bots-cli/SKILL.md`、`schemas/`、`types/tool.d.ts`、`templates/console/`、`templates/coordinator/`、`agy-hook.mjs` 零依赖 AGY 会话钩子；不含前端） | 唯一资产事实源 |
| `skills/herdr-bots/SKILL.md`、`references/` | 手写 Skill 说明与参考文档 | 直接编辑维护 |
| `dist/` | `tsc` 编译输出（已 `.gitignore`） | 由 `npm run build` 生成 |
| `skills/herdr-bots/scripts/bots.mjs`、`scripts/chunks/*.mjs`、`scripts/adapters/*.mjs`、`scripts/assets/`（含构建的 `board/{index.html,app.js,styles.css}`）、`skills/herdr-bots/package.json` | 受版本管理的零依赖离线分发包与私有 npm 包清单 | **禁止手改**；改动 `src/`（含 `src/board-ui/`）、`assets/`、`tsconfig.board-ui.json` 或根 `package.json` 版本后必须运行 `npm run build` 重新生成并一并提交 |

> `scripts/bundle-skill.mjs` 用 `esbuild`（`mainFields: ["module", "main"]`，避免 `jsonc-parser` 落入 UMD 分支）以 `splitting: true` 的 ESM 形式打包 `bots.mjs` 入口与 `scripts/chunks/[name]-[hash].mjs` 共享懒加载分片（入口独享 shebang 与 `createRequire` banner，构建前清理旧 `chunks/`，保持确定性字节重建与单文件低于 benchmark 方法学 1 MiB 快照上限）；Board TUI + `@earendil-works/pi-tui`、`lovely-mermaid` 与 Board Server 通过运行期 `await import()` 按需加载，轻量命令不加载重分片。适配器打包为独立零共享 chunk 的 `scripts/adapters/*.mjs`，同步 `assets/`，用 `esbuild` 打包 `src/board-ui/main.tsx` 为 `app.js`，并用 Tailwind CSS v4（`@tailwindcss/node` `compile` + `@tailwindcss/oxide` `Scanner` 扫描 `src/board-ui/**/*.{ts,tsx,html}`）将 `@import "tailwindcss"`、`@xterm/xterm/css/xterm.css` 与 FSD 分片 CSS 确定性离线编译为 `skills/herdr-bots/scripts/assets/board/styles.css`，同时复制 `index.html` 并按根 `package.json` 版本生成含相同 Node 引擎约束的 `skills/herdr-bots/package.json`。`tailwindcss`、`@tailwindcss/node`、`@tailwindcss/oxide`、`preact`、`@xterm/xterm`、`@xterm/addon-fit`、`marked`、`lovely-mermaid` 与 `@earendil-works/pi-tui` 仅位于 `devDependencies`，不得新增运行时 `dependencies`；除移除旧手写 `assets/board/` 外，保留静态产物路径校验。`scripts/clean-dist.mjs` 让 `npm run build` 在 `tsc` 编译前跨平台清空旧 `dist/`，删除源文件后不残留旧编译产物。`src/runner/launchers.ts` 只服务内部 runtime shim。

## 分发包一致性

- 开发仓用 `npm ci` 安装锁定依赖。经授权执行 `npm run hooks:install` 启用 `.githooks/pre-commit`；安装前核对 `git config --show-origin --get-all core.hooksPath` 和默认 hooks 目录，有冲突时保留已有配置并手动整合。恢复默认用 `git config --local --unset core.hooksPath`。
- 涉及源码、资产、打包脚本、版本与依赖清单、锁文件、TypeScript 配置或分发脚本目录的提交会触发校验。`npm run check:bundle` 可独立离线校验：从 Git 索引在临时目录重建，比对 CLI、独立 Adapter、镜像资产与 `skills/herdr-bots/package.json`，保留工作树和索引。
- 改动后运行 `npm run build`，核对新增、修改、删除的产物，按授权与对应输入一起暂存；部分暂存时以 `git diff --cached` 和 `npm run check:bundle` 为准。调整构建输入或输出路径时同步维护 `.githooks/pre-commit`、`scripts/check-bundle.mjs`（输入含 `src`、`tsconfig.board-ui.json` 与前端产物）、工作流和 `test/skill-bundle.test.ts`。
- push 和 PR 的 GitHub Actions 在干净检出上执行 `npm ci`、类型检查和全量测试，并从原始索引重新校验分发目录无漂移或未跟踪文件。

## 改动联动清单

- **新增/修改 CLI 命令或选项**：同步 `src/commands/`、`src/workspace/skill-manual.ts`（`bots --skill`）、`skills/herdr-bots/SKILL.md`、`skills/herdr-bots/references/`；涉及核心用法时同步更新 `README.md` 与 `README.en.md`。
- **修改 `launch` / `config` / `project-trust`**：同步 `src/config/launch.ts`、`src/config/launch-env.ts`、`src/config/local-config.ts`、`src/config/project-trust.ts`、`src/commands/config.ts`、`assets/schemas/config.schema.json`，并运行 `test/launch-config.test.ts`、`test/jsonc-and-launch.test.ts`、`test/local-config.test.ts`、`test/unified-config.test.ts`。
- **新增/修改内置 CLI Adapter**：在 `src/adapters/<cli>.ts` 实现 `AgentAdapter`（加载顺序：`.herdr-bots/adapters/<cli>.local.{mjs,js}` → `<cli>.{mjs,js}` → 内置），补齐 `test/adapter-registry.test.ts` 与 `test/repo-and-adapters.test.ts`，接口或前提变更时同步 [`skills/herdr-bots/references/how-to-adapt-new-cli.md`](skills/herdr-bots/references/how-to-adapt-new-cli.md)。AGY 通过 `generatedFiles` 物化 `.agents/hooks.json`/`session-context.json`、镜像原生 Skills、按 section 拆分超 20 KB 提示并引用 `assets/agy-hook.mjs`；Codex 在有效 `spawn=forbidden` 时传入 `--disable multi_agent`。
- **修改 `assets/bots-cli/`、`assets/templates/`、`assets/schemas/`、`assets/types/`**：改动后运行 `npm run build`，确认 `skills/herdr-bots/scripts/assets/` 与源文件完全一致。
- **新增/修改 `skills` / `tools` 能力层**：同步 `src/workspace/skills.ts`、`src/tools/`、`src/commands/skills.ts`/`tools.ts`、`src/config/local-config.ts`、`assets/schemas/{bot,team,config}.schema.json`、`assets/types/tool.d.ts`、适配器提示词注入与全套手册文档，运行 `test/skills-tools.test.ts`、`test/backend-architecture.test.ts`、`test/global-docs.test.ts`、`test/schema-descriptions.test.ts`、`npm run typecheck`、`npm run build` 与 `npm run check:bundle`。
- **修改 `board` / `ask` / `inbox`、`src/board-ui/`、`src/board/tui/` 或 `board` 配置/默认挂载**：同步 `src/board/{store,server,lifecycle,hc,shared}/`（含 `store/transcript.ts` 与 `shared/markdown.ts`）、`src/board-ui/`、`src/runner/`、`src/config/local-config.ts`、`src/commands/board.ts`/`ask.ts`/`inbox.ts`/`run.ts`、相关 Schema 与手册，运行 `test/board-*.test.ts`、`test/board-ui-architecture.test.ts`、`test/backend-architecture.test.ts`、`test/board-transcript.test.ts`、`test/board-snapshot.test.ts`、`test/board-link-tui-smoke.test.ts`、`test/skill-bundle.test.ts`、`npm run typecheck`、`npm run build` 与 `npm run check:bundle`。
- **修改 `src/runner/launchers.ts`、`src/runner/`**：运行 `test/windows-launchers.test.ts`、`test/local-cli-e2e.test.ts`、`test/global-workspace.test.ts`、`test/board-default.test.ts`；Windows 真机行为由 `test/windows-regression.mjs` 覆盖。
- **修改 `skills/herdr-bots/` npm 包清单、Skill 文档或 `src/board-ui/`**：运行 `test/skill-package.test.ts`、`test/global-docs.test.ts`、`test/board-*.test.ts`、`test/board-ui.test.ts`、`test/board-markdown.test.ts`、`npm run build`、`npm run check:bundle`。
- **修改根 `package.json` 的 `bin.bots`、`scripts.bots`、`files` 或锁文件**：保持指向 `./skills/herdr-bots/scripts/bots.mjs`，同步 `package-lock.json`、双语 README 与本文件，运行 `test/entry.test.ts`。
- **入口与本地 npx 缓存验证**：用干净 `PATH` 排除继承的 runtime shim 与缓存 `.bin` 假阳性，可用只读 `NODE_OPTIONS=--require` 核对 `process.argv[1]` 真实路径，覆盖直接 Node、`npm run bots`、已有本地 npx 缓存、隔离新缓存和独立 Skill 副本。

## 开发与验证标准

环境要求：Node.js `>= 22.19`（Node 原生 `node:test` + TypeScript ESM，TUI 使用 `@earendil-works/pi-tui` 的运行时基线）；宿主机存在 `hc` 时自动运行后台 E2E 测试。`npm ci` 安装根 `devDependencies`（含前端 `preact`、`@xterm/xterm`、`@xterm/addon-fit`、`marked`、`tailwindcss`、`@tailwindcss/node`、`@tailwindcss/oxide` 与 `@earendil-works/pi-tui`）；运行时 `dependencies` 保持四项基础包不变。

```bash
npm run typecheck   # Node tsc --noEmit + Frontend tsc -p tsconfig.board-ui.json --noEmit
npm run build       # 清理旧 dist/ 后编译 + 离线打包 skill (bots.mjs / adapters / assets / board UI)
npm test            # 自动 build 后串行运行 test/*.test.ts 全部单测、架构护栏与 E2E smoke
```

测试与卫生纪律：
- `npm test` 通过 `test/support/isolated-env.mjs` 预载自动清除测试进程继承的 `BOTS_*`（含 `BOTS_CURRENT_*`、`BOTS_TEAM_*`、`BOTS_LAUNCH_ENV`）、`HERDR_BOTS_HOME` 与 `HC_TERMINAL_ID`/`HC_SCOPE`，并为本测试进程设置隔离的 `BOTS_BOARD_PORT`，因此可在团队/Bot 会话内或宿主已运行真实 `bots-board` 时稳定运行；测试内部显式设置的环境变量与真实团队子进程继承行为保持不变。
- 改动 `src/runner/launchers.ts`、`src/runner/`、`src/workspace/paths.ts`、adapter、打包脚本或 Skill npm 清单/文档后，确保 `test/local-cli-e2e.test.ts`（脱离仓库副本、清洗 `PATH` 零全局/项目 `bots`、直接 Node 打包 Skill、worktree 穿透、真实 `hc run --bg`）、`test/skill-package.test.ts`、`test/windows-launchers.test.ts`、`test/global-workspace.test.ts` 与独立副本测试全部通过。
- 任何调用 `hc` 启动的测试终端必须在 `finally` 中 `hc kill` + `hc rm`，验证结束后确认 `hc ls --all --table` 无测试残留。默认顶层 board 启用后，不测试 board 的真实 `hc` E2E 启动需显式传 `--no-board` 或隔离 PATH；`npm test` 使用 `--test-concurrency=1` 避免多个测试文件争用默认 `4317` 单实例端口。
- `.worktrees/` 仅存放 Git 工作树，`.scratch/` 仅存放过程文档、简报、回执和临时草稿；两者都只写入本机 `.git/info/exclude`，不写入仓库 `.gitignore`，不进入受控文件。
- 受版本管理文件必须通用且项目无关，不混入本机绝对路径、私有代理/模型服务名或业务项目名。

## 协作与交付风格

- **语言**：面向中文用户的分析、说明、注释与默认 [`README.md`](README.md) 使用简体中文，[`README.en.md`](README.en.md) 保持英文同步；CLI 输出、测试、代码标识符、配置键与路径保持英文原文。
- **No Negative Echo**：代码注释、文档、commit 信息与交付说明只正向描述当前设计与真实行为，不残留会话中的否决记录或中间试错。
