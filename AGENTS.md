# herdr-bots · Agent 开发指南

本仓库既是 `herdr-bots`（`Simple Harness, Bots Anywhere.`）的开发仓和自包含 Agent Skill 分发仓，也是日常使用和验证产品的试验场。

## 在本仓库使用 herdr-bots

日常使用遵循普通项目的安装、配置和启动流程。从仓库根目录使用对外交付的 `skills/herdr-bots/` 安装项目 CLI，通过 `./.herdr-bots/bin/bots` 管理工作区、创建和运行 Bot。由它启动的 Agent 直接使用 `bots`。源码入口和 `dist/` 用于开发调试，用户流程验收以打包后的 Skill 和项目 CLI 为准。

```bash
bash skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots setup --with-console --with-coordinator --ignore-repos --extends ./config.example.jsonc
./.herdr-bots/bin/bots doctor
./.herdr-bots/bin/bots console --resolve
./.herdr-bots/bin/bots coord --resolve
```

本仓已有 `package.json` 的 `bots` 脚本，开发构建后可用 `npm run bots -- console --resolve` 预览，`npm run bots -- console` 启动。用户流程验收仍使用打包 CLI。

预览通过后，用 `./.herdr-bots/bin/bots console` 启动长期对话，或用 `./.herdr-bots/bin/bots coord` 直接推进单个项目。项目共享的 Bot 和配置示例维护在 `.herdr-bots/bots/` 与 `.herdr-bots/config.example.jsonc`，本机覆盖放在 Git 忽略的 `.herdr-bots/config.local.jsonc`。改动源码或随包资产后先执行 `npm run build`，再用项目 CLI 复验受影响的流程。

## 项目任务分配

Console 负责长期对话、消歧、明确授权、补齐验收条件和核实交付。仅在用户授权委派时，用 `--bg --async` 直接派给执行者、Coordinator 或 Team，登记后立即交还对话。Coordinator 读目标仓规则，按风险选择 L0–L3，直接执行或组织获准协作，继续担任 iteration 的 leader。同一任务由原负责人推进，子级用 `hc send` 向核实后的现有 owner 回报。独立运行时可用 `matt` 的 `ask-matt` 澄清需求、选择工程流程、建模、诊断、TDD 与重构，咨询和独立审查使用 `--mode ro`。整轮工程迭代通过 [iteration Team](.herdr-bots/teams/iteration/README.md) 启动。团队内按当前角色的派发列表执行。

## 核心理念与架构不变量

所有设计与改动必须守住以下红线（完整范式见 [`docs/PARADIGM.md`](docs/PARADIGM.md)）：

