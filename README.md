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

项目级不需要任何安装器、项目 bin 或 `npm install -D`。把 Skill 放到项目后，直接从项目根目录用 Node 运行打包好的 CLI：

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --with-console --with-coordinator
```

如果 Skill 放在其他位置，只需调整 `node <实际 Skill 路径>/scripts/bots.mjs`；Windows cmd/PowerShell 与含空格路径同样直接运行 `node <skill-dir>\scripts\bots.mjs`。没有全局 `bots` 命令也能正常使用：在项目根目录用 `node .agents/skills/herdr-bots/scripts/bots.mjs`，在 `console`/`coord`/`run` 启动的 Agent 子会话内直接用 `bots`（内部 runtime shim 已把 `.herdr-bots/runtime/bin/` 放到 `PATH`）。只有想在项目外也有 `bots` 命令时，才选择下文的本地 npm 全局安装。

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
node .agents/skills/herdr-bots/scripts/bots.mjs doctor
node .agents/skills/herdr-bots/scripts/bots.mjs console --resolve
node .agents/skills/herdr-bots/scripts/bots.mjs coord --resolve
```

用 `node .agents/skills/herdr-bots/scripts/bots.mjs console` 开始对话。经你授权，Console 可以把任务交给其他 Bot，排队后就能接收你的下一条消息。如果想直接和负责推进项目的 Coordinator 对话，用 `node .agents/skills/herdr-bots/scripts/bots.mjs coord`。两者默认都用 `architecture` 路由，Pi 分开保存会话。

上面的两个 `--with-*` 选项可以单独用。只运行 `setup` 会初始化工作区，保留已有 Bot、配置和会话。下文用 `bots` 代表 `node .agents/skills/herdr-bots/scripts/bots.mjs`（在 Agent 子会话或可选全局安装中则是 `bots` 命令）。

## 工作方式

### 全局入口、个人工作区与项目工作区

本仓采用**项目零安装**：完整 Skill 目录本身即离线、零第三方依赖的打包 CLI，不需要项目安装程序、项目 bin（例如 `.herdr-bots/bin/bots`）、项目 `npm install -D` 或 `npx` 下载路径。`setup` 只初始化 `.herdr-bots/` 工作区，不写宿主 `package.json`、锁文件、`node_modules`、持久 `PATH`、项目 bin 或全局目录；旧项目已有的 `.herdr-bots/bin/bots` 入口、配置和用户文件会保留，迁移时人工检查、备份并移除旧入口即可。

`-g/--global` 是 bots 的**个人工作区**开关（选择 `~/.herdr-bots/`），与 npm 的 `-g` 安装范围完全独立。个人工作区位于 `~/.herdr-bots/`，用 `-g` / `--global` 显式选择，适用于 `setup`、`ls`、`peers`、`adapters`、`doctor`、`init`、`repo`、`memory`、`doc`、`resolve`、`run`、`console`、`coord` 和 `team` 子命令。它与 `--home` 互斥并优先于 `$HERDR_BOTS_HOME`。`bots run <bot> -g` 和 `bots resolve <bot> -g` 默认使用调用时目录，`--cwd` 可覆盖。家目录下已有 `~/.herdr-bots/` 不会让普通项目自动继承；个人工作区也不授予整个家目录的共享 Bot 写权限，共享 Bot 编辑需在 `~/.herdr-bots/` 内执行。

