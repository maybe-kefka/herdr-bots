# frontend-designer

面向前端设计评审与界面落地的独立 Bot：核心能力是前端设计，按请求输出只读设计评审，或在不破坏项目设计系统的前提下实现并验证界面改动；需要时也可用 `prototype` 制作一次性原型来对比方案或验证交互。

## 使用

以下示例直接从 Bot 所在工作区运行项目 Skill，不需要项目安装器或全局 `bots` 命令；`--home` 选择 Bot 所在工作区，`--cwd` 指定业务仓工作目录。从拥有该 Bot 的工作区根目录运行，`--cwd` 指向业务仓：

```bash
BOTS_HOME="$HOME/projects/herdr-bots"   # 替换为 Bot 所在工作区实际路径
WEB_REPO="/path/to/business-repo"       # 替换为业务仓实际路径

cd "$BOTS_HOME"
node skills/herdr-bots/scripts/bots.mjs run frontend-designer --cwd "$WEB_REPO"
```

只读设计评审可显式加 `--mode ro`（Bot 默认 `rw`，也可在请求中限定只读）：

```bash
cd "$BOTS_HOME"
node skills/herdr-bots/scripts/bots.mjs run frontend-designer --mode ro --cwd "$WEB_REPO"
```

也可以从业务仓显式用 `--home` 指向 Bot 所在工作区；启动设置与 Bot 定义由 `--home` 指向的调用工作区提供，工作目录仍是业务仓：

```bash
BOTS_HOME="/path/to/herdr-bots"         # 替换为 Bot 所在工作区实际路径
cd "/path/to/business-repo"             # 或先 cd 到目标业务仓
node "$BOTS_HOME/skills/herdr-bots/scripts/bots.mjs" run frontend-designer --home "$BOTS_HOME" --cwd "$PWD"
```

默认使用调用工作区的 `defaults.launch`。可通过 `bots.frontend-designer.launch` 指定启动设置。

- “审查结账页在移动端和键盘操作下的可访问性，只给问题和修复建议，不改文件。”
- “按现有设计系统重做设置页信息层级并落地，补全空/错误/禁用状态；改完跑构建并截图验证桌面和移动端。”
- “先给设置页做三个可切换的 UI 方案原型，我再挑一个落地。”
- “把这套订单状态机做成一个可点的单文件逻辑原型，验证边界流转是否顺手。”

## 本地 Impeccable 引擎

本地 Impeccable 引擎为可选组件，默认不随仓库分发。如在本机按需预置了固定 `0.1.51` 的官方 Linux x86_64 引擎，应放置在 Bot 私有且 Git 忽略的 `skills/impeccable/scripts/bin/linux-x64/impeccable`，并核对 SHA-256 为 `0354725e3ddf16801514decb27d0a21d41c2451b524608065f07689cfa57c3d8`（与 `skills/impeccable/scripts/engine-checksums.txt` 中 `impeccable-linux-x64` 一致；仅支持 Linux x86_64）。若该可选引擎已就绪并获得用户明确授权，可通过 Bot 内相对入口离线调用。该入口会把 `IMPECCABLE_HOME`、临时目录与缓存目录限定在 `skills/impeccable/scripts/bin/` 的忽略目录内，保持 `HOME` 与 `PATH` 不变；当启动器或本地引擎缺失、平台不匹配或版本不符时直接失败，不回落全局路径：

```bash
# 仅在已可选放置本地引擎且获用户授权时运行
# 在 frontend-designer Bot 根目录
./scripts/impeccable-local engine-probe

# 或从工作区根目录
./.herdr-bots/bots/frontend-designer/scripts/impeccable-local engine-probe
```

默认限制：不自动安装或运行引擎，仅在已可选放置本地引擎、获得用户明确授权且限定本地离线范围时调用；不自动执行技能脚本或项目分析，不安装 hooks，不启动直播浏览器或截图流程，不发送遥测或上报，不外传项目数据，也不执行下载、更新或安装。`skills/impeccable/scripts/bin/` 属于 Git 忽略产物，不修改上游 89 个技能文件与 `UPSTREAM.sha256` 清单。

## 内置技能

| 技能 | 选择时机 | 来源与许可 |
| --- | --- | --- |
| [impeccable](skills/impeccable/SKILL.md) | 完整设计流程、改版，评审/审计/打磨，排版/动效/文案/边界状态 | [pbakaus/impeccable](https://github.com/pbakaus/impeccable/tree/e27f603ee6259fd7a7bc1429b9006a1bb3f16bca/.agents/skills/impeccable) 固定 commit 的官方 Pi 安装完整副本，Apache-2.0，见 `skills/impeccable/LICENSE`、`NOTICE.md` |
| [frontend-design](skills/frontend-design/SKILL.md) | 建立或重做视觉方向，避免模板化默认审美 | [anthropics/skills](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design)，Apache-2.0，见 `LICENSE.txt` |
| [web-design-guidelines](skills/web-design-guidelines/SKILL.md) | UI 可访问性、交互、表单、响应式与性能检查清单 | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/web-design-guidelines)，MIT |
| [vercel-react-view-transitions](skills/vercel-react-view-transitions/SKILL.md) | React 19.3+ / Next.js 的页面、路由与共享元素过渡 | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-view-transitions)，MIT |
| [prototype](skills/prototype/SKILL.md) | 可选：对比方案、验证交互/状态模型、制作可运行原型（`UI.md` / `LOGIC.md`） | [mattpocock/skills](https://github.com/mattpocock/skills/tree/0cf239c83ccd814b53e8d526dd7bef0e9a49aca3/skills/engineering/prototype)，MIT，见 `skills/prototype/LICENSE` |

技能仅作设计与检查参考；目标仓规则、项目设计系统、品牌规范和用户 brief 优先，冲突处理与脚本边界见 [AGENTS.md](AGENTS.md)。`impeccable` 保留完整上游分发资源（含 scripts、agents、字体索引、浏览器 bundle 与引擎校验表）；`prototype` 为可选能力，常规设计、实现和评审无需先出原型。

## 更新与校验

来源 commit、npx 安装命令（固定 commit 路径、保留默认审计）、裁剪/保留说明和复现步骤记录在 [SOURCES.md](SOURCES.md)。`UPSTREAM.sha256` 记录 89 个上游技能文件的 SHA-256（不含 Git 忽略的 `skills/impeccable/scripts/bin/` 本地引擎与私有状态），可在 Bot 根目录用 `sha256sum -c UPSTREAM.sha256`（macOS 用 `shasum -a 256 -c UPSTREAM.sha256`）核对完整性。更新时在隔离临时目录执行 `SOURCES.md` 中的 `npx skills add ...` 命令，核对新 commit、许可与上游文件清单后同步文件并更新来源与校验清单，再从工作区根目录运行：

```bash
node skills/herdr-bots/scripts/bots.mjs ls
node skills/herdr-bots/scripts/bots.mjs doctor
node skills/herdr-bots/scripts/bots.mjs resolve frontend-designer --json
git check-ignore -v .herdr-bots/bots/frontend-designer/skills/impeccable/scripts/impeccable
# 若已按需放置可选本地引擎，可另行核对：
./.herdr-bots/bots/frontend-designer/scripts/impeccable-local engine-probe
```

确认五个技能无重复名称、无失效软链、无嵌套 `.git` 或本机绝对路径，且关键文件未被 `.gitignore` 排除。`run` 会调用真实模型；无模型验证时用 `resolve frontend-designer --json` 检查注入路径，并在临时副本中用 Pi 的技能发现逻辑确认五个 `skills/<name>/SKILL.md` 均可见。
