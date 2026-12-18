<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[![skills.sh · herdr-bots](https://img.shields.io/badge/skills.sh-herdr--bots-111111)](https://skills.sh/maybe-kefka/herdr-bots/herdr-bots)
![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![Agents](https://img.shields.io/badge/agents-pi%20%7C%20agy%20%7C%20codex%20%7C%20claude%20%7C%20custom-6E56CF)
![Zero Global State](https://img.shields.io/badge/state-zero%20global%20config-0EA5E9)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

**简体中文** · [English](README.en.md)

[快速开始](#快速开始) · [工作方式](#工作方式) · [团队与异步交接](#团队与异步交接) · [更多文档](#更多文档)

</div>

---

写功能时，你想让 Agent 改代码、跑测试。到了审查环节，你可能想换个模型，让它按团队的清单找出漏测的情况，先别动代码。

用 `herdr-bots`，你可以把这两套工作习惯分别存成 Bot。每个 Bot 有自己的指令、技能和工具权限。配好审查 Bot 后，下次只要运行 `bots run reviewer`，就能用上你给它写的规则。

## 快速开始

下面的例子用 [Pi](https://pi.dev/) 和它已经配置好的默认模型。请先准备 Node.js 20 或更高版本和 [herdr-core](https://github.com/herdrdev/herdr-core)（`hc`）。后台任务用到 `hc`，`bots doctor` 也会检查它。你也可以用 Codex、Claude Code、AGY 或[自定义适配器](skills/herdr-bots/references/how-to-adapt-new-cli.md)。

在项目根目录用 [skills.sh CLI](https://skills.sh/docs/cli) 安装 Skill，按提示选择编码 Agent 和项目级安装。离线时把 [Skill 目录](skills/herdr-bots/) 整个复制到 `.agents/skills/herdr-bots/`。

```bash
npx skills add maybe-kefka/herdr-bots --skill herdr-bots
```

安装后可以让 Agent「用 herdr-bots 在当前项目初始化 Console 和 Coordinator，并检查配置」，或者手动运行下面的命令。如果 Skill 装在其他位置，按实际位置调整 `install.sh` 的路径。

```bash
bash .agents/skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots setup --with-console --with-coordinator
```

新建的 `.herdr-bots/config.local.jsonc` 默认继承一份示例配置，其中的模型名是占位符。首次使用 Pi 时，可以把这个本地文件的内容换成下面几行。已有自己的配置时，只需核对对应的路由。

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "routes": {
    "architecture": { "cli": "pi" },
    "work": { "cli": "pi" }
  }
}
```

保存后，检查环境和启动参数。两条 `--resolve` 命令只显示启动计划。

```bash
./.herdr-bots/bin/bots doctor
./.herdr-bots/bin/bots console --resolve
./.herdr-bots/bin/bots coord --resolve
```

用 `./.herdr-bots/bin/bots console` 开始对话。经你授权，Console 可以把任务交给其他 Bot，排队后就能接收你的下一条消息。如果想直接和负责推进项目的 Coordinator 对话，用 `./.herdr-bots/bin/bots coord`。两者默认都用 `architecture` 路由，Pi 分开保存会话。

上面的两个 `--with-*` 选项可以单独用。只运行 `bots setup` 会初始化工作区，保留已有 Bot、配置和会话。下文用 `bots` 简写项目里的 `./.herdr-bots/bin/bots`。

## 工作方式

### 全局入口、个人工作区与项目工作区

官方安装器仍是离线、零第三方依赖的。项目里运行 `bash .agents/skills/herdr-bots/scripts/install.sh` 会维护 `./.herdr-bots/bin/bots`；Windows 可直接运行 `node .agents\skills\herdr-bots\scripts\install.mjs`。用户级 Skill 目录或 `--global` / `-g` 会把 CLI 复制到用户专用目录，并在 `${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}` 生成 `bots`（Windows 同目录还有 `bots.cmd`，两者指向同一 CLI）。复制后的全局入口在临时来源 Skill 删除后仍可工作；用新版本 Skill 重跑安装器即可更新。项目入口在其启动器目录记录 `.herdr-bots-install.json` 清单，全局入口和复制资产记录在专用目录的 `manifest.json`。`bots uninstall -g`（或 `--global`）及 `install.sh --uninstall --global` 只移除清单确认且未改动的入口和专用资产，并仅对全局旧版指向 `herdr-bots/.../scripts/bots.mjs` 的官方符号链接按兼容例外移除（不触碰目标 Skill），保护外来同名文件、修改过的文件、工作区、记忆、Skill 本体和 `PATH`；遇到冲突时先按提示备份或移动，不要覆盖。启动器固定安装时的 Node 可执行路径，切换或移除该 Node 版本后重跑安装器即可刷新。Windows 同目录的 `bots` 是供 Git Bash/POSIX shell 使用的启动脚本，`bots.cmd` 供 cmd/PowerShell 使用，内部辅助脚本 `herdr-bots-launcher.ps1` 与二者一起指向同一 CLI。`bots.cmd` 与代码页无关，保留控制台代码页/环境/cwd 并透传参数与真实退出码，`bots uninstall -g` 自我删除后仍正常退出；Windows 安装器分别输出交互 cmd、批处理 `.cmd`（仅在 `.cmd` 中使用 `%%` 表示字面百分号）和 PowerShell 的 Update/Uninstall 提示，含非 ASCII 路径的 `.cmd` 文件需按 cmd 当前代码页保存。平台不支持时只使用官方入口，不要手写启动器。

个人工作区位于 `~/.herdr-bots/`，用 `-g` / `--global` 显式选择，适用于 `setup`、`ls`、`peers`、`adapters`、`doctor`、`init`、`repo`、`memory`、`doc`、`resolve`、`run`、`console`、`coord` 和 `team` 子命令。它与 `--home` 互斥并优先于 `$HERDR_BOTS_HOME`。`bots run <bot> -g` 和 `bots resolve <bot> -g` 默认使用调用时目录，`--cwd` 可覆盖。家目录下已有 `~/.herdr-bots/` 不会让普通项目自动继承；个人工作区也不授予整个家目录的共享 Bot 写权限，共享 Bot 编辑需在 `~/.herdr-bots/` 内执行。

### 创建一个审查 Bot

先给自己建一个叫 `reviewer` 的 Bot。第二条命令把审查要求追加到 `.herdr-bots/bots.local/reviewer/AGENTS.md`，你也可以直接编辑这个文件。

```bash
./.herdr-bots/bin/bots init reviewer --local --mode ro --spawn forbidden
./.herdr-bots/bin/bots doc write reviewer --append --content '对照本次改动和测试，找出哪些行为变了却没有相应的测试。列出文件、行号和复现条件。只读文件和查询 Git，保留工作区原样。'
```

`--mode ro` 的效果取决于适配器。比如 Pi 会禁用编辑和写入工具，但仍能运行 shell 命令。需要严格限制文件写入时，请另用系统沙箱。

去掉 `--local` 可以把新 Bot 建在 `.herdr-bots/bots/` 里，随仓库分享给同事。你可以在本机配置的 `bots.reviewer.route` 里指定审查用的 CLI 和模型，团队仍然共用同一份规则。

先预览实际加载的指令和技能，再启动审查。

```bash
./.herdr-bots/bin/bots resolve reviewer --cwd .
./.herdr-bots/bin/bots run reviewer --cwd .
```

### 启动时会加载什么

`reviewer` 在目标项目里工作，遵循该项目的 `AGENTS.md`。它还会读取自己的审查规则、技能和本机补充指令。用 `bots repo` 保存过的项目记忆也可以跨会话复用。各来源的指令和技能可以[分别选择](skills/herdr-bots/references/authoring-bots.md#local-context-and-skill-filters)。

工作区按显式 `--home` 或 `-g/--global`、环境变量 `HERDR_BOTS_HOME`、从当前目录向上找到的第一个 `.herdr-bots/` 的顺序确定；向上查找会跳过 `~/.herdr-bots/` 个人工作区。项目安装只维护 `.herdr-bots/` 下的文件，保留仓库根目录的 `.gitignore`。

跨仓调用在调用方配置的 `peers(.local).jsonc` 里写别名，也可以用 `<路径>:<bot>`，会话留在调用方的 `runtime/sessions/`。

每次启动还会先注入随包的会话规则，提醒 Bot 把耗时命令放到后台、按通知恢复并保持可接收消息。它通过提示词生效，关闭上下文或技能筛选也不会消失。

## 团队与异步交接

Console 和 Coordinator 默认可读写，获准后可以派发任务。普通 `bots init` 创建的 Bot 默认可读写，禁止派发。

[团队](skills/herdr-bots/references/teams.md)把已有的 Bot 绑定到不同角色。负责人按团队声明的关系逐级派发和验收，角色只能收窄原有权限。例如，本仓的[迭代团队](.herdr-bots/teams/iteration/README.md)由 Coordinator 交给一个实现者开发，再由实现者请两名审查者分别核对需求和工程规范。

加上 `--bg --async` 和 `--task` 或 `--brief` 可以把任务交给后台会话。看到 `target` 和 `watcher` 两个 ID 时，任务已经排队。等执行者回报后，再核对结果。只用 `--bg` 时，命令会等目标就绪并投递任务。

如果看到 `delivery=blocked`，到目标终端处理确认提示。watcher 会等它恢复空闲再投递一次，默认等 300 秒，可用 `--blocked-timeout` 调整。只有执行者无法主动回报时，才需要用 `--watch` 监听交付文件。选一个已有目录下尚不存在的文件名。详见[异步交接](skills/herdr-bots/references/teams.md#asynchronous-handoff)。

项目目录里的资源和适配器可能执行代码。要信任某个目录树时，在调用方 `config.local.jsonc` 设置 `trustedRoots`，确认目录内容后再添加。Pi 的 `--approve` 只对本次启动生效，不改全局配置和工具权限，其他适配器沿用原生信任机制，无法支持的授权会给出警告。用 `bots doctor` 检查目录、路由和适配器，详见[项目信任](skills/herdr-bots/references/install-and-setup.md#project-trust)。

## 更多文档

- 范式设计与设计原则：[`docs/PARADIGM.md`](docs/PARADIGM.md)
- 自包含 Agent Skill：[`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) 随包提供 `SKILL.md`、`scripts/bots.mjs`、独立适配器、资产和安装脚本。项目里运行 `bots --skill` 查看 Agent 手册，`bots <cmd> --help` 查看完整参数。
- 详细设置：[安装与设置](skills/herdr-bots/references/install-and-setup.md)、[团队与角色](skills/herdr-bots/references/teams.md)、[Bot 配置](skills/herdr-bots/references/authoring-bots.md)、[适配新 CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)

## 开发

开发仓执行 `npm ci`、`npm run typecheck` 和 `npm test`，依赖安装和测试都会重新打包。`npm run hooks:install` 启用本仓的 `.githooks/pre-commit`，`npm run check:bundle` 校验暂存内容和分发包是否一致，失败后运行 `npm run build` 重建并暂存对应产物。提交范围、hook 行为和校验步骤见 [AGENTS.md](AGENTS.md)。GitHub Actions 在 push 和 PR 时检查原始索引。

## License

MIT
