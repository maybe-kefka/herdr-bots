# 主控交给实现者的 handoff.md

使用绝对路径。主控完成 `grill-with-docs`（决策）→ `to-spec` → `to-tickets` 后，在停止写入前建立本轮交接单，给每个用户验收目标固定编号，并附上已冻结的 `spec.md` 与 `issues/` 路径。下列字段构成交接单。

```text
round: <唯一短标识>
repo: <主仓>
worktree: <主迭代工作树（integration branch）>
branch: <integration 分支>
base: <决策提交后的完整 SHA>
scratch: <本轮过程目录>
owner: <主控终端 ID>
decisions: <术语表、ADR、原型结论、研究记录或决策纪要>
spec: <$SCRATCH/spec.md 绝对路径>
tickets: <$SCRATCH/issues/ 绝对路径与票据 DAG 清单>
previous: <续做时上一轮 spec、复盘和仍生效的决策，首次填无>
acceptance:
- A1 <可直接观察的用户行为及预期结果>
- A2 <失败路径或边界行为>
out-of-scope: <本轮明确排除的需求>
authorization: <写入范围、按票派发 worker 与独立只读双轴审查及额外授权>
```

保留用户约束的原意。主控交付后对实现过程保持不透明：`developer` 按 `implement-spec` 自行编排 frontier、派发全新 `worker` worktree 并合回 integration branch、组织双轴审查与集中修复。把 [result.md](result.md) 作为验收清单。实现者接管前确认 worktree、branch、base、scratch、spec 与 tickets 全部匹配。
