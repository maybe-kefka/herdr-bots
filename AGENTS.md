# herdr-bots · Agent 开发指南

仓根 `npm run bots`/`npm run board` 分别执行 `skills/herdr-bots/scripts/bots.mjs` 和 `skills/herdr-bots/scripts/board.mjs`。会话用 `bots --skill`，全册用 `bots --skill --all`。遵循 [GLOSSARY.md](GLOSSARY.md)、[docs/adr/](docs/adr/)。

## 项目任务分配

supervisor 对话、授权、验收（`--bg --async`），coordinator 任 iteration leader，router 只读路由、征询与拆分。设计 designer，咨询审查 matt（rw，只读 `--mode ro`），研究 researcher，评估 evolution，迭代 iteration。协作用 `bots reply`/`send`/`close`，纯 watcher `--rm`。

## 架构红线（8 条）

1. **Harness边界**：`Agent = LLM + Harness`，上下文/规则/能力按任务隔离在 `.herdr-bots/bots/<name>/`。唯一公开 Skill 为 `skills/herdr-bots/`，`assets/templates/` 为内部模板。
2. **Zero Global State**：工作区按 `--home`/`-g/--global`（互斥）→ `$HERDR_BOTS_HOME` → 最近祖先 `.herdr-bots/` 解析；`~/.herdr-bots/` 只作显式个人工作区，普通项目跳过且不静默回退；不读写 `~/.config/herdr-bots` 等全局目录；个人工作区共享 Bot 写边界限于 `~/.herdr-bots/`。Board `defaultWorkspace` 初始为宿主工作区，可配置/API/侧栏切换且只改注册关系。
3. **零项目安装**　复制完整 Skill，长期直用 Node 双入口，默认不装全局 CLI。[引导](skills/herdr-bots/SKILL.md)须分别同意后成对注册宿主脚本、安装全局 `bots`、初始化工作区。`setup` 幂等，只写 `.herdr-bots/`，保留用户文件、宿主清单、锁文件与 `PATH`。`skills/herdr-bots/package.json` 设 `private=true`、零依赖、无钩子、仅 `bin.bots`，禁止发布。查 `npm prefix -g`，备份冲突，禁 `--force`。纯会话 `PATH` 首项 `runtime/bin-core/` 仅含 `bots`，保留可信 `runtime/bin/bots`。任务会话用 `runtime/bin/` 双命令。Windows 生成代码页无关 `bots.cmd`/`herdr-bots-launcher.ps1`。跨 linked worktree 用 `runtime/bin-alt/<hash>/`；`resolve` 只读预览 `sessionProfile`/`sessionRulesPath`，`run` 按画像/规则散列落盘。`BOTS_SESSION_PROFILE` 仅展示。
4. **不劫持编码 CLI 全局配置**：不覆盖 `HOME`、`PI_CODING_AGENT_DIR`、`--agent-dir` 等；`launch.env` 拦截系统目录、会话身份与权限保留变量。
5. **`spawn`/`launch`**：`spawn` 支持 `false`/`true`/`"self"`/`"global"`/白名单；校验实时与 `BOTS_CURRENT_SPAWN`、`ro` 不扩权。`launch`/信任策略：`launches.<name>` 存完整配置；`defaults.launch`/`bots[ref].launch`/`roles[team/role].launch` 写内联配置或名称，按 `--launch` → role → bot → default 命中。`--launch`/`--cli` 互斥并支持 `--fallback`/`--provider`/`--model`/`--thinking`，fallback 校验未知引用/循环。`trust` 仅设在 `defaults`/Bot/角色；Pi 用 `--approve`/`--no-approve`，AGY 为实际 cwd 授予单次信任并拒绝 `trust=never`。静态 `launch.args` 严格校验；运行时 `-- <cli-args...>` 允许延续/常规参数，拒绝绕过信任/权限/沙箱/工具/模型/上下文/会话隔离参数及 `--ephemeral`。
6. **上下文主体与写权限边界**：四主体 `repo`/`bot`/`team`/`role` 共用四件套（`AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`；Bot 兼容 `memory.local.md`）。`packages/bots/src/workspace/context-subjects.ts` 以 `ContextSubject` 判别联合与 `buildContextSubjectStack` 建栈，`collectSubjectPrompts` 按 `session → bot → repo → team → role` 输出（shared 先于 local）。技能按名去重 `cwd < repo < bot < team < role`（`bots-cli` 独立）；role 自动发现 `roles/<role>/{skills,tools}/`；工具按 `repo < bot < team < role`（同层 `*.local.*` 覆盖，最终 `ro` 拒 `rw`），team 只加载点名项；`cwd` 禁扫 `cwd/tools`。单 Bot/查询默认调用目录，`--cwd` 覆盖；受控写限所属仓 `cwd`，`bots memory` 强制 `*.local.*`；启动透传 `BOTS_CURRENT_MODE`，有工具仅注 `<available_tools>`，类型在 `assets/types/tool.d.ts`。
7. **Bot 与 Team**　`bots setup`/`bots init` 限三种基础模板。Handler 用 `board setup`/`board init`。`board task handlers` 按工作区列 `taskHandler`。必选 `--handler`（含 router），`--workspace` 指来源，`--cwd` 定执行目录（ADR 0004）。Agent 默认查本人，`board task ls --all` 查全部。仅当前 Owner（`HC_TERMINAL_ID`）决策，`handoff` 增 `ownerEpoch`，有运行中 Worker 须 `--force`。Worker 向启动者回报。角色 spawn 对角色/`team:<name>` 检环、收窄权限。`teams.local/` 优先。
   常驻 Owner 收 `[TASK_DIGEST]` 用 `board task use <id>` 切入，stale 时重选或单次传 `--task-id`。需决策用 `board ask --field`，独占 Owner 和当届运行中 Worker 继承 `$BOTS_TASK_ID`。进展用 `board task reply --message`，阶段或最终交付用 `--result`。已读仍待回应，逐项 `--ack <eventId>`（ADR 0006）。
