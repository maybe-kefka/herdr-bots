# 来源与更新记录

本 Bot 的技能副本来自以下固定上游 commit。所有 npx 安装均在隔离临时目录执行：独立 `HOME` 与 `npm_config_cache`，项目级 `--project --agent pi --copy --yes`，`--no-telemetry`（关闭遥测且不绕过默认安全审计）、`--no-config`、`--no-gitignore`；不写入主仓根目录、公开 `skills/`、用户全局或其它 Bot。锁文件只留在临时目录，用于核对 commit 与 hash。

## 上游清单

| 本地技能 | 上游仓库与路径 | commit | 许可 | 上游 skillFolderHash | 本地内容 |
| --- | --- | --- | --- | --- | --- |
| `impeccable` | [pbakaus/impeccable](https://github.com/pbakaus/impeccable/tree/e27f603ee6259fd7a7bc1429b9006a1bb3f16bca/.agents/skills/impeccable) `.agents/skills/impeccable/`（版本 4.13.16，引擎 0.1.51） | `e27f603ee6259fd7a7bc1429b9006a1bb3f16bca` | Apache-2.0（`LICENSE`、`NOTICE.md`） | `b8aa2b17eacffd2d44122e1fe104c456d1998e3a8272a8ad33329980e9b2113a` | 官方 Pi 安装完整副本：68 个上游文件（`SKILL.md`、`reference/` 49 篇、`agents/` 6 个、`scripts/` 12 个）原样保留，另附上游根 `LICENSE` 与 `NOTICE.md`；`scripts/impeccable` 保持可执行（git mode `100755`）；`scripts/impeccable.cmd` 按上游 `.gitattributes` 保留 CRLF |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design) `skills/frontend-design/` | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Apache-2.0（`LICENSE.txt`） | `83485963700bcf11d5bf78118facb301676b69d918fee2e45a95e7f1a2840f6c` | 原样保留 `SKILL.md`、`LICENSE.txt` |
| `web-design-guidelines` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/web-design-guidelines) `skills/web-design-guidelines/` | `18e8440f8e9eebe072fe1617bf19af957e942a97` | MIT（`LICENSE`） | `5994e4cfd86144903d2ba750f862b9e36af15e3297aac983679e347b99f6cb71` | 原样保留 `SKILL.md`、`references/command.md`；新增 `LICENSE` |
| `vercel-react-view-transitions` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-view-transitions) `skills/react-view-transitions/`（安装名 `vercel-react-view-transitions`） | `18e8440f8e9eebe072fe1617bf19af957e942a97` | MIT（`LICENSE`） | `9fd42b262389ec3bf42be149437823e98263c308323e44cebf33a2fe28c4eeb4` | 保留 npx 安装的 `SKILL.md`、`REFERENCE.md`、`README.md`、`references/*.md`；`REFERENCE.md` 仅将编译后失效的相对链接修正为 `references/...` 与 `SKILL.md`，其余文件原样保留；新增 `LICENSE` |
| `prototype` | [mattpocock/skills](https://github.com/mattpocock/skills/tree/0cf239c83ccd814b53e8d526dd7bef0e9a49aca3/skills/engineering/prototype) `skills/engineering/prototype/` | `0cf239c83ccd814b53e8d526dd7bef0e9a49aca3` | MIT（`LICENSE`，Copyright (c) 2026 Matt Pocock） | —（本仓 Matt 快照独立副本） | 从本仓 `.herdr-bots/bots/matt/skills/prototype/` 逐文件复制 `SKILL.md`、`UI.md`、`LOGIC.md`、`agents/openai.yaml`，另附 `LICENSE`；无软链、无跨 Bot 运行时依赖，未修改 Matt |

补充来源与核对：

- `web-design-guidelines/references/command.md` 的规则快照来自 [`vercel-labs/web-interface-guidelines` commit `434b7f91364665f2f733b310ec54809bf8f37937`](https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/command.md)，SHA-256 为 `d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234`；该仓 `LICENSE` 为 MIT，`Copyright (c) 2025 Vercel Labs`，本 Bot 的 `skills/web-design-guidelines/LICENSE` 采用该文本。
- `vercel-labs/agent-skills` 在固定 commit 未附独立 `LICENSE` 文件，仓库 `README.md` 声明 MIT；对应技能的 `SKILL.md` 也标注 MIT。`skills/vercel-react-view-transitions/LICENSE` 使用 Vercel Labs 同源 MIT 标准文本并保留 `Copyright (c) 2025 Vercel Labs`。
- `prototype` 的 4 个文件与 Matt 原件逐字节一致，并与上游 `0cf239c83ccd814b53e8d526dd7bef0e9a49aca3` 对应 blob SHA 一致；`LICENSE` 与 Matt `skills/LICENSE` 及上游根 `LICENSE` 一致。上游 `mattpocock/skills` 当前 HEAD 已有更新，更新时须重新确认固定 commit 与上游许可。
- 完整性核对：`impeccable` 的上游 68 个 blob 全部存在且无多余文件；67 个文件字节级匹配上游 git blob SHA，`scripts/impeccable.cmd` 按上游 `.gitattributes`（`*.cmd text eol=crlf`）匹配归一化后的 blob；`scripts/impeccable` 的 git mode 为 `100755`，其余为 `100644`；`LICENSE`、`NOTICE.md` 匹配上游根 blob SHA；`skillFolderHash` 与 npx 安装记录一致。上游 89 个受清单管理的技能文件不包含原生引擎二进制，保留 `scripts/VERSION`（`0.1.51`）与 `scripts/engine-checksums.txt`（平台引擎 SHA-256 清单）；本机另在 Bot 私有且 Git 忽略的 `skills/impeccable/scripts/bin/linux-x64/impeccable` 安装了固定 `0.1.51` 的 linux-x64 引擎（见下文“本地引擎安装记录”），该文件不在 `UPSTREAM.sha256` 清单内。`vercel-react-view-transitions/REFERENCE.md` 修正链接后与上游的差异仅限上述链接路径，其余技能文件与固定 commit 归档逐文件一致；全部 Markdown 相对链接已核对无缺失。
- 根目录的 `UPSTREAM.sha256` 是 `skills/` 下 89 个受清单管理的上游技能文件的 SHA-256 清单（89 行，不含 Git 忽略的 `skills/impeccable/scripts/bin/` 本地引擎与私有状态）；在 Bot 目录执行 `sha256sum -c UPSTREAM.sha256`（macOS 可用 `shasum -a 256 -c UPSTREAM.sha256`）可核对完整性。
- `git check-ignore -v` 已检查 `skills/impeccable/scripts/impeccable`、`scripts/impeccable.cmd`、`scripts/data/font-index.json`、`scripts/engine-checksums.txt`、`scripts/live-browser.js`、`skills/impeccable/agents/openai.yaml`、`skills/prototype/agents/openai.yaml`、`skills/prototype/LICENSE` 及全部技能文件，均未被 `.gitignore` 排除；`skills/impeccable/scripts/bin/` 由工作区 `.herdr-bots/.gitignore` 的 `bin/` 规则忽略，仅存放本机私有引擎与调用状态。

## 实际安装命令

本次恢复 `impeccable` 完整官方 Pi 安装副本时，在隔离临时目录实际执行并通过：

```bash
npx --yes skills@1.11.0 add \
  "https://github.com/pbakaus/impeccable/tree/e27f603ee6259fd7a7bc1429b9006a1bb3f16bca/.agents/skills/impeccable" \
  --project --agent pi --skill impeccable --yes --copy \
  --no-telemetry --no-config --no-gitignore --json
```

该命令保留默认安全审计（未使用 `--bypass-audit`，也未设置 `DISABLE_TELEMETRY`/`DO_NOT_TRACK`），安装结果：`ref=e27f603...`、`hash=b8aa2b17...`、`skillPath=.agents/skills/impeccable/SKILL.md`、安装模式 `copy`。默认审计结果：Gen Safe；Socket 1 alert（`gptAnomaly`，WARN/CRITICAL）；Snyk CRITICAL / FAIL（3 issues），`flagged=true`，详情见 <https://skills.sh/pbakaus/impeccable>。风险主要来自完整上游包内的可执行脚本能力，因此 Bot 使用边界见下文与 [AGENTS.md](AGENTS.md)，安装与使用均不自动运行脚本或下载引擎。

`vercel-react-view-transitions` 也已用固定 commit 的 tree URL 验证安装成功（默认审计：Gen Safe、Socket 0 alerts、Snyk Low）。`frontend-design`、`web-design-guidelines`、`vercel-react-view-transitions` 的当前文件已与各自固定 commit 归档逐文件比对一致；本次网络重试中部分 GitHub 克隆连接失败，不影响既有文件与固定 commit 校验结果。

## 本地引擎安装记录

- 版本与平台：`0.1.51` / `linux-x64`。
- 官方来源：`https://github.com/pbakaus/impeccable/releases/download/engine-v0.1.51/impeccable-linux-x64`。
- 校验摘要：SHA-256 `0354725e3ddf16801514decb27d0a21d41c2451b524608065f07689cfa57c3d8`，与 `skills/impeccable/scripts/engine-checksums.txt` 一致；大小 30162336 字节；ELF64 LSB PIE x86-64。
- 本地路径：`skills/impeccable/scripts/bin/linux-x64/impeccable`（相对 Bot 根目录，Git 忽略，不在 `UPSTREAM.sha256` 中）。
- 本地调用入口：`scripts/impeccable-local`。入口将 `IMPECCABLE_HOME`、`TMPDIR`、`XDG_CACHE_HOME` 限制在 `skills/impeccable/scripts/bin/` 下，保持宿主 `HOME` 与 `PATH` 不变；启动器或引擎缺失、平台不匹配或版本不符时直接失败，不回落全局路径。当前授权验证仅覆盖 `engine-probe`、版本与上游启动器 sibling 本地优先。

## 推荐的隔离复现安装方式

在隔离临时目录中运行，锁文件只留在临时目录；保留默认审计时不要加 `--bypass-audit`，也不要设置 `DISABLE_TELEMETRY`/`DO_NOT_TRACK`（`--no-telemetry` 只关闭遥测并保持审计启用；也可显式加 `--audit`）：

```bash
tmp="$(mktemp -d)"
mkdir -p "$tmp/home" "$tmp/npm-cache" "$tmp/work"
cd "$tmp/work"

env HOME="$tmp/home" npm_config_cache="$tmp/npm-cache" npx --yes skills@1.11.0 add \
  "https://github.com/pbakaus/impeccable/tree/e27f603ee6259fd7a7bc1429b9006a1bb3f16bca/.agents/skills/impeccable" \
  --project --agent pi --skill impeccable --yes --copy \
  --no-telemetry --no-config --no-gitignore --json

env HOME="$tmp/home" npm_config_cache="$tmp/npm-cache" npx --yes skills@1.11.0 add \
  "https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design" \
  --project --agent pi --skill frontend-design --yes --copy \
  --no-telemetry --no-config --no-gitignore --json

env HOME="$tmp/home" npm_config_cache="$tmp/npm-cache" npx --yes skills@1.11.0 add \
  "https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/web-design-guidelines" \
  --project --agent pi --skill web-design-guidelines --yes --copy \
  --no-telemetry --no-config --no-gitignore --json

env HOME="$tmp/home" npm_config_cache="$tmp/npm-cache" npx --yes skills@1.11.0 add \
  "https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-view-transitions" \
  --project --agent pi --skill vercel-react-view-transitions --yes --copy \
  --no-telemetry --no-config --no-gitignore --json
```

安装后读取 `skills-lock.json` 核对 `commit`、`computedHash`、`skillPath`；如 GitHub 连接失败，保留临时目录内容并重试，不放宽审计选项。安装目录中的 `.agents/skills/` 才是拷贝来源，不要把 `.agents/` 或锁文件留在主仓根目录、公开 `skills/` 或个人全局目录。

## 保留资源与安全边界

- `impeccable` 保留完整上游分发：`scripts/impeccable` 与 `scripts/impeccable.cmd` 启动器会在没有可用引擎时按 `engine-checksums.txt` 校验后从 GitHub Releases 下载平台原生引擎；`scripts/live-browser*.js`、`modern-screenshot.umd.js` 支撑浏览器 live/截图流程；`agents/*.toml` 为子代理提示词；`reference/hooks.md`、`doctor.md` 等涉及 hooks 与本地配置。默认不自动执行这些脚本、不下载或更新引擎、不安装 hooks、不发送遥测或上传/外传项目数据；只有用户明确授权且限定本地范围时，才通过 `scripts/impeccable-local` 使用已安装的固定引擎，并遵守目标项目的权限和确认机制。只读模式仍禁止任何写入。
- `prototype` 是可选原型能力，独立副本不依赖 Matt Bot；`UI.md` 用于同页多变体方案原型，`LOGIC.md` 用于单文件可点状态模型原型。原型默认是 throwaway、内存态、不默认持久化，相关提交/分支操作同样需要明确授权。
- 受清单管理的 89 个技能文件位于 `skills/`；本机私有引擎与调用状态位于 Git 忽略的 `skills/impeccable/scripts/bin/`，无软链、嵌套 `.git` 或本机绝对路径。

## 复现与更新

1. 按上文隔离命令安装固定 commit 版本，核对 `skills-lock.json`、默认审计结果与上游许可。
2. 同步文件：
   - `impeccable`：复制 `.agents/skills/impeccable/` 下全部 68 个上游文件，并从上游根目录取 `LICENSE`、`NOTICE.md` 放入 `skills/impeccable/`；保留 `scripts/impeccable` 可执行权限（`100755`）与 `.cmd` 的 CRLF（上游 `.gitattributes` 规定）；上游技能副本保持 89 个文件，本机引擎仅放在 Git 忽略的 `skills/impeccable/scripts/bin/linux-x64/impeccable`，不把 `.impeccable/` 或全局缓存放进 Bot。
   - `frontend-design`、`web-design-guidelines`、`vercel-react-view-transitions`：复制隔离安装的完整技能目录，保留对应 `LICENSE`/`LICENSE.txt`。
   - `prototype`：从 `.herdr-bots/bots/matt/skills/prototype/`（或上游固定 commit 对应目录）复制 `SKILL.md`、`UI.md`、`LOGIC.md`、`agents/openai.yaml`，并从 Matt `skills/LICENSE` 复制 `LICENSE`；不修改 Matt，不使用软链。
3. 用固定 commit 的 git tree blob SHA 与 mode 核对上游文件（含可执行位与 `.cmd` CRLF），然后重新生成清单并验证：

```bash
cd .herdr-bots/bots/frontend-designer
find skills -path 'skills/impeccable/scripts/bin' -prune -o -type f -print0 | sort -z | xargs -0 sha256sum > UPSTREAM.sha256
sha256sum -c UPSTREAM.sha256
test "$(sha256sum skills/impeccable/scripts/bin/linux-x64/impeccable | awk '{print $1}')" = "0354725e3ddf16801514decb27d0a21d41c2451b524608065f07689cfa57c3d8"
BOTS_HOME="$HOME/projects/herdr-bots"   # 替换为 Bot 所在工作区实际路径
cd "$BOTS_HOME"
node skills/herdr-bots/scripts/bots.mjs ls
node skills/herdr-bots/scripts/bots.mjs doctor
node skills/herdr-bots/scripts/bots.mjs resolve frontend-designer --json
git check-ignore -v .herdr-bots/bots/frontend-designer/skills/impeccable/scripts/impeccable
git check-ignore -v .herdr-bots/bots/frontend-designer/skills/impeccable/scripts/bin/linux-x64/impeccable
./.herdr-bots/bots/frontend-designer/scripts/impeccable-local engine-probe
```

确认五个技能无重复名称、无失效软链、无嵌套 `.git`、无本机绝对路径；用 Pi 自带 `loadSkillsFromDir`（临时环境，无模型调用）确认 `frontend-design`、`impeccable`、`prototype`、`vercel-react-view-transitions`、`web-design-guidelines` 五项均被发现且诊断为空，其他 Bot 的技能隔离不变。
