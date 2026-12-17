<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

基于自包含 `.herdr-bots/` 的多 Agent Harness 运行器、三层上下文合成器与跨仓 Bot 调度工具，面向 [`herdr-core`](https://github.com/herdr-ai/herdr-core)（`hc`）。

![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![Agents](https://img.shields.io/badge/agents-pi%20%7C%20agy%20%7C%20codex%20%7C%20claude%20%7C%20custom-6E56CF)
![Zero Global State](https://img.shields.io/badge/state-zero%20global%20config-0EA5E9)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

**简体中文** · [English](README.en.md)

[理念](#理念harness-工程化) · [快速开始](#快速开始) · [工作区结构](#工作区结构) · [常用命令](#常用命令) · [文档与 Skill](#文档与-skill)

</div>

---

## 理念：Harness 工程化

> **LLM 不需要 Bot；Agent 需要的是被隔离的 Harness——由可发现的上下文、规则与能力共同构成的整体。**

Skill 与 `AGENTS.md` 跟着项目走是正确的默认实践，但把所有技能平铺在 `.agents/skills/` 下会撞上两个现实问题：

1. **交付技能与开发技能混杂** — 就像 `npm` 必须区分 `dependencies` 与 `devDependencies`，项目**对外产出**的技能不应和**开发本项目**用的工艺技能（`tdd`、`code-review`、`grilling`、`retro`）混在一起。
2. **平铺导致 Agent 混淆** — 即便在同一个仓库里，规划、编码、审查、排障所需的上下文、规则与权限各不相同甚至互相冲突；全部平铺在仓根会引发触发竞争、注意力稀释与权限越界。

传统软件工程通过**代码架构**（后端 DDD、前端 FSD）解决复杂度。在 vibe coding 时代，人真正应该关注的是工程的再上一级——**Harness 工程化**。在 `herdr-bots` 中，**Bot 不是拟人角色，而是一个可隔离、可组合的 Harness 单元（`上下文 + 规则 + 能力`）**。

| 现实问题 | 传统软件工程 | Harness 工程化（`herdr-bots`） |
| --- | --- | --- |
| 产物与开发工具混杂 | `dependencies` vs `devDependencies` | 交付技能纯净留在 `skills/` / `.agents/skills/`；开发与工作流技能收口至 `.herdr-bots/bots/<name>/skills/` |
| 全局平铺导致混淆 | **DDD**（限界上下文）/ **FSD**（特性切片） | **隔离的 Bot Harness** — 按任务边界挂载独立上下文、规则、技能白名单与工具护栏 |

完整范式论述见 [`docs/PARADIGM.md`](docs/PARADIGM.md)。

---

## 工作原理

```text
  cwd  (目标仓 / worktree)        ──▶  AGENTS.md + .agents/skills/         (领域最高事实源)
  bot  (.herdr-bots/bots/<name>)  ──▶  AGENTS.md + memory.local.md + skills/
  repo (.herdr-bots/repos/<id>)   ──▶  AGENTS.md + skills/                 (自动穿透 worktree 命中主仓)
                                                │
                                                ▼
                                bots run <bot-ref> [--cwd <dir>] [--bg]
                                                │
                                                ▼
                                  pi · agy · codex · claude · custom
```

零全局状态：工作区严格按 `--home` → 进程级 `$HERDR_BOTS_HOME` → 最近祖先 `.herdr-bots/` 解析，同一台主机上任意多个仓库互不影响。

---

## 快速开始

依赖 **Node.js `>= 20`**、**`hc`**（后台 `--bg` 托管所需）及至少一个编码 CLI。

将 [Skill](skills/herdr-bots/) 整体复制到 `.agents/skills/herdr-bots/`，在项目根目录执行以下命令。

```bash
bash .agents/skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots setup --with-coordinator
# 根据所用编码 CLI 配置 .herdr-bots/routing.jsonc
./.herdr-bots/bin/bots doctor
./.herdr-bots/bin/bots coord
```

**无需全局安装。** 在终端使用 `./.herdr-bots/bin/bots`，也可跳过安装，直接执行 `node .agents/skills/herdr-bots/scripts/bots.mjs`。`coord` 和 `run` 会把调用方的 CLI 加入子进程的 `PATH` 并传递工作区，跨仓、worktree 和 `hc run --bg` 会话中都能直接使用 `bots`。如需用户级链接，可用 `install.sh --global`，详见[安装说明](skills/herdr-bots/references/install-and-setup.md)。

---

## 工作区结构

```text
<repo>/.herdr-bots/
├── .gitignore                 # 自管理忽略规则：routing.jsonc, bin/, runtime/, bots.local/, *.local.* (+ repos/)
├── bin/bots                   # [忽略] 可选的项目 CLI 链接
├── bots/<name>/               # [受控] bot.jsonc、AGENTS.md、skills/，可选 memory.local.md [忽略]
├── bots.local/<name>/         # [忽略] 本机私有 Bot（同名覆盖 bots/<name>/）
├── adapters/<cli>.mjs         # [可选] 自定义 CLI 适配器（或忽略的 <cli>.local.mjs）
├── repos/<repo-path>/         # [可选] 外部目标仓跨会话记忆（AGENTS.md + skills/）
├── peers(.local).jsonc        # [可选] 跨仓别名映射
├── routing.example.jsonc      # [受控] 模型路由模板
├── routing.jsonc              # [忽略] 本机 CLI/模型绑定（支持 "extends" 继承）
└── runtime/                   # [忽略] CLI 启动脚本、会话历史与合成指令缓存
```

**跨仓调用 Bot**：直接按路径调用（`bots run ../coordinator-home:reviewer --cwd .`）或在 `peers(.local).jsonc` 定义别名（`bots run coord:reviewer --cwd .`），会话自动隔离在调用方的 `runtime/sessions/`。

**适配新 CLI**：在 `.herdr-bots/adapters/<cli>.mjs` 放入 ESM 适配器并在 `routing.jsonc` 指定 `"cli": "<cli>"`，无需重新打包。接口规范与前提条件见 [`how-to-adapt-new-cli.md`](skills/herdr-bots/references/how-to-adapt-new-cli.md)。

---

## 常用命令

随时运行 `bots --skill` 查看最新 Agent 手册，或 `bots <cmd> --help` 查看完整参数。

| 命令 | 说明 |
| --- | --- |
| `bots setup` | 初始化 `.herdr-bots/`（`--with-coordinator`、`--extends`、`--ignore-repos`） |
| `bots coord` | 快捷在当前目录启动 root `coordinator`（`--bot <ref>`、`--resolve`、`--bg`） |
| `bots doctor` / `bots adapters` | 检查工作区、`hc`、路由、Bot、Peer 与全部 CLI 适配器 |
| `bots ls` / `bots peers` | 查看 Bot 清单（含解析后路由）与跨仓别名 |
| `bots init <name>` | 创建 Bot 骨架（`--template coordinator`、`--local`） |
| `bots resolve` / `bots run <bot-ref>` | 预览或启动本地/跨仓 Bot（前景交互或 `--bg` 经 `hc` 托管） |
| `bots repo <ls\|path\|read\|write>` | 读写目标仓跨会话记忆（`.herdr-bots/repos/<repo-path>/`） |
| `bots memory <path\|read\|write>` | 读写 Bot 本机长期记忆（`<bot>/memory.local.md`） |
| `bots doc <read\|write> <bot-ref>` | 读写 Bot 定义文档（修改受控 `bots/` 需在其所属仓库内执行） |

---

## 文档与 Skill

- **范式设计**：[`docs/PARADIGM.md`](docs/PARADIGM.md)
- **自包含 Agent Skill**：[`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) — 内置 `SKILL.md`、`scripts/bots.mjs`、独立 `scripts/adapters/*.mjs`、`scripts/assets/`、`scripts/install.sh` 与 [`references/`](skills/herdr-bots/references/install-and-setup.md)
- **开发验证**：`npm install && npm run typecheck && npm test && npm run build`

## License

MIT
