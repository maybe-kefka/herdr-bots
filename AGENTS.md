# herdr-bots · Agent 开发指南

`herdr-bots` 开发仓与自包含 Skill 分发仓。用法见 [README.md](README.md)、[SKILL.md](skills/herdr-bots/SKILL.md) 与 `bots --skill`。从仓库根用 `node skills/herdr-bots/scripts/bots.mjs <command>` 运行打包 Skill（启动的 Agent 经 runtime shim 直接使用 `bots`）；`dist/` 仅调试，验收以打包 Skill（含独立副本）和直接 Node 入口为准。根 `package.json` 的 `bin.bots`/`scripts.bots` 指向 `./skills/herdr-bots/scripts/bots.mjs`。本机配置在 `.herdr-bots/config.local.jsonc`（`config --edit`），共享 Bot 在 `.herdr-bots/bots/`。

## 项目任务分配

- **Console** 保持对话、消歧、授权、验收；授权时用 `--bg --async` 派发。**Coordinator** 读目标仓规则，按风险选 L0–L3 执行或协作，并任 iteration leader。
- **咨询/审查**用 `matt`（`--mode ro`）；**研究**交 `researcher`；**候选评估**用 `evolution` Team（`.benchmark/`）；**整轮迭代**用 `iteration` Team 按当前角色派发。子级用 `hc send` 向 `hc get "$HC_TERMINAL_ID"` 核实的 owner 回报。

## 架构红线（8 条）

