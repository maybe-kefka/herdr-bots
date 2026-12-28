# 工作树

用 `git worktree list --porcelain` 定位主工作区和已登记工作树，查明目标仓的主干与本轮起点。主工作区只读。独立工作树（默认 `$REPO/.worktrees/<feature>`）只承载代码与提交；过程目录按目标仓规则选择（默认工作树内 `.scratch/<round>/`，需要跨工作树保留时经目标仓允许使用主仓已忽略的同名目录），只放交接单、简报、审查回执和结果等过程文件。清理工作树前按目标仓规则归档。

## 新开

确认基线无歧义、分支和目标目录尚未占用。按目标仓规则核对 `.worktrees/` 和过程文件的 Git 忽略状态。需新增本地忽略规则时用 `git rev-parse --git-path info/exclude` 定位，保留原内容。检查目标路径中已有跟踪文件，避免覆盖。

```bash
git -C "$REPO" worktree add -b "$BRANCH" "$WT" "$START"
git -C "$WT" status --porcelain
git -C "$WT" rev-parse HEAD
```

约定 `WT=$REPO/.worktrees/<feature>`，`BRANCH=<type>/<feature>`。所有变量均使用已核实的具体值。

## 延续

先只读核对四项前提。

1. 原工作树在目标仓独立工作树目录内，检出非主干分支，属于同一 Git 仓库。
2. `git -C "$WT" rev-list --count "$MAIN..HEAD"` 大于零。
3. `git -C "$WT" status --porcelain` 为空。用 hc 终端清单、当前 cwd 和上轮交接核实没有活跃写者。
4. 目标唯一。多个候选时列出路径、分支和最新提交，交给用户选择。

前提不满足时保持只读，报告缺口。通过后读取既有术语、ADR、上轮 spec 与复盘，复用原分支与工作树，另建唯一过程目录。首次和延续都记录绝对路径、主干、起始提交与本轮标识，随后在决策阶段刷新实现基线。
