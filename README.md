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
  bot  (.herdr-bots/bots/<name>)  ──▶  AGENTS.md + AGENTS.local.md + skills/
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
./.herdr-bots/bin/bots setup --with-console --with-coordinator
# 根据所用编码 CLI 配置 .herdr-bots/config.local.jsonc
./.herdr-bots/bin/bots doctor
./.herdr-bots/bin/bots console --resolve
./.herdr-bots/bin/bots console
```

**无需全局安装。** 在终端使用 `./.herdr-bots/bin/bots`，也可跳过安装，直接执行 `node .agents/skills/herdr-bots/scripts/bots.mjs`。`console`、`coord` 和 `run` 会把调用方的 CLI 加入子进程的 `PATH` 并传递工作区，跨仓、worktree 和 `hc run --bg` 会话中都能直接使用 `bots`。如需用户级链接，可用 `install.sh --global`，详见[安装说明](skills/herdr-bots/references/install-and-setup.md)。

---

每次启动都会注入随 CLI 分发的会话规则，提示所有 Bot 将耗时命令放到后台、按通知恢复。用 `bots resolve` 查看 `[session]`。关闭上下文或技能仍保留这层规则。规则通过提示词生效，命令调度由 Bot 执行。

由模型引导 setup 时，会检查仓库已有的脚本入口并给出对应包管理器的启动命令。需要新增时先展示目标文件和命令，获得明确同意后才编辑。没有脚本机制则跳过。`bots setup` 自身保持非交互，保留宿主清单。详见[可选脚本](skills/herdr-bots/references/install-and-setup.md#optional-repository-scripts)。

### 选择入口

- **`bots console`** 开启长期对话。Console 消除歧义，补齐验收条件，获准后直接异步派给执行者、Coordinator 或 Team 的 leader。确认排队后立即交还对话，收到回报再核实证据并向用户交付。
- **`bots coord`** 直接推进一个项目。Coordinator 先读目标仓规则，按风险选择 L0–L3，直接执行或组织获准协作。在本仓的 iteration Team 中，它仍是 leader。

两个开关可单独使用。已有工作区用 `bots setup --with-console` 增加入口，已有 Bot 目录和本地记忆保持原样。Pi 分别使用 `runtime/sessions/console/` 和 `runtime/sessions/coordinator/`，保留历史会话。两个 Bot 默认使用 `architecture` 路由，本机覆盖写入 `config.local.jsonc` 的 `bots.console.route` 和 `bots.coordinator.route`。更新后重新启动相应入口。裸 `bots` 显示帮助。

## 工作区结构

```text
<repo>/.herdr-bots/
├── .gitignore                 # 自管理忽略规则：routing.jsonc, bin/, runtime/, bots.local/, teams.local/, *.local.* (+ repos/)
├── bin/bots                   # [忽略] 可选的项目 CLI 链接
├── bots/<name>/               # [受控] bot.jsonc、AGENTS.md、skills/，可选 AGENTS.local.md [忽略]
├── teams/<name>/              # 团队定义、公共指令、角色、技能与契约
├── teams.local/<name>/        # [忽略] 同名本机团队优先
├── bots.local/<name>/         # [忽略] 本机私有 Bot（同名覆盖 bots/<name>/）
├── adapters/<cli>.mjs         # [可选] 自定义 CLI 适配器（或忽略的 <cli>.local.mjs）
├── repos/<repo-path>/         # [可选] 外部目标仓跨会话记忆（AGENTS.md + skills/）
├── peers(.local).jsonc        # [可选] 跨仓别名映射
├── config.example.jsonc       # [受控] 共享配置示例
├── config.local.jsonc         # [忽略] 路由、运行默认值和单个 Bot 的覆盖
└── runtime/                   # [忽略] CLI 启动脚本、会话历史与合成指令缓存
```

Bot 可以独立运行，Team 将它们绑定到角色。每次启动从 leader 开始，各角色只加载所选团队技能。参见[团队配置指南](skills/herdr-bots/references/teams.md)。本仓的[迭代团队](.herdr-bots/teams/iteration/README.md)展示主控如何将一轮工作交给一个实现者，再由两个独立只读会话核对规范和需求。可用 `./.herdr-bots/bin/bots team resolve iteration --cwd <目标仓>` 预览。

**跨仓调用 Bot**：直接按路径调用（`bots run ../coordinator-home:reviewer --cwd .`）或在 `peers(.local).jsonc` 定义别名（`bots run coord:reviewer --cwd .`），会话自动隔离在调用方的 `runtime/sessions/`。

**本地配置**。在 `.herdr-bots/config.local.jsonc` 统一设置模型和上下文。下面的示例继承共享路由，默认关闭目标仓技能，单独指定 `reviewer` 的推理强度和技能。

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "extends": "./config.example.jsonc",
  "defaults": { "skills": { "cwd": false } },
  "bots": {
    "reviewer": {
      "route": { "cli": "pi", "thinking": "high" },
      "skills": { "cwd": ["code-review"] }
    }
  }
}
```

用 `routes` 按任务类型配置模型。`context` 和 `skills` 按 `cwd`、`bot`、`repo` 分别设置开关，技能还支持目录名列表。用 `bots resolve <bot-ref> --json` 查看生效值和来源。

Bot、Team 和角色的本机补充指令使用 `AGENTS.local.md`。Bot 仍兼容 `memory.local.md`，两者并存时优先新版。`bots setup --migrate` 备份并迁移仅有旧文件的 Bot。