1. **Harness 工程化边界**：`Agent = LLM + Harness`，Harness 由**可发现上下文 + 规则 + 能力**整体构成，按任务边界隔离在 `.herdr-bots/bots/<name>/` 中。本仓对外交付的唯一公开 Skill 是 [`skills/herdr-bots/`](skills/herdr-bots/)；内部注入的指针 Skill（`assets/bots-cli/`）与内置 Bot 模板（`assets/templates/`）作为运行时资产随包打包，不平铺到公开 `skills/` 根目录。
2. **Zero Global State（零全局状态）**：工作区解析严格按显式 `--home` 或 `-g/--global`（二者互斥）→ 进程级 `$HERDR_BOTS_HOME` → 最近祖先 `.herdr-bots/`；家目录下的 `~/.herdr-bots/` 是显式个人工作区，普通项目的祖先发现跳过它，绝不读写 `~/.config/herdr-bots` 等全局配置文件，绝不静默回退到 `~/.herdr-bots`。个人工作区的共享 Bot 写边界限于 `~/.herdr-bots/` 内，不扩展到整个家目录。
3. **Zero Global Install（零全局安装）**：项目内运行 `install.sh`/`install.mjs` 默认仅链接 `<project>/.herdr-bots/bin/bots` 并维护 `.herdr-bots/.gitignore`，绝不修改宿主根 `.gitignore` 或写入 `~/.local/bin/bots`（仅用户级 Skill 目录或显式 `-g`/`--global` 时启用用户入口）。全局与项目安装都在受管位置写入清单（全局复制 CLI、adapters、assets 与 references 到用户专用目录并记录来源清单，项目在启动器目录记录 `.herdr-bots-install.json`）；源 Skill 删除后全局入口仍可用，重跑安装器更新，Unix 生成一个 `bots`、Windows 同目录生成 `bots`（Git Bash/POSIX shell 兼容）、`bots.cmd` 与内部 ASCII 辅助脚本 `herdr-bots-launcher.ps1` 指向同一 CLI，`bots.cmd` 必须与代码页无关、保持控制台/参数/cwd/真实退出码并支持自删除卸载；Windows 安装提示分别给出交互 cmd、批处理 `.cmd`（`%%` 仅用于 `.cmd`）与 PowerShell 形式；卸载只删除清单确认且未改动的入口与专用资产，并以兼容例外识别指向 `herdr-bots/.../scripts/bots.mjs` 的旧版全局官方符号链接（不触碰目标 Skill），旧式无清单项目入口仅按当前 Skill 目标或生成内容识别；保护外来同名文件、修改过的文件、工作区、记忆、Skill 本体与 `PATH`。`run` / `console` / `coord` 启动子进程时通过 `<callerHome>/.herdr-bots/runtime/bin/bots` 原子 shim 与 `PATH` 前置透传（覆盖前台与 `hc run --bg`；Windows 复用同一套 `bots`/`bots.cmd`/辅助脚本构建器），`--resolve` 干跑保持严格只读。
4. **不劫持编码 CLI 全局配置**：适配任何 Agent CLI 时，绝不覆盖 `HOME` 或全局配置目录（如 `PI_CODING_AGENT_DIR` / `--agent-dir`），以免丢失用户鉴权、模型配置与 MCP；应使用正交 CLI 参数或隔离的会话目录/合成提示文件。
5. **基础上下文与写权限边界**：严格维护 `cwd`（目标仓最高事实源）+ `bot`（`AGENTS.md` / `AGENTS.local.md` / `skills/`）+ `repo`（`.herdr-bots/repos/<repo-path>/`，穿透 Git worktree 定位主仓）三层合成。受控 `bots/` 写操作仅允许在所属仓库 `cwd` 内执行；`bots memory` 强制 `*.local.*` 命名；跨仓调用 `<peer>:<bot>` 的会话必须隔离在调用方的 `runtime/sessions/`。
6. **Bot 与 Team**：Bot 应能独立运行。编排、协作契约和验收脚本归属 `teams/<name>/`。团队运行叠加 Team 和当前 Role 指令及显式选中的团队技能，权限只可收窄。`teams.local/` 同名覆盖共享团队。Bot、Team 和 Role 的本地指令统一使用 `AGENTS.local.md`。

## 源码与构建产物映射（重要）

| 路径 | 角色 | 维护规则 |
| --- | --- | --- |
| `src/` | TypeScript ESM 源码（`cli.ts`、`install.ts`、`commands/`、`core/`、`adapters/`、`types.ts`） | 唯一代码事实源 |
| `assets/` | 随包资产（`bots-cli/SKILL.md`、`config.example.jsonc`、`templates/console/`、`templates/coordinator/`） | 唯一资产事实源 |
| `skills/herdr-bots/SKILL.md`、`references/`、`scripts/install.sh` | 手写 Skill 说明与离线安装 Bash 入口 | 直接编辑维护 |
| `dist/` | `tsc` 编译输出（已 `.gitignore`） | 由 `npm run build` 生成 |
| `skills/herdr-bots/scripts/bots.mjs`、`scripts/install.mjs`、`scripts/adapters/*.mjs`、`scripts/assets/` | 受版本管理的零依赖离线分发包 | **禁止手改**；改动 `src/` 或 `assets/` 后必须运行 `npm run build` 重新生成并一并提交 |

> 注意：`scripts/bundle-skill.mjs` 使用 `esbuild`（`mainFields: ["module", "main"]`，避免 `jsonc-parser` 落入 UMD 分支）打包单文件 `bots.mjs`、跨平台安装器 `install.mjs`、独立零共享 chunk 的 `scripts/adapters/*.mjs`，并镜像同步 `assets/`。`scripts/install.sh` 委托同目录 `install.mjs`，保留 Bash 兼容选项与逻辑路径语义。

## 分发包一致性

