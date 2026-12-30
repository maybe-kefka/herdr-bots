# 主控派发 worker 的简报约定（handoff.md）

使用绝对路径，只传指针不复制全文。`leader` 按 DAG frontier 派发单票 `worker`（或单轮集中修复 `worker`）时，每份 brief 包含下列字段：

```text
round: <唯一短标识>
ticket: <票号如 T01，或 fix-1>
repo: <主仓>
worktree: <该票专属临时工作树 .worktrees/<feature>-t<NN> 或 -fix<N>>
branch: <该票临时分支>
integration-branch: <integration 分支>
base: <派发时 integration branch 完整 SHA>
scratch: <本轮过程目录>
owner: <leader 终端 ID>
spec: <$SCRATCH/spec.md 绝对路径>
ticket-file: <$SCRATCH/issues/NN-*.md 或 $SCRATCH/fix-N.md 绝对路径>
research: <$SCRATCH/research-notes.md（可选）>
acceptance: <本票关联验收编号，如 A1, A3>
checks: <按目标仓约定列出本票适用的质量层级、验证命令、通过条件和未配置项>
out-of-scope: <本票明确禁止修改的范围>
```

派发前按[质量与克制协议](quality.md)核对票据的 Reuse Inventory，集中修复时沿用并更新受影响票据的盘点。

`worker` 接管前确认专属临时工作树、分支、基线与票据路径匹配，严禁触碰主仓或其他票的工作树，严禁再派生子代理。完成后同步 `integration-branch` 最新提交、通过验证并提交到本票分支，再通过 `bots reply --result` 向 `leader` 回报提交 SHA 与证据。