1. **Harness 边界**：`Agent = LLM + Harness`，上下文/规则/能力按任务隔离在 `.herdr-bots/bots/<name>/`。唯一公开 Skill 是 `skills/herdr-bots/`；`assets/` 其余为内部资产。
2. **Zero Global State**：工作区解析按显式 `--home` 或 `-g/--global`（互斥）→ `$HERDR_BOTS_HOME` → 最近祖先 `.herdr-bots/`；`~/.herdr-bots/` 仅作显式个人工作区且普通项目发现跳过它；不读写 `~/.config/herdr-bots` 等全局目录，不静默回退到 `~/.herdr-bots`。个人工作区共享 Bot 写边界限于 `~/.herdr-bots/` 内。
3. **Zero Project Install 与可选全局命令**：宿主复制完整 Skill 并运行 `node <Skill>/scripts/bots.mjs`，无项目安装/project bin/`npx` 下载；`setup` 幂等且只初始化 `.herdr-bots/`，保留旧入口/配置/用户文件，不改宿主 `package.json`、锁文件、`node_modules`、持久 `PATH` 或全局目录。可选全局命令为私有零依赖 npm 包（`skills/herdr-bots/package.json`：`name=herdr-bots`、`private=true`、`bin.bots=./scripts/bots.mjs`、版本同根、无钩子、禁止发布），用 `npm install -g --install-links <Skill 目录>` / `npm uninstall -g herdr-bots`，禁止 `--force`。子进程前置 `<callerHome>/.herdr-bots/runtime/bin/bots`（Windows 生成 `bots`、代码页无关 `bots.cmd` 与 `herdr-bots-launcher.ps1`）；linked worktree 跨 checkout 用 `runtime/bin-alt/<hash>/`。`resolve` 严格只读。
4. **不劫持编码 CLI 全局配置**：不覆盖 `HOME`、`PI_CODING_AGENT_DIR`、`--agent-dir` 等；用正交 CLI 参数或隔离会话目录/合成提示。`launch.env` 拦截系统目录、会话身份与权限保留变量。
5. **单一 `launch` 接口与会话级信任**：`launches.<name>` 存完整启动配置（`cli` 及可选 `provider`/`model`/`thinking`/`command`/`env`/`args`/`fallback`）；`defaults.launch`/`bots[ref].launch`/`roles[team/role].launch` 写内联配置或名称，按 `--launch` → role → bot → default 整套命中。`--launch` 与 `--cli` 互斥，可叠加 `--fallback [index]`/`--provider`/`--model`/`--thinking`；fallback 校验未知引用与循环。`trust` 仅设在 `defaults`/Bot/角色；Pi 用 `--approve`/`--no-approve`，AGY 为实际 cwd 授予单次会话信任并拒绝 `trust=never`，工具权限独立。静态 `launch.args` 严格校验；运行时 `-- <cli-args...>` 允许会话延续与常规参数，拒绝绕过信任/权限/沙箱/工具/模型/上下文/会话隔离的参数及 `--ephemeral` 冲突。
6. **上下文与写权限边界**：`cwd`（目标仓最高事实源）+ `bot`（`AGENTS.md`/`AGENTS.local.md`/`skills/`）+ `repo`（`.herdr-bots/repos/<repo-path>/`，穿透 worktree）。受控 `bots/` 写操作仅限所属仓库 `cwd` 内；`bots memory` 强制 `*.local.*`；跨仓 `<peer>:<bot>` 会话隔离在调用方 `runtime/sessions/`。`bots skills`/`bots tools` 复用身份与过滤（`role/team > bot > repo`，同层 `*.local.*` 覆盖）；Tools 仅来自受控 `.herdr-bots/`，`ro` 强制隐藏并拒绝 `rw` 工具；启动透传 `BOTS_CURRENT_MODE` 与 repo 上下文，有工具时仅注入 `<available_tools>` 索引。离线类型在 `assets/types/tool.d.ts`。
7. **Bot 与 Team**：Bot 独立运行；编排/契约/验收脚本归 `teams/<name>/`。团队运行叠加 Team、Role 指令与选中团队技能，权限只可收窄；`teams.local/` 同名覆盖共享团队；本地指令统一 `AGENTS.local.md`。
8. **Board 单实例与顶层挂载**：`config.local.jsonc` 顶层 `board` 配 `host`/`iface:<name>`、`port`、`publicUrl`（`null` 清除继承），CLI/环境变量 > 顶层配置 > 默认值。唯一 `bots-board` 以 `--no-parent --outlive-parent --no-notify --rm` detached 启动；自动看板带 `--internal-auto`，按租约在 `BOTS_BOARD_IDLE_GRACE_MS` 后关停并清理 `server.json`/锁；`/api/health`、`/api/items`、SSE `ready`/`lifecycle` 暴露 `{ activeSessions, sessions, autoShutdown, idleGraceMs, shutdownAt, staleBuild }`。`herdr-app` Tab 顶层前台直接运行 Bot 并派生 `kind=board-link` 子终端（`bots-board-<tabId>`）持租约并打开精简 TUI（状态栏/OSC8/标题/收件箱/五类表单）；非 TTY、`BOTS_BOARD_LINK_PLAIN=1` 或 `<40×10` 打印含 `openUrl` 状态块；`q`/信号/看板失联恢复终端、释放租约并退出 0。`kind=board-link`/`board` 从 Kanban 过滤但参与 `hc` 被动回收；子代理保持原父/`owner`/通知，不抢占 `parent`。`--no-board`/`board: false` 可关闭，`resolve` 只读。Web UI 在 `src/board-ui/`（FSD 五层），离线构建到 `scripts/assets/board/` 与懒加载 chunks。

## 源码与产物映射

| 路径 | 角色与维护规则 |
| --- | --- |
| `src/` | 唯一 TypeScript ESM 源码（`entry.ts`、`cli.ts`、`types.ts`、`commands/`、`adapters/`、`workspace/`、`config/`、`tools/`、`runner/`、`board/{shared,hc,store,server,lifecycle,tui}/`）。领域 DAG 与单文件 ≤500 行由 `test/backend-architecture.test.ts` 守护；前端导入 `src/board/shared/*`，共享路径由 `src/workspace/paths.ts` 提供。 |
| `src/board-ui/` | FSD Preact/TSX/CSS 源码，独立 `tsconfig.board-ui.json`，TSX/CSS/HTML 不入 `dist/`；层序与 Tailwind 入口由 `test/board-ui-architecture.test.ts` 守护。 |
| `assets/`、`skills/herdr-bots/` | `assets/` 是随包资产唯一源；`skills/herdr-bots/` 含手写 `SKILL.md`/`references/` 与 build 生成的 `scripts/**`、`scripts/assets/**`、`package.json`（生成物禁止手改）；`dist/` 为 Git 忽略的编译输出。 |