- 开发仓用 `npm ci` 安装锁定依赖。经授权执行 `npm run hooks:install` 显式启用本仓 `.githooks/pre-commit`，安装前核对 `git config --show-origin --get-all core.hooksPath` 和默认 hooks 目录。遇到冲突保留已有配置，手动整合。恢复默认配置用 `git config --local --unset core.hooksPath`。
- 涉及源码、资产、打包脚本、版本与依赖清单、锁文件、TypeScript 配置或分发脚本目录的提交会触发校验。`npm run check:bundle` 可独立执行同一校验，使用现有依赖与 Git 当前索引在临时目录重建，比对 CLI、独立 Adapter 和镜像资产。校验全程离线，保留工作树和索引。
- 改动后运行 `npm run build`，核对新增、修改、删除的产物，按授权与对应输入一起暂存。部分暂存时以 `git diff --cached` 和 `npm run check:bundle` 为准。调整构建输入或输出路径时同步维护 hook 触发范围、校验脚本、工作流和 `test/skill-bundle.test.ts`。
- push 和 PR 的 GitHub Actions 在干净检出上执行 `npm ci`、类型检查和全量测试。安装与测试都会构建，因此 CI 还会从原始索引重新校验，并核查构建后分发目录的变更和未跟踪文件。

## 改动联动清单

- **新增/修改 CLI 命令或选项**：同步更新 `src/commands/`、`src/core/skill-manual.ts`（`bots --skill`）、`skills/herdr-bots/SKILL.md`、`skills/herdr-bots/references/`；涉及核心用法时同步精简更新 `README.md` 与 `README.en.md`。
- **新增/修改内置 CLI Adapter**：在 `src/adapters/<cli>.ts` 实现 `AgentAdapter` 接口（遵循动态加载优先级：`.herdr-bots/adapters/<cli>.local.{mjs,js}` → `<cli>.{mjs,js}` → 内置 adapter），补齐 `test/adapter-registry.test.ts` 与 `test/repo-and-adapters.test.ts`，接口或前提条件变更时同步 [`skills/herdr-bots/references/how-to-adapt-new-cli.md`](skills/herdr-bots/references/how-to-adapt-new-cli.md)。
- **修改 `assets/bots-cli/`、`assets/templates/`、`assets/config.example.jsonc`**：改动源目录后执行 `npm run build`，确保 `skills/herdr-bots/scripts/assets/` 与源文件完全一致。

## 开发与验证标准

环境要求：Node.js `>= 20`（当前采用 Node 原生 `node:test` 与 TypeScript ESM）；后台 E2E 测试在宿主机存在 `hc` 时自动运行。

```bash
npm run typecheck   # tsc --noEmit 类型检查
npm run build       # 编译 dist/ + 打包自包含 skill (bots.mjs / adapters / assets)
npm test            # 自动 build 后运行 test/*.test.ts 全部单测与 E2E smoke
```

测试与卫生纪律：
- 修改 `install.sh`、`install.ts`、`global-install.ts`、`runner.ts`、`paths.ts`、adapter 或打包脚本后，必须确保 `test/local-cli-e2e.test.ts`（脱离仓库副本、清洗 `PATH` 零全局 `bots`、worktree 穿透、真实 `hc run --bg`）、`test/global-install.test.ts`、`test/global-workspace.test.ts` 与独立副本测试全部通过。
- 任何调用 `hc` 启动的测试终端必须在 `finally` 中 `hc kill` + `hc rm`，验证结束后确认 `hc ls --all --table` 无测试残留。
- 临时 scratch 或 worktree（如 `.scratch/`、`.worktrees/`）只能写入本机 `.git/info/exclude`，禁止写入仓库 `.gitignore` 或进入受控文件。
- 受版本管理文件必须保持完全通用与项目无关，禁止混入本机绝对路径、私有代理/模型服务名或业务项目名。

## 协作与交付风格

- **语言**：面向中文用户的分析、说明、注释与默认 [`README.md`](README.md) 使用简体中文，[`README.en.md`](README.en.md) 保持英文同步；CLI 输出、测试、代码标识符、配置键与路径保持英文原文。
- **No Negative Echo**：最终代码注释、文档、commit 信息与交付说明只从正向描述当前采用的设计与真实行为，不残留会话中的否决记录或中间试错。
