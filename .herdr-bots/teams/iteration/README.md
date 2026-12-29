# 工程迭代团队

完整集成 Matt Pocock 研发工作流的工程迭代团队。Coordinator 担任 `leader`。Supervisor 获准后可直接用 `bots team run iteration --bg --async` 配合 `--task` 或 `--brief` 派发，`leader` 向原 `owner` 回报；也可由用户直接启动团队。

## 工作流分工

```text
leader (coordinator)
  └─ 准备 integration worktree → grill-with-docs (grilling + domain-modeling)
     → to-spec ($SCRATCH/spec.md) → to-tickets ($SCRATCH/issues/NN-*.md)
     → 写 handoff.md，整轮不透明委托 developer
        └─ developer (coordinator · implement-spec 编排者)
             ├─ 按 tickets DAG 的 frontier 为每张票建独立临时 worktree，并行派发全新 worker
             │    └─ worker (implementer · 叶节点): implement + tdd (+ codebase-design) → 同步 integration branch → 提交并 bots reply
             ├─ 逐票合回 integration branch、清理临时 worktree/分支与 worker、解锁下一批 frontier
             ├─ 全部合齐并过全量门禁 → 冻结版本并行派发 standards-reviewer & spec-reviewer (iteration-review + code-review)
             ├─ 如有发现 → 派单个全新 worker 集中修复合回 → 双轴复审至 pass
             └─ 清理所有临时 worktree/子终端 → retro (+ writing-for-agents) 写 result.md → bots reply leader
```

| 角色 | 默认 Bot | 挂载技能 | 本轮职责 |
| --- | --- | --- | --- |
| [leader](roles/leader/AGENTS.md) | coordinator | 角色私有：`iteration-coordination`、`setup-matt-pocock-skills`、`grill-with-docs`、`grilling`、`domain-modeling`、`to-spec`、`to-tickets` | 准备工作树、按需 `setup-matt-pocock-skills`、决策（`grill-with-docs`）、规格（`to-spec`）、拆票（`to-tickets`）、不透明委托与验收 |
| [developer](roles/developer/AGENTS.md) | coordinator | 角色私有：`iteration-implementation`、`implement-spec`、`retro`、`writing-for-agents` | 持有 integration branch，按 `implement-spec` DAG/frontier 编排 `worker` 并行实现、合并、组织双轴审查与 `retro` 交付 |
| [worker](roles/worker/AGENTS.md) | implementer | 角色私有：`iteration-worker`、`implement`、`tdd`、`codebase-design` | 叶节点（`spawn=[]`），在全新上下文与独立临时 worktree 中按 TDD 完成单票或单轮集中修复 |
| [standards-reviewer](roles/standards-reviewer/AGENTS.md) | reviewer | 共享：`iteration-review`、`code-review` | 独立只读核对 integration branch 的工程规范与可维护性 |
| [spec-reviewer](roles/spec-reviewer/AGENTS.md) | reviewer | 共享：`iteration-review`、`code-review` | 独立只读核对 integration branch 的规格与验收符合度 |

> 角色独占技能放在各自 `roles/<role>/skills/` 自动发现，两个审查者共用的 `iteration-review` 与 `code-review` 留在 `skills/` 并由 [team.jsonc](team.jsonc) 显式选用。其中 13 个上游工作流技能同步自本仓 `.herdr-bots/bots/matt/skills/`（上游 `mattpocock/skills` 快照 `a4351dd7ce7ab86cc94a183efb05abaccbae2470`），保持自包含以便团队目录独立迁移；更新 `matt` 技能时同步刷新对应目录。

## 预览与运行

在本仓根目录直接运行打包 Skill（无需项目安装），将 `TARGET` 设为目标仓绝对路径，检查角色、启动配置、技能和工作目录：

```bash
B="node skills/herdr-bots/scripts/bots.mjs"
$B team show iteration
$B team resolve iteration --all --cwd "$TARGET"
$B team resolve iteration --cwd "$TARGET"
$B team resolve iteration --role worker --cwd "$TARGET"
$B team resolve iteration --role spec-reviewer --cwd "$TARGET"
```

在 hc 管理的终端执行 `$B team run iteration --cwd "$TARGET"`。普通终端可以通过以下命令让主控获得 hc 回报地址。终端名须未被占用。

```bash
$B team resolve iteration --cwd "$TARGET" --bg --name iteration-lead
$B team run iteration --cwd "$TARGET" --bg --name iteration-lead
hc attach iteration-lead
```

向主控描述目标和范围，例如“新开一轮导出功能迭代。用户能下载筛选后的结果，空结果保留表头。授权整轮委托实现（含按票派发 worker 与两个独立只读审查），完成后待合并。”续做时提供上轮工作树和新增目标。合并、推送与发布分别遵循用户授权。

迁移时复制本团队目录和三个独立 Bot，或在调用方配置中绑定可用的同类 Bot。查看 [team.jsonc](team.jsonc) 确认依赖。目标仓存在同类技能时，在调用方 `config.local.jsonc` 的 `roles["iteration/<role>"]` 下为相应角色设置 `"skills": { "cwd": false }`（保留目标仓项目指令），并可按需设置 `launch` 选择 CLI 与模型。按目标仓规则确认实际启动配置和用户授权。

按共享协议技能 [iteration-protocol](skills/iteration-protocol/SKILL.md) 传递[交接单](skills/iteration-protocol/references/handoff.md)、[阻塞信息](skills/iteration-protocol/references/blocked.md)、[审查回执](skills/iteration-protocol/references/review.md)、[交付报告](skills/iteration-protocol/references/result.md)与[终端约定](skills/iteration-protocol/references/lifecycle.md)。每轮使用主迭代工作树（默认 `.worktrees/<feature>`）与独占过程目录（默认 `.scratch/<round>/`），各票临时工作树（`.worktrees/<feature>-t<NN>`）在合回 integration branch 后即时清理。主控核对实际终端、报告正文和验收证据；只读工具 `check-review`（[tools/check-review.mjs](tools/check-review.mjs)）仅验证工作树、版本与回执标识，作者身份和判断质量需另行核对。

```bash
bots tools run check-review \
  --arg worktree="$WT" --arg branch="$BRANCH" \
  --arg base="$BASE" --arg head="$HEAD_SHA" \
  --arg scratch="$SCRATCH" --arg implementer="$IMPL_ID"
```