已有 `routing.jsonc` 的工作区可继续使用。先运行 `bots doctor`，再用 `bots setup --migrate` 备份并合并旧配置。详见[继承与迁移说明](skills/herdr-bots/references/install-and-setup.md#upgrade-an-existing-workspace)。

**项目目录信任**。在调用方的 `config.local.jsonc` 中加入 `"trustedRoots": ["~/projects/example"]`，即可覆盖该目录下的仓库和工作树。请先核实这些目录中的扩展和项目配置。Pi 只在本次启动使用 `--approve`，全局配置和工具权限保持原样。用 `bots doctor` 检查目录和适配器，`bots resolve --json` 查看 `cliCommand.trust`。[按 Bot 和角色设置策略](skills/herdr-bots/references/install-and-setup.md#project-trust)。

**适配新 CLI**：在 `.herdr-bots/adapters/<cli>.mjs` 放入 ESM 适配器并在 `config.local.jsonc` 指定 `"cli": "<cli>"`，无需重新打包。接口规范与前提条件见 [`how-to-adapt-new-cli.md`](skills/herdr-bots/references/how-to-adapt-new-cli.md)。

---

## 异步交接

同一任务由原负责人继续推进。子级用 `hc get` 核实 owner，向现有终端 `hc send` 回报结果或阻塞。使用 `bots resolve` 预览，确认参数后派发。以下示例中的交接目录须已存在，监听文件须是本轮新文件。

```bash
bots run implementer --bg --async --cwd "$WT" --scope "$ROUND" \
  --brief "$SCRATCH/handoff.md"
```

返回的 target 和 watcher ID 表示已排队。启动遇到确认提示时，目标标记为 `delivery=blocked`。在原终端处理提示，watcher 会在恢复就绪后自动投递一次。默认保留 300 秒，可用 `--blocked-timeout <秒>` 调整。在 hc 内省略 `--watch` 时，投递成功静默，投递异常回报创建者。团队由 leader 验收内部交付，向委托方汇报最终结果或需要上级决定的阻塞。仅当直接受托方缺少回报渠道时才用 `--watch <文件>` 监听本级交付。投递后首个非空文件出现、目标阻塞、报错或退出会触发通知。收到通知再核对目标的 delivery 标签和交付证据。详见[异步交接](skills/herdr-bots/references/teams.md#asynchronous-handoff)。

## 常用命令

随时运行 `bots --skill` 查看最新 Agent 手册，或 `bots <cmd> --help` 查看完整参数。

| 命令 | 说明 |
| --- | --- |
| `bots setup` | 初始化 `.herdr-bots/`（`--with-console`、`--with-coordinator`、`--extends`、`--migrate`、`--ignore-repos`） |
| `bots team ls / show / init / resolve / run` | 管理团队、预览角色、启动 leader。成员通过 `bots resolve --role <角色>` 和 `bots run --role <角色>` 派发 |
| `bots console` | 在当前目录启动长期对话（`--bot <ref>`、`--resolve`、`--bg`） |
| `bots coord` | 启动项目协调器（`bots coord --resolve` 预览，别名 `bots coordinator`） |
| `bots doctor` / `bots adapters` | 检查工作区、`hc`、路由、Bot、Peer 与全部 CLI 适配器 |
| `bots ls` / `bots peers` | 查看 Bot 清单（含解析后路由）与跨仓别名 |
| `bots init <name>` | 创建 Bot 骨架（`--template console`、`--template coordinator`、`--local`） |
| `bots resolve` / `bots run <bot-ref>` | 预览或启动本地/跨仓 Bot（前景交互或 `--bg` 经 `hc` 托管） |
| `bots repo <ls\|path\|read\|write>` | 读写目标仓跨会话记忆（`.herdr-bots/repos/<repo-path>/`） |
| `bots memory <path\|read\|write>` | 读写 Bot 本机长期记忆（`<bot>/AGENTS.local.md`） |
| `bots doc <read\|write> <bot-ref>` | 读写 Bot 定义文档（修改受控 `bots/` 需在其所属仓库内执行） |

---

## 文档与 Skill

- **范式设计**：[`docs/PARADIGM.md`](docs/PARADIGM.md)
- **自包含 Agent Skill**：[`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) — 内置 `SKILL.md`、`scripts/bots.mjs`、独立 `scripts/adapters/*.mjs`、`scripts/assets/`、`scripts/install.sh` 与 [`references/`](skills/herdr-bots/references/install-and-setup.md)

## 开发与分发包校验

在开发仓执行 `npm ci`、`npm run typecheck` 和 `npm test`。安装依赖时的 `prepare` 和测试都会重建分发包。执行一次 `npm run hooks:install` 可在本仓启用 `.githooks/pre-commit`。安装可重复执行，遇到已有的其他 `core.hooksPath` 或自定义 Git hooks 会停止，方便手动整合。恢复默认配置可执行 `git config --local --unset core.hooksPath`。

提交涉及 `src/`、`assets/`、打包脚本、`tsconfig.json`、版本或依赖清单、锁文件、`skills/herdr-bots/scripts/` 时，hook 使用已安装的依赖，在临时目录离线重建 Git 暂存快照。它只报告差异，保留索引和工作树。也可随时执行 `npm run check:bundle` 校验暂存内容。

若校验失败，先确认本次要提交的输入，运行 `npm run build`，核对并暂存对应的 `bots.mjs`、`adapters/` 和 `assets/` 的新增、修改及删除。部分暂存时请用 `git diff --cached` 确认源码与产物属于同一版本。GitHub Actions 在 push 和 PR 时校验原始索引，并检查构建后分发目录里的修改和未跟踪文件。

## License

MIT