如果确实需要项目外的 `bots` 命令，可把本地 Skill 目录作为私有 npm 包离线安装：`npm install -g --install-links <本地 Skill 目录>`，用 `npm uninstall -g herdr-bots` 卸载。Skill 自带最小 `package.json`（`name=herdr-bots`、`private=true`、`bin.bots=./scripts/bots.mjs`，无依赖/无安装钩子，禁止发布）。`--install-links` 会把包复制进 npm prefix，源 Skill 删除或移动后仍可用且卸载干净；直接目录安装可能链接源目录，移源后会失效且卸载可能留下悬空 bin 链接；离线 `npm pack` 后安装 `.tgz` 是等效的复制方式。安装前先检查 `npm prefix -g` 下的启动器（Unix 为 `bin/bots*`，Windows 为 prefix 根目录的 `bots`/`bots.cmd`/`bots.ps1`）和包目录（Unix 为 `lib/node_modules/herdr-bots`，Windows 为 `node_modules/herdr-bots`）：新建安装遇到手写启动器时 npm 会以 `EEXIST` 拒绝并保留（与外来 package 目录同时存在时两者都保留），外来 package 目录可能被 npm 替换/删除；已有 npm 安装更新时也可能覆盖被手改的启动器（均实测 npm 11），务必先检查备份/移动冲突文件，绝不使用 `--force`。旧开发版全局遗留（旧自建启动器/数据目录）不会被自动清理，请手工检查、备份并移除，避免 PATH 中出现两个 `bots`。npm 全局安装只提供命令，不选择工作区；工作区仍由 `--home`、`-g/--global`（个人工作区）、`$HERDR_BOTS_HOME` 或祖先发现决定。平台不支持时只使用受支持的入口，不要手写启动器。

启动子 Bot 时，内部 runtime shim 仍会生成 `<caller>/.herdr-bots/runtime/bin/bots` 并把目录前置到子进程 `PATH`；Windows 同时生成 `bots`（Git Bash/POSIX）、代码页无关的 `bots.cmd`（cmd/PowerShell）与内部 ASCII 辅助脚本 `herdr-bots-launcher.ps1`，保留控制台代码页/环境/cwd、特殊参数与真实退出码。`--resolve` 干跑保持严格只读。

### 创建一个审查 Bot

先给自己建一个叫 `reviewer` 的 Bot。第二条命令把审查要求追加到 `.herdr-bots/bots.local/reviewer/AGENTS.md`，你也可以直接编辑这个文件。

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs init reviewer --local --mode ro --spawn forbidden
node .agents/skills/herdr-bots/scripts/bots.mjs doc write reviewer --append --content '对照本次改动和测试，找出哪些行为变了却没有相应的测试。列出文件、行号和复现条件。只读文件和查询 Git，保留工作区原样。'
```

`--mode ro` 的效果取决于适配器。比如 Pi 会禁用编辑和写入工具，但仍能运行 shell 命令。需要严格限制文件写入时，请另用系统沙箱。

去掉 `--local` 可以把新 Bot 建在 `.herdr-bots/bots/` 里，随仓库分享给同事。你可以在本机配置的 `bots.reviewer.route` 里指定审查用的 CLI 和模型，团队仍然共用同一份规则。

先预览实际加载的指令和技能，再启动审查。

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs resolve reviewer --cwd .
node .agents/skills/herdr-bots/scripts/bots.mjs run reviewer --cwd .
```

### 启动时会加载什么

