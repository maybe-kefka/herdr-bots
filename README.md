<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[![skills.sh · herdr-bots](https://img.shields.io/badge/skills.sh-herdr--bots-111111)](https://skills.sh/maybe-kefka/herdr-bots/herdr-bots)
![Node.js >= 22.19](https://img.shields.io/badge/node-%3E%3D22.19-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![Agents](https://img.shields.io/badge/agents-pi%20%7C%20agy%20%7C%20codex%20%7C%20custom-6E56CF)
![Zero Global State](https://img.shields.io/badge/state-zero%20global%20config-0EA5E9)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

**简体中文** · [English](README.en.md)

[快速开始](#快速开始) · [工作方式](#工作方式) · [团队与异步交接](#团队与异步交接) · [更多文档](#更多文档)

</div>

---

写功能时，你想让 Agent 改代码、跑测试。到了审查环节，你可能想换个模型，让它按团队的清单找出漏测的情况，先别动代码。

用 `herdr-bots`，你可以把这两套工作习惯分别存成 Bot。每个 Bot 有自己的指令、技能和工具权限。配好审查 Bot 后，下次只要运行 `bots run reviewer`，就能用上你给它写的规则。

## 快速开始

下面的例子使用 [Pi](https://pi.dev/) 和它已配置好的默认模型。请先准备 Node.js 22.19+ 和 [herdr-core](https://github.com/herdrdev/herdr-core)（`hc`）。后台任务依赖 `hc`，`bots doctor` 也会检查它。你也可以换用 Codex、AGY 或[自定义适配器](skills/herdr-bots/references/how-to-adapt-new-cli.md)。

在项目根目录用 [skills.sh CLI](https://skills.sh/docs/cli) 安装 Skill，按提示选择编码 Agent 和项目级安装；离线时直接把 [Skill 目录](skills/herdr-bots/) 完整复制到 `.agents/skills/herdr-bots/`。

```bash
npx skills add maybe-kefka/herdr-bots --skill herdr-bots
```

项目级不需要安装程序、项目 bin、`npm install -D` 或 `npx` 下载路径。放好 Skill 后，在项目根目录直接用 Node 运行随包 CLI：

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --with-console --with-coordinator
```

如果 Skill 在其他目录，把路径替换成 `node <实际 Skill 路径>/scripts/bots.mjs`；Windows cmd/PowerShell 和含空格路径同样直接运行 `node <skill-dir>\scripts\bots.mjs`。日常使用不需要全局 `bots` 命令：在项目根目录用 `node .agents/skills/herdr-bots/scripts/bots.mjs`，在 `run` 启动的 Agent 子会话内直接用 `bots`（内部 runtime shim 会把 `.herdr-bots/runtime/bin/` 加到 `PATH` 最前面）。只有想在项目外也使用 `bots` 命令时，才需要下文的本地 npm 全局安装。

首次新建 `.herdr-bots/config.local.jsonc` 时，`setup` 会写入默认 `defaults.launch`（使用 Pi 已配置的模型）；若配置文件已存在，则保留原内容。运行 `node .agents/skills/herdr-bots/scripts/bots.mjs config --edit` 可交互修改；用 `config console --json` 查看刚创建的 Console 启动设置，或查看已配置团队的角色（例如本仓自带团队的 `config --role iteration/spec-reviewer`）。工作区可通过 `extends` 显式继承共享配置。详见[启动配置和代理说明](skills/herdr-bots/references/install-and-setup.md#4-configure-configlocaljsonc)。

先检查环境和启动计划。`resolve` 只读预览，`--cwd .` 让 Bot 在当前项目工作。省略该参数时，以下两个 Bot 和其他本地 Bot 一样默认在各自的 Bot 目录工作。

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs doctor
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --cwd .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve coordinator --cwd .
```

用 `node .agents/skills/herdr-bots/scripts/bots.mjs run console --cwd .` 开始对话。经你授权，Console 可以把任务交给其他 Bot，排队后就能接收你的下一条消息。如果想直接和推进单个项目的 Coordinator 对话，用 `node .agents/skills/herdr-bots/scripts/bots.mjs run coordinator --cwd .`。Pi 会分开保存两者的会话。

两个 `--with-*` 选项可单独使用。只运行 `setup` 会初始化工作区，保留已有 Bot、配置和会话。下文用 `bots` 指代 `node .agents/skills/herdr-bots/scripts/bots.mjs`（在 Agent 子会话或可选全局安装中可直接运行 `bots`）。

## 工作方式

### 全局入口、个人工作区与项目工作区

本仓采用**项目零安装**：完整 Skill 目录本身就是离线、零第三方依赖的打包 CLI。`setup` 只维护 `.herdr-bots/` 工作区，不改动宿主 `package.json`、锁文件、`node_modules`、持久 `PATH`、项目 bin（如 `.herdr-bots/bin/bots`）或全局目录；旧项目已有的 `.herdr-bots/bin/bots`、配置和用户文件都会保留，迁移时手工检查、备份并移除旧入口即可。

`-g/--global` 是 bots 的**个人工作区**开关，与 npm 的 `-g` 安装范围相互独立。个人工作区位于 `~/.herdr-bots/`，用 `-g` / `--global` 显式选择，适用于 `setup`、`config`、`ls`、`peers`、`adapters`、`doctor`、`init`、`repo`、`memory`、`doc`、`resolve`、`run` 和 `team` 子命令。它与 `--home` 互斥，且优先于 `$HERDR_BOTS_HOME`。带 `-g` 运行 `bots run <bot>` 或 `bots resolve <bot>` 时，默认以调用时目录为工作目录，可用 `--cwd` 覆盖。家目录下已有 `~/.herdr-bots/` 不会让普通项目自动继承；个人工作区也不授予整个家目录的共享 Bot 写权限，编辑共享 Bot 必须在 `~/.herdr-bots/` 内执行。

如果确实需要在项目外使用 `bots` 命令，可以把本地 Skill 目录作为私有 npm 包离线安装。Skill 自带最小 `package.json`（`name=herdr-bots`、`private=true`、`bin.bots=./scripts/bots.mjs`，无依赖、无安装钩子，禁止发布）。安装前先检查 `npm prefix -g` 下的启动器（Unix 为 `bin/bots*`，Windows 为 prefix 根目录的 `bots`/`bots.cmd`/`bots.ps1`）和包目录（Unix 为 `lib/node_modules/herdr-bots`，Windows 为 `node_modules/herdr-bots`）。根据 npm 11 实测：全新安装遇到手写启动器时会报 `EEXIST` 并保留该启动器（若同时存在外来包目录，两者都会保留）；但只有外来包目录时，npm 可能直接替换或删除它；更新已有 npm 安装时也可能覆盖被手改的启动器。遇到冲突请先备份或移走，绝不使用 `--force`。旧开发版遗留的全局启动器或数据目录不会自动清理，请手工检查、备份并移除，避免 `PATH` 中出现多个 `bots`。

确认无冲突后执行离线安装与卸载：

```bash
npm install -g --install-links <本地 Skill 目录>
npm uninstall -g herdr-bots
```

`--install-links` 会把包复制进 npm prefix，源目录删除或移动后仍可用且卸载干净；不带 `--install-links` 的目录安装可能只建符号链接，移源后会失效且卸载可能留下悬空 bin 链接。离线 `npm pack` 后安装本地 `.tgz` 与 `--install-links` 效果相同。npm 全局安装只提供命令，不决定工作区；工作区仍按 `--home`、`-g/--global`、`$HERDR_BOTS_HOME` 或祖先发现确定。平台不支持时只使用受支持的入口，不要手写启动器。

启动子 Bot 时，内部 runtime shim 会生成 `<caller>/.herdr-bots/runtime/bin/bots` 并将其所在目录前置到子进程 `PATH`；若 CLI 入口位于 linked Git worktree 且与 `callerHome` 属于不同 checkout，则保持主仓 `runtime/bin` 不变，在 `<caller>/.herdr-bots/runtime/bin-alt/<sha256(nodePath + "\0" + cliPath).slice(0, 12)>/` 生成并前置该隔离目录。Windows 同时生成 `bots`（Git Bash/POSIX）、代码页无关的 `bots.cmd`（cmd/PowerShell）与内部 ASCII 辅助脚本 `herdr-bots-launcher.ps1`，保留控制台代码页、环境、cwd、特殊参数和真实退出码。`resolve` 干跑保持严格只读。

需要为单次启动追加原生 CLI 参数时，在 `bots run`、`bots resolve`、`bots team run` 或 `bots team resolve` 尾部使用 `-- <cli-args...>`，也支持 `npm run bots -- run console --cwd . -- --continue`。运行时可透传会话延续参数（Pi/AGY `--continue`/`-c`/`--resume`/`-r`/`--session`/`--session-id`/`--fork`/`--conversation`，Codex `resume --last`/`resume <id>`/`fork`）与常规非托管参数，并拒绝绕过信任、权限、沙箱、工具、模型、上下文与会话隔离边界的参数（`-c` 在 Pi/AGY 为 `--continue`，在 Codex 为 `--config`）、NUL 字节以及 `--ephemeral` 与会话延续的组合；静态 `launch.args` 校验保持严格不变。最终命令与 `--bg` 的 `hc` 命令都会在 `resolve` 中完整显示。

### 创建一个审查 Bot

先给自己建一个叫 `reviewer` 的 Bot。第二条命令把审查要求追加到 `.herdr-bots/bots.local/reviewer/AGENTS.md`，你也可以直接编辑该文件。

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs init reviewer --local --mode ro --spawn forbidden
node .agents/skills/herdr-bots/scripts/bots.mjs doc write reviewer --append --content '对照本次改动和测试，找出哪些行为变了却没有相应的测试。列出文件、行号和复现条件。只读文件和查询 Git，保留工作区原样。'
```

`--mode ro` 的限制取决于适配器。例如 Pi 会禁用 `edit` 和 `write` 工具，但仍能运行 shell 命令。需要严格阻止文件写入时，请另用系统沙箱。

去掉 `--local` 会把新 Bot 建在 `.herdr-bots/bots/`，随仓库分享给同事。用 `bots config --edit` 在本机新建或编辑 `launches.<name>`，再为工作区、Bot 或角色选择该名称。`defaults.launch`、`bots[ref].launch` 和 `roles[team/role].launch` 也可直接填写完整启动配置。`fallback` 数组可混用名称和内联配置，例如 `["backup", { "cli": "pi" }]`。每项使用自身定义的命令、环境和参数。

先预览实际加载的指令和技能，再启动审查：

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs resolve reviewer --cwd .
node .agents/skills/herdr-bots/scripts/bots.mjs run reviewer --cwd .
```

### 启动时会加载什么

`reviewer` 在目标项目里工作，遵循该项目的 `AGENTS.md`，同时加载自己的审查规则、技能和本机补充指令。用 `bots repo` 保存的项目记忆也可跨会话复用。各来源的指令和技能可以[分别选择](skills/herdr-bots/references/authoring-bots.md#local-context-and-skill-filters)。

工作区按显式 `--home` 或 `-g/--global`、环境变量 `HERDR_BOTS_HOME`、从当前目录向上找到的第一个 `.herdr-bots/` 的顺序解析；向上查找会跳过 `~/.herdr-bots/` 个人工作区。直接运行打包 Skill 只维护 `.herdr-bots/` 下的文件，不修改仓库根目录的 `.gitignore`。

跨仓调用可在 `.herdr-bots/peers.jsonc` 定义共享别名，并在本机 `.herdr-bots/config.local.jsonc` 顶层 `peers` 中按别名覆盖，或直接使用 `<路径>:<bot>`；会话隔离在调用方的 `runtime/sessions/`。

每次启动还会先注入随包的会话规则，提醒 Bot 把耗时命令放到后台、按通知恢复并保持可接收消息。这些规则通过提示词注入，关闭上下文或技能筛选后依然生效。

### Skills 与工具能力层

`bots skills ls/read` 与 `bots tools ls/show/run` 把按 Bot 或 Team Role 身份装配的 Skills 与 Tools 收归 CLI 自身，任意能执行命令的 Coding CLI 都获得一致视图，并在外部仓库（即使没有 `herdr-bots` 或 `node_modules`）直接可用。会话内自动继承 `HERDR_BOTS_HOME`、`BOTS_CURRENT_BOT`、`BOTS_CURRENT_TEAM`/`BOTS_CURRENT_ROLE`、`BOTS_CURRENT_MODE` 与 `BOTS_CURRENT_REPO`；会话外可用 `--bot` 或 `--team --role` 配合 `--cwd`、`--home`/`-g` 和 `--mode` 预览。Skills 与 `bots resolve` 共用同一套发现与过滤规则，`bots skills read <name> [subpath]` 支持读取 `SKILL.md` 或相对子文件，并拒绝未授权、`..` 与符号链接越界。

Tools 只来自受控的 `.herdr-bots/` 资产：`<teamDir>/tools/`（由 `team.jsonc` 角色 `tools` 按名或相对路径分配）、`<botDir>/tools/` 与 `bot.jsonc` 的路径条目、以及已保存仓库的 `tools/`；优先级 `role/team > bot > repo`，同层 `*.local.*` 覆盖同名共享文件。工具模块以原生 Node `import()` 加载 `.ts`/`.mts`/`.mjs`/`.js`，默认导出纯对象或零 import 工厂 `(s) => ({ name, description, mode, inputSchema, run })`，`s` 提供标准 JSON Schema 构造器。`bots tools show <name>` 输出完整 Schema 与调用示例；`bots tools run <name> --input <json|->` 或重复 `--arg key=value` 会按 Schema 校验和转换入参，再注入 `ctx`（`home`、`cwd`、`bot`、`team`、`role`、`runId`、`mode`、`boardUrl`、`hcTerminalId`）。`ro` 会话隐藏并拒绝所有 `rw` 工具，`--all` 与 `bots resolve --json` 标明被拦截、被过滤项与 `missingToolPaths`。

存在可用工具时，启动会话注入极简 `<available_tools>` 索引（仅名称、`mode` 与一句话描述），引导模型按需 `bots tools show` → `bots tools run`；Codex 合成提示同时引导用 `bots skills read <name>` 渐进读取，AGY 将可见 Skills 以实体文件镜像到 `<bundleDir>/.agents/skills/<规范化目录名>/` 供原生发现、生成会话级 `<bundleDir>/.agents/hooks.json` 提供 PreInvocation 心跳保鲜与 PreToolUse 原生子代理/绕过护栏，并在合成 `AGENTS.md` 超过 20 KB 时按 section 拆层附加 `--add-dir`（单个超大 section 完整保留）；Pi 保留原生 `--skill` 并在启动时物化小提示片。Codex 在有效 `spawn=forbidden` 时自动传入 `--disable multi_agent`。AGY 的 PreInvocation 步数提醒默认每 35 步一次，运行时环境变量 `BOTS_AGY_REMIND_STEPS` 可覆盖（设为 `0` 关闭步数触发）；PreToolUse 护栏拦截原生子代理并拒绝直接通过 `hc run` 启动裸 `pi`/`agy`/`codex` 的命令。`bots setup` 刷新离线类型 `.herdr-bots/runtime/types/tool.d.ts`，`bots doctor` 校验已配置工具定义。[配置与编写](skills/herdr-bots/references/authoring-bots.md#skills-and-tools)

### Kanban 与交流板

并行任务等待用户决定时，用 `bots board` 启动整机唯一的本地 Kanban 与交流板服务（默认 `127.0.0.1:4317`，原生 Node.js API 与 SSE，无运行时新增依赖）。`bots board [start] [--bg]`、`bots board status --json` 与 `bots board stop --json` 管理唯一实例；它不读写任何全局配置，按当前工作区 `0600` 的 `runtime/board/server.json` 与 `hc ls --label kind=board` 两层发现复用已有实例，多工作区通过注册共享同一页面，卡片仍保存在各自工作区 `runtime/board/items/`。Web UI 为精修版三栏 Inbox-First Focus（待决收件箱/投递异常/已归档/全部、工作区筛选、按需阻塞终端、左上角 `.c-side-brand` 实时活跃连接数徽章、2 行收件箱卡 `j`/`k` 切换、五类表单与并排 Markdown 对照、完整看板与 `@xterm/xterm` 终端检视抽屉），源码在 `src/board-ui/` 并按 FSD 单向分层（`app → widgets → features → entities → shared`），由 `npm run build` 经 esbuild 与 Tailwind CSS v4 离线输出到 `skills/herdr-bots/scripts/assets/board/`（`tailwindcss`/`@tailwindcss/node`/`@tailwindcss/oxide`/`preact`/`@xterm/xterm`/`@xterm/addon-fit`/`marked` 仅在 `devDependencies`）；全站采用单色注意力层级（常规状态与导航为灰蓝石板色，主强调色仅留给待决 `open` ask、`delivery_failed`、`needs_attention`/blocked 终端与 `isError` 工具失败）。终端抽屉在 `GET /api/terminals/transcript` 可用时提供 `[ 摘要 | 交互终端 | 只读终端 ]` 三态：摘要视图展示 Pi v3 JSONL 的模型/思考/累计 token/费用/轮次、用户输入卡、白名单 `SafeMarkdown` 正文、折叠思考块、默认折叠且带 `isError` 标记的工具调用条与 `compaction` 分界；接口与 `/api/terminals/read` 同等级鉴权，仅读取已注册工作区 `.herdr-bots/runtime/sessions/` canonical realpath 内的 Pi 会话，普通终端返回 `available: false`。SSE 广播带 `reason: "reset" | "update"`（首次/重连全量帧为 `reset`，增量为 `update`），前端以 `requestedAt` 单调栅栏合并快照，较早的全量响应不会覆盖更新的本地提交/终端操作或清空草稿。Markdown 经 `src/core/board-markdown.ts` 白名单渲染，不注入未清洗 HTML。交流板另提供面向 `herdr-app` Tab 的 `board-link` 与交互式 `bots inbox` 终端 TUI：`@earendil-works/pi-tui` 与 `lovely-mermaid` 仅置于 `devDependencies`，由 `npm run build` 离线拆分为 `skills/herdr-bots/scripts/bots.mjs` 入口与 `scripts/chunks/` 懒加载分片（TUI、Mermaid 与 Board Server 按需动态 `import()`）；`1`/`2`/`3` 或 `Tab` 切换收件箱/子树快控台/动态时间线（200 条环形缓冲，`g` 切换 Mermaid 时序图），`w` 循环 本树 → 本工作区 → 全部工作区，顶栏常驻 SSE 状态、活跃连接数/自动关停倒计时、待决与阻塞计数及看板 URL；支持五类表单与草稿保护、附件折行预览（Markdown 内嵌 `mermaid` 围栏渲染为终端框线图）、`p` 窥屏、`m` 插话、`i` 温和中断、`x`/`X` 刷新清理已结束终端、OSC 0/2 侧边栏标题提醒与 `o` 直达链接复制。非 TTY、`BOTS_BOARD_LINK_PLAIN=1` 或小于 40×10 时自动降级为简洁状态块。

制品托管用 `bots artifact add <path-or-url> [--name <slug>] [--title <text>] [--scope <slug>] [--entry <relpath>] [--json]`、`bots artifact ls [--scope <slug>] [--json]` 与 `bots artifact rm <id> [--json]`：工作区级元数据原子写入 `.herdr-bots/runtime/board/artifacts/<id>.json`（`0600`），本地文件与目录零拷贝托管到 `/a/<readToken>/...`（`Content-Security-Policy: sandbox allow-scripts allow-forms`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、`Cache-Control: no-store`，路径规范化与 `realpathSync` 复验、单文件 32 MiB 上限），http/https 外链作为书签卡片直开；`--name <slug>` 幂等更新并刷新 `updatedAt`，`rm` 仅删元数据保留源文件。Board Web UI 新增克制的「制品」视图与 `#artifact=<id>` 直达链接，收件箱决策卡支持 `bots ask --artifact <id>`（可重复及 `--spec` 的 `artifacts`）关联芯片与内联可折叠预览。详见[交流板指南](skills/herdr-bots/references/board.md)。

结构化问题、审批或填表用 `bots ask` 挂到交流板：支持 `--title`、`--summary`、`--scope`、`--reply-to`、重复 `--field`（`text`/`textarea`/`select`/`multiselect`/`boolean`；`text`/`textarea`/`boolean` 可省略 options 段并自由排列 `required`/`default=value`，支持含冒号默认值与末尾 `:required`，如 `confirm_clean:boolean:已确认:required:default=true`）、`--spec` 与只读参考文件 `--file`。输出（含 `--json`）包含 `id`、`url`、`boardRunning`、`replyTo` 与明确的下一步指引；把带 `#item=<id>` 的直达 URL 发给用户即可。浏览器首访用 `?token=` 换取 `HttpOnly; SameSite=Strict` Cookie 后去掉查询串，除最小化 `/api/health` 外全部 API 需要鉴权，写接口校验 `Origin` / `Sec-Fetch-Site`，文件预览严格按卡片白名单校验真实路径与大小上限。用户提交后答案原子落盘并通过 `hc send` 投递 `[BOARD_REPLY]` 回原终端；终端忙时排队等空闲，失败可重试或转发到其他存活终端。交互终端无子命令运行 `bots inbox` 启动同一 TUI（发现运行中看板直连，未运行则离线读写本工作区卡片并投递），非 TTY 无子命令明确报错退出；`bots inbox ls/show/reply` 与 `--json` 输出保持兼容。

工作区 `config.local.jsonc`（含 `extends`）顶层 `board` 可配置 `host`（支持 `iface:<name>` 接口解析）、`port` 与 `publicUrl`，`publicUrl: null` 清除继承值；`bots board` 的 `--host`/`--port`/`--public-url` > `BOTS_BOARD_HOST`/`BOTS_BOARD_PORT`/`BOTS_BOARD_PUBLIC_URL` > 顶层 `board` > 默认 `127.0.0.1`/`4317`/`null` 的优先级统一作用于 `board`、`run`、`resolve`、`team run`、`team resolve`、`ask` 与 `inbox`。唯一 `bots-board` 服务始终以 `--no-parent --outlive-parent --no-notify --rm` detached 启动；自动启动的看板以 `--internal-auto` 运行并按会话租约收尾：租约归零后经 `BOTS_BOARD_IDLE_GRACE_MS`（默认 30 秒）优雅关停并清理 `server.json` 与锁；`/api/health`、`/api/items` 与 SSE `ready`/`lifecycle` 暴露 `{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }`，Viewer 左上角连接数徽章随之实时更新（活跃/倒计时/常驻均为克制的灰蓝石板色阶）。显式 `bots board` 保持持久模式并在复用时提升自动实例，`bots board status --json` 报告 `autoShutdown` 与 `activeSessions`。顶层 `bots run <bot>` / `bots team run <team>` 在本机 `hc` 可用、未传 `--no-board` 且配置未显式设 `board: false` 时默认自动检测/启动唯一 `bots-board`，普通终端以 `--parent <boardTerminalId> --outlive-parent --no-notify` 挂载目标 Bot 并透传不含 Token 的 `BOTS_BOARD_URL`；在 `herdr-app` Tab（调用终端 `labels["herdr.tab"]` 非空）中，顶层前台启动直接在当前 Tab 运行 Bot（不包 `hc run --bg`、不执行 `hc attach`），同时派生轻量 `kind=board-link` 子终端（`--parent <callerTabId> --no-notify --rm`，名称 `bots-board-<callerTabId>` 冲突加后缀）持有唯一会话租约、打开面向当前 Bot 树的 TUI（经 `--internal-parent-tab <tabId>` 与 `parent_tab` 标签定位树根；非 TTY 或降级时打印含可直接打开 `openUrl` 的状态块），`q`/信号/看板失联时恢复终端并释放租约（退出码 0），Bot 退出或清理时移除，spawn 失败回退包装 PID 租约；显式 `--bg` 保留 `--parent <callerTabId>` 与自身 agent 租约。由 `kind=agent` 父终端或团队内派生的子代理绝不抢占 `parent`，保留原父 Agent、`owner` 与父子通知。普通终端顶层前台 TTY 启动保持自动 `hc run --bg --json ...` 后 `hc attach --history 200 <id>`，秒崩时打印真实 `hc read` 输出并返回真实退出码，`Ctrl+\` detach 返回 0 并打印重连提示，非 TTY 回退直接前台运行。前台 `bots board` 在成功打标时报告真实 `hcTerminal`，并为 `SIGHUP` 注册与 `SIGINT`/`SIGTERM` 一致的优雅关停。`--board`、`--no-board` 与 `bot.jsonc`/`config.local.jsonc` 的 `board: true|false` 逐层覆盖；`resolve` 严格只读并展示 `reuse`/`will-start`/`disabled`、`mount`/`parent`/`attach`/`boardParent`（恒 `null`）与计划 `link` 终端元数据。停止或重启 `bots-board` 不杀存活 Bot，看板按注册工作区、`kind=agent` 与父子关系继续聚合。详见[交流板指南](skills/herdr-bots/references/board.md)。

## 团队与异步交接

Console 和 Coordinator 默认可读写，获准后可派发任务；普通 `bots init` 创建的 Bot 默认可读写、禁止派发。

[团队](skills/herdr-bots/references/teams.md)把已有 Bot 绑定到不同角色。负责人按声明的派发关系逐级委派和验收，角色只能收窄原有权限。例如本仓的[迭代团队](.herdr-bots/teams/iteration/README.md)由 Coordinator 交给一名实现者开发，再由实现者请两名审查者分别核对需求与工程规范。

先读[组队与首派指南](skills/herdr-bots/references/choosing-a-team.md)判断哪些工作适合并行、何时收回给单人完成。新项目可复制“一人写、一人试读”的模板；已在团队中时，直接按[首派示例](skills/herdr-bots/references/choosing-a-team.md#first-assignment)预览获准角色。需要转交未完成事项时，可用指南里的脚本核对归属与接手顺序。

运行 `bots team resolve <team> --all` 可一次核对当前目录下所有角色的模型、权限、信任设置和派发关系。若不同角色在不同工作树中执行，再按各自的 `--cwd` 单独预览。

加上 `--bg --async` 和 `--task` 或 `--brief` 会把任务交给后台会话。看到 `target` 和 `watcher` 两个 ID，说明任务已排队。预览和启动都支持 `--json`；启动回执包含本次团队运行的实际 `runId`、角色、负责人、启动配置和入队时间，便于追踪各次交接。等执行者回报后再核对结果。只用 `--bg`（不加 `--async`）时，命令会等待目标就绪并完成投递后再返回。

后台预览的 `terminalName` 显示传给 hc 的终端名。自动生成的名称超出 32 个字符或含有非法字符时，bots 会保留可读前缀并附加短哈希，完整的 `--scope` 仍用于标签和回执。显式指定的 `--name` 会在预览时校验。[查看命名规则](skills/herdr-bots/references/teams.md#check-the-terminal-name)。

如果看到 `delivery=blocked`，请到目标终端处理确认提示。watcher 会等它恢复空闲后再投递一次，默认等待 300 秒，可用 `--blocked-timeout` 调整。只有执行者无法主动回报时，才用 `--watch` 监听交付文件，并选择已有目录下尚不存在的新文件名。详见[异步交接](skills/herdr-bots/references/teams.md#asynchronous-handoff)。

项目目录里的资源和自定义适配器可能执行代码。确认目录内容安全后，可在调用方 `config.local.jsonc` 的顶层配置 `trustedRoots`，或在 `defaults`、具体 Bot（`bots[ref]`）或角色（`roles[team/role]`）下与 `launch` 同级配置 `trust`。Pi 支持单次授权（`--approve`）和拒绝（`--no-approve`）；AGY 通过 `--settings` 为实际工作目录授予单次会话级信任（不支持 `trust=never`，强制设为 `never` 会中止启动）；Codex 通过单次配置覆盖把实际工作目录标记为 `trusted` 或 `untrusted`。它们都只影响本次启动，不修改全局设置和工具权限。自定义适配器未声明对应能力时沿用原生信任机制，遇到不支持的授权会发出警告，不支持的拒绝会中止启动。用 `bots doctor` 检查目录、启动配置和适配器，详见[项目信任](skills/herdr-bots/references/install-and-setup.md#project-trust)。

## 更多文档

- 本仓的 [Researcher](.herdr-bots/bots/researcher/README.md) 可以独立设计实验和复核结果。需要改进候选方案并独立评估时，使用 [Evolution 团队](.herdr-bots/teams/evolution/README.md)。
- [方法论评测](.benchmark/methodology/README.md)让模型从业务需求组装 Bot 和 Team，再用隐藏工单验收。用 `node .benchmark/bench.mjs method run delivery` 预览 CLI 与完整 Skill 的对照实验，加 `--execute` 才会启动 Agent。用 `node .benchmark/bench.mjs check` 离线自检[单 Agent 题库](.benchmark/README.md)的 36 道题。
- [herdr-bots 协作实测](docs/team-experiments.html)（下载后用浏览器离线打开）与[两轮实测记录](docs/team-experiments.md)：对照单人与团队的用时、用量和验收结果。
- 范式与设计原则：[`docs/PARADIGM.md`](docs/PARADIGM.md)
- 自包含 Agent Skill：[`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) 包含 `SKILL.md`、`references/`、`scripts/bots.mjs`、独立适配器、随包资产和生成的私有 npm 包清单 `package.json`。运行 `bots --skill` 查看 Agent 手册，`bots <cmd> --help` 查看完整参数。
- 详细指南：[安装与设置](skills/herdr-bots/references/install-and-setup.md)、[团队与角色](skills/herdr-bots/references/teams.md)、[Bot 配置](skills/herdr-bots/references/authoring-bots.md)、[Kanban 与交流板](skills/herdr-bots/references/board.md)、[适配新 CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)

## 开发

在开发仓执行 `npm ci`、`npm run typecheck` 和 `npm test`（安装依赖和运行测试都会触发重新打包）。根 `package.json` 的 `bin.bots` 与 `scripts.bots` 均指向打包入口 `skills/herdr-bots/scripts/bots.mjs`：构建后可用 `npm run bots -- resolve console --cwd .` 预览、`npm run bots -- run console --cwd .` 启动；本地验证 `npx --offline --no --ignore-scripts bots --version` 时请使用隔离缓存（例如 `npm_config_cache=<临时目录>`），或直接运行 `node skills/herdr-bots/scripts/bots.mjs --version`，避免 npm 11 旧缓存残留旧启动器路径。普通项目只需复制 Skill 并直接运行 `node .agents/skills/herdr-bots/scripts/bots.mjs`，没有项目 bin，也不通过 `npx` 下载 CLI。

运行 `npm run hooks:install` 可启用 `.githooks/pre-commit`，`npm run check:bundle` 用于校验暂存内容与分发包是否一致；若校验失败，运行 `npm run build` 重建并暂存对应产物。提交范围、hook 行为和校验步骤见 [AGENTS.md](AGENTS.md)。GitHub Actions 会在 push 和 PR 时基于原始索引执行校验。

## License

MIT
