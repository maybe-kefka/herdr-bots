# 组织双轴独立审查

1. 锁定决策提交 BASE 与已提交的候选 HEAD_SHA。用 `git merge-base --is-ancestor "$BASE" "$HEAD_SHA"` 验证范围。检查工作区干净、比较非空。两轴都使用 `git diff "$BASE...$HEAD_SHA"` 和 `git log --oneline "$BASE..$HEAD_SHA"`。版本固定后暂停改动，直到两轴都交付或明确失败。
2. 按[审查契约](../../../../../skills/iteration-protocol/references/review.md)（或 `bots skills read iteration-protocol references/review.md`）分别写 review-std-brief.md 和 review-spec-brief.md。每份只含本轴的材料，附目标仓必要规则和自己的回报 ID。确认角色授权与启动配置可用。
3. 按[终端约定](../../../../../skills/iteration-protocol/references/lifecycle.md)分别预览两次 `bots resolve`。两次都用 `MODE=ro`。核对角色、`mode=ro`、工作树、启动配置、`cliCommand.trust`、scope、独立终端名、brief 和 `watcher.owner`。按下面两行的参数分别执行 `bots run`，第一名排队后即启动第二名，无需等待第一份报告。

| ROLE | NAME | TASK | BRIEF |
| --- | --- | --- | --- |
| `standards-reviewer` | `review-std-$ROUND` | `Standards` | `$SCRATCH/review-std-brief.md` |
| `spec-reviewer` | `review-spec-$ROUND` | `Spec` | `$SCRATCH/review-spec-brief.md` |

4. 两次派发使用全新上下文。两轴独立回报后，核对实际终端、SHA、轴与正文，将原文分别保存到 review-std.md 和 review-spec.md。缺少结论、投递失败、权限或证据不足时保留阻塞状态。对建议和缺陷逐项记录处理及证据。回收已验收的审查终端。
5. 修复后归档旧报告，更新候选 SHA 和两份 brief，以新终端重新执行两轴。最终回报前运行受控只读工具 `check-review`（参数来自交接单及已核实的本轮状态；工作树或提交发生变化时重新验证）：

```bash
bots tools run check-review \
  --arg worktree="$WT" --arg branch="$BRANCH" \
  --arg base="$BASE" --arg head="$HEAD_SHA" \
  --arg scratch="$SCRATCH" --arg implementer="$HC_TERMINAL_ID"
```