`reviewer` 在目标项目里工作，遵循该项目的 `AGENTS.md`。它还会读取自己的审查规则、技能和本机补充指令。用 `bots repo` 保存过的项目记忆也可以跨会话复用。各来源的指令和技能可以[分别选择](skills/herdr-bots/references/authoring-bots.md#local-context-and-skill-filters)。

工作区按显式 `--home` 或 `-g/--global`、环境变量 `HERDR_BOTS_HOME`、从当前目录向上找到的第一个 `.herdr-bots/` 的顺序确定；向上查找会跳过 `~/.herdr-bots/` 个人工作区。直接运行打包 Skill 只维护 `.herdr-bots/` 下的文件，保留仓库根目录的 `.gitignore`。

跨仓调用在调用方配置的 `peers(.local).jsonc` 里写别名，也可以用 `<路径>:<bot>`，会话留在调用方的 `runtime/sessions/`。

每次启动还会先注入随包的会话规则，提醒 Bot 把耗时命令放到后台、按通知恢复并保持可接收消息。它通过提示词生效，关闭上下文或技能筛选也不会消失。

## 团队与异步交接

Console 和 Coordinator 默认可读写，获准后可以派发任务。普通 `bots init` 创建的 Bot 默认可读写，禁止派发。

[团队](skills/herdr-bots/references/teams.md)把已有的 Bot 绑定到不同角色。负责人按团队声明的关系逐级派发和验收，角色只能收窄原有权限。例如，本仓的[迭代团队](.herdr-bots/teams/iteration/README.md)由 Coordinator 交给一个实现者开发，再由实现者请两名审查者分别核对需求和工程规范。

先用[组队与首派指南](skills/herdr-bots/references/choosing-a-team.md)判断哪些工作适合并行、何时收回给单人完成。新项目可复制“一人写、一人试读”的模板。已在团队中时，直接按[首派示例](skills/herdr-bots/references/choosing-a-team.md#first-assignment)预览获准角色。需要转交未完成事项时，可用指南中的项目脚本核对归属和接手顺序。

用 `bots team resolve <team> --all` 可以一次核对当前目录下所有角色的模型、权限、信任设置和派发关系。分配到不同工作树时，再按各自的 `--cwd` 预览具体任务。

加上 `--bg --async` 和 `--task` 或 `--brief` 可以把任务交给后台会话。看到 `target` 和 `watcher` 两个 ID 时，任务已经排队。预览和启动都可加 `--json`。启动回执包含本次 Team 的实际 `runId`、角色、负责人、路由和入队时间，便于关联各次交接。等执行者回报后，再核对结果。只用 `--bg` 时，命令会等目标就绪并投递任务。

如果看到 `delivery=blocked`，到目标终端处理确认提示。watcher 会等它恢复空闲再投递一次，默认等 300 秒，可用 `--blocked-timeout` 调整。只有执行者无法主动回报时，才需要用 `--watch` 监听交付文件。选一个已有目录下尚不存在的文件名。详见[异步交接](skills/herdr-bots/references/teams.md#asynchronous-handoff)。

项目目录里的资源和适配器可能执行代码。要信任某个目录树时，在调用方 `config.local.jsonc` 设置 `trustedRoots`，确认目录内容后再添加。Pi 的 `--approve` 只对本次启动生效，不改全局配置和工具权限，其他适配器沿用原生信任机制，无法支持的授权会给出警告。用 `bots doctor` 检查目录、路由和适配器，详见[项目信任](skills/herdr-bots/references/install-and-setup.md#project-trust)。

## 更多文档

- [herdr-bots 协作实测](docs/team-experiments.html)（下载后用浏览器离线打开）与[两轮实测记录](docs/team-experiments.md)对照单人与团队的用时、用量和验收结果。
- 范式设计与设计原则：[`docs/PARADIGM.md`](docs/PARADIGM.md)
- 自包含 Agent Skill：[`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) 随包提供 `SKILL.md`、`references/`、`scripts/bots.mjs`、独立适配器、资产和生成的私有 npm 包清单 `package.json`。项目里运行 `bots --skill` 查看 Agent 手册，`bots <cmd> --help` 查看完整参数。
- 详细设置：[安装与设置](skills/herdr-bots/references/install-and-setup.md)、[团队与角色](skills/herdr-bots/references/teams.md)、[Bot 配置](skills/herdr-bots/references/authoring-bots.md)、[适配新 CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)

## 开发

开发仓执行 `npm ci`、`npm run typecheck` 和 `npm test`，依赖安装和测试都会重新打包。根 `package.json` 的 `bin.bots` 与 `scripts.bots` 均指向打包入口 `skills/herdr-bots/scripts/bots.mjs`：构建后用 `npm run bots -- console --resolve` 预览、`npm run bots -- console` 启动；本地 `npx --offline --no --ignore-scripts bots --version` 请用隔离缓存（如 `npm_config_cache=<临时目录>`）验证，或直接运行 `node skills/herdr-bots/scripts/bots.mjs --version`。旧 npm 11 本地 npx 缓存可能仍指向旧根启动器且不会自动刷新。普通项目只复制 Skill 并直接运行 `node .agents/skills/herdr-bots/scripts/bots.mjs`，没有项目 bin，也不使用 `npx` 下载 CLI。`npm run hooks:install` 启用 `.githooks/pre-commit`，`npm run check:bundle` 校验暂存内容和分发包；失败后运行 `npm run build` 重建并暂存对应产物。提交范围、hook 行为和校验步骤见 [AGENTS.md](AGENTS.md)。GitHub Actions 在 push 和 PR 时检查原始索引。

## License

MIT
