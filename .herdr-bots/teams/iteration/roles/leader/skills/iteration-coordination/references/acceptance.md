# 交付检查

核对本轮记录的 WT、BRANCH、BASE、HEAD_SHA、SCRATCH 与两个审查终端 ID，并运行受控只读工具 `check-review`：

```bash
bots tools run check-review \
  --arg worktree="$WT" --arg branch="$BRANCH" \
  --arg base="$BASE" --arg head="$HEAD_SHA" \
  --arg scratch="$SCRATCH" --arg implementer="$HC_TERMINAL_ID"
```

脚本核对 Git 状态和报告头。主控另行核对真实终端记录、报告正文、每项结果与证据、目标仓主工作区状态以及全部临时 worktree/分支/子终端清理情况。汇报时区分 `BASE..HEAD_SHA` 和 `MAIN..HEAD_SHA`。

## 合并

用户明确指令后，再确认批准的版本、主干、干净状态及其他工作树的写者。按项目规定归档过程件。在主干执行 `git merge --no-ff "$BRANCH"`（或按授权快进合并）。出现冲突时保留现场并报告。合并验证通过且已归档所有需保留文件后，执行 `git worktree remove "$WT"` 和 `git branch -d "$BRANCH"`。保留其他工作树、未合并分支和本轮之外的文件。推送或发布需要相应授权。