`scripts/bundle-skill.mjs` 离线打包：`bots.mjs` + `scripts/chunks/*.mjs` 按需加载（TUI/server 延迟加载，轻量命令不加载重 chunk）；独立适配器在 `scripts/adapters/*.mjs`；前端构建到 `scripts/assets/board/`，CLI/adapters/app.js 启用 `minify: true` 与 UTF-8，Tailwind v4 CSS 经 esbuild 压缩。根 `dependencies` 保持 4 项，Skill 包零依赖；`scripts/clean-dist.mjs` 清理旧 `dist/`；`src/runner/launchers.ts` 只服务 runtime shim。

## 分发包一致性与改动联动

开发仓用 `npm ci`；经授权 `npm run hooks:install` 启用 `.githooks/pre-commit`（先核对 `core.hooksPath`，冲突保留并手动整合；恢复用 `git config --local --unset core.hooksPath`）。源码/资产/打包/依赖或 TS 配置提交触发校验；`npm run check:bundle` 从索引离线重建并逐字节校验 `scripts/**` 与 `skills/herdr-bots/package.json`。改动后 `npm run build` 并与输入一起暂存；CI 在干净检出执行 `npm ci`、typecheck、全量测试与 bundle 校验。

- **CLI/配置/适配器**：同步 `src/commands/`、`src/workspace/skill-manual.ts`、`SKILL.md`、`references/`、README/AGENTS；launch/config/trust 同步 `src/config/{launch,launch-env,local-config,project-trust}.ts`、`src/commands/config.ts`、`assets/schemas/config.schema.json` 及配置测试；Adapter 实现 `src/adapters/<cli>.ts` 的 `AgentAdapter`（加载顺序 `.herdr-bots/adapters/<cli>.local.{mjs,js}` → `<cli>.{mjs,js}` → 内置）与测试/文档；AGY 去重 `cwd` 原生规则，物化 `PreToolUse`/上下文、镜像 Skills、拆分 >20 KB 提示，Codex 在 `spawn=forbidden` 时传 `--disable multi_agent`。
- **资产/打包/前端/Skill 清单**：`npm run build` 确认 `scripts/assets/` 与源一致；运行 `test/skill-bundle*.test.ts`、`test/skill-package.test.ts`、`test/board-ui*.test.ts` 与 `check:bundle`。
- **Skills/Tools/Board/Runner**：同步 `src/workspace/skills.ts`、`src/tools/`、`src/board/`、`src/board-ui/`、`src/runner/`、commands/Schema/手册；运行 `test/skills-tools.test.ts`、`test/global-docs.test.ts`、`test/schema-descriptions.test.ts`、`test/board-*.test.ts`、架构护栏测试、`test/local-cli-e2e.test.ts`、`test/windows-launchers.test.ts`、`test/global-workspace.test.ts`、`test/board-default.test.ts`；Windows 真机由 `test/windows-regression.mjs` 覆盖。

## 开发与验证标准

Node.js `>= 22.19`（原生 `node:test` + TypeScript ESM；TUI/前端依赖仅 `devDependencies`）。门禁：`npm run typecheck`、`npm run build`、`npm test`（自动 build 后串行运行 `test/*.test.ts`，含隔离副本、懒加载与真实 `hc` PTY 冒烟）、`npm run check:bundle`。

- `test/support/isolated-env.mjs` 预载清理继承的 `BOTS_*`/`HERDR_BOTS_HOME`/`HC_TERMINAL_ID`/`HC_SCOPE` 并设隔离 `BOTS_BOARD_PORT`。涉及 runner/适配器/打包/Skill 清单文档时，确保 `test/local-cli-e2e.test.ts`、`test/skill-package.test.ts`、`test/windows-launchers.test.ts`、`test/global-workspace.test.ts` 与独立副本测试通过。
- `hc` 测试终端必须在 `finally` 中 `hc kill` + `hc rm`，结束后 `hc ls --all --table` 无残留；不测真实看板的 E2E 显式传 `--no-board` 或隔离 `PATH`。`npm test` 用 `--test-concurrency=1`，不操作真实 4317 看板或无关终端。
- `.worktrees/` 仅放 Git 工作树，`.scratch/` 仅放过程文档/简报/回执，均只写本机 `.git/info/exclude`。受版本管理文件通用、项目无关，不混入本机路径或私有服务名。中文说明与 `README.md` 用简体中文，`README.en.md` 同步英文；CLI 输出、测试、标识符、配置键、路径保持英文。文档/注释/commit/交付说明只正向描述当前行为。