8. **Board 单实例与防停转**　纯编排仅注入 `bots`/`bots-cli`。Owner 与绑定 Worker 另有 `board`/`board-cli`。Owner 用 `board task run`/`board task team`，Worker 用 `board reply`，验收后 `board close`。`board ask`/`board inbox`/`board artifact`/`board task` 用已运行 API，离线共享 `.herdr-bots/runtime/board/board.db`。仅协作命令用 `--no-board`/`board: false`/`BOTS_NO_BOARD=1` 跳过发现连接。断线先核实写入。`board start --api-only` 提供 HTTP/SSE。后台 `--no-parent --outlive-parent --no-notify --rm`。前台保留宿主 `kind`，退出/SIGINT/SIGTERM 恢复标签。`bots exec` 支持 `--wait [--timeout]`、归属校验 `ls/log/stop`，日志在 `runtime/jobs`，`hc` 下 `kind=job` 自动 `--rm` 并发 `[JOB]`。Board 从 `hc`、Ask、`bots.*` 恢复。等待集（含 `reply_to`/排队回报）空且持续空闲先 `[HARNESS_NUDGE]` 再 `[STALLED]`，异常 `[CRASHED]`，全 run 静止去重 `[RUN_STALLED]`。定时器 unref，stop 清理。Codex 传 `--disable multi_agent`，Pi 排除 subagent，AGY `PreToolUse` 拦截 `ask_question`/`schedule`/`IsDaemon` 严格为真 `run_command`/含 `ArtifactMetadata` 的 `write_file`/`edit_file`。

停旧写入方及 Board，备份 `.herdr-bots/`，`board migrate --dry-run --json`、`board migrate --json`，核验后重启。首次读库迁移（ADR 0008）。

Ask、Task、`reply`/`send` 共用 `packages/hc` 目标 FIFO。Board 状态与原件同事务入队，出队复核任期，按任务分段。`queued` 保留 `id` 等待，Board 重启续投。`unknown` 先核实未送达。跨任务先入 Timeline，送达后按提交序号与任期更新。确证离线才重启 Owner。切入后逐项提醒，派工仍计；默认空闲 9 秒每项至多一次。

## 源码与产物映射

| 路径 | 角色与维护规则 |
| --- | --- |
| `packages/bots`、`packages/cli` | 编排库与 CLI。跨包只走 `exports`。路径见 `packages/bots/src/workspace/paths.ts`。 |
| `packages/collab/src/` | 协作领域、SQLite WAL 存储/迁移与 Task/Ask/Artifact/Outbox/观察/Liveness 用例。 |
| `packages/board/src/` | 鉴权/发现/CLI/TUI/HTTP/SSE 与进程/终端适配；`board/src/store/` 已清零。TUI 不依赖 server；常驻 Event Flow 仅展示本任务（ADR 0007）。 |
| `packages/board-ui/src/` | FSD Preact，`test/board-ui-architecture.test.ts` 检查层序与 Tailwind 入口。 |
| `assets/`、`skills/herdr-bots/` | 资产源 `assets/`。手写 `SKILL.md`/`references/`，生成 `scripts/**`、`package.json`。 |

`packages/hc`/`packages/protocol` 独立。`scripts/bundle-skill.mjs` 离线打包，编排禁引看板/`packages/collab`。根依赖 4 项。`packages/bots/src/runner/launchers.ts` 生成 shim。

## 分发包一致性与改动联动

开发用 `npm ci`，离线加 `--offline`/复制独立 `node_modules`。经授权 `npm run hooks:install` 启用 `.githooks/pre-commit`（恢复 `git config --local --unset core.hooksPath`）。`npm run build` 后暂存，`npm run check:bundle` 逐字节校验。

- **CLI/配置/适配器** 同步 `packages/cli/src/commands/`、`packages/cli/src/skill-manual.ts`、`assets/{bots-cli,board-cli}/SKILL.md`、`assets/*session-rules.md`、分发手册、`packages/bots/src/config/`、Schema 与测试。适配器在 `packages/bots/src/adapters/` 实现 `AgentAdapter`，按本地覆盖/工作区/内置顺序加载。AGY 去重 cwd 规则，物化 `PreToolUse`/上下文、镜像 Skills、拆分 >20 KB 提示。
- **资产/前端/Skill**：`npm run build` 确认 `scripts/assets/` 与源一致；运行 `test/skill-bundle*.test.ts`、`test/skill-package.test.ts`、`test/board-ui*.test.ts`、`test/board-*-offline-ui.test.ts`、`test/task-*-ui.test.ts`/`check:bundle`。
- **技能与启动** 查 `packages/bots/src/workspace/skills.ts`、`packages/bots/src/tools/`、`packages/bots/src/runner/`。运行 `test/skills-tools.test.ts`、`test/global-docs.test.ts`、`test/subject-contract.test.ts`、`test/default-cwd.test.ts`。Windows `test/windows-regression.mjs`。

## 开发与验证标准

七包 DAG、500 行上限与独立打包见 `test/backend-architecture.test.ts`、`test/monorepo-bots-cli.test.ts`。

Node.js `>= 22.19`，`node:test` + TS ESM。TUI、前端、质量工具仅 `devDependencies`。门禁用 `npm run`。

- L1 `test:changed`、构建后 `smoke:ui`。
- L2 `npm run lint`（零警告、禁类型逃生/内联豁免）、`typecheck`、`build`、`npm test`、`check:bundle`、`audit:diff`、`check:diff-coverage`。
- L3 属性测试、`test:mutate`。

### 测试隔离与交付

- `test/support/isolated-env.mjs` 隔离会话身份、工作区/看板端口。改 runner/适配器/打包/清单文档过 `test/local-cli-e2e.test.ts`、`test/skill-package.test.ts`、`test/windows-launchers.test.ts`、`test/global-workspace.test.ts`。
- `hc` 测试在 `finally` 中 `hc kill` + `hc rm`。E2E 除真实看板外隔离 `PATH`。`npm test` 先构建，`test:only` 复用构建。共享 hc 串行，避开 4317。
- `.worktrees/`、`.scratch/` 写 `.git/info/exclude`；版本文件不含本机路径/私有服务名；`README.md` 中文、`README.en.md` 英文，CLI/代码/测试英文。**Code is Truth**，见 [coding-standards.md](docs/agents/coding-standards.md)、[subject-contract.md](docs/agents/subject-contract.md)。

## Agent skills

- [Issue tracker](docs/agents/issue-tracker.md) 使用 `.scratch/<feature-slug>/`。
- [Domain docs](docs/agents/domain.md) 采用 single-context。