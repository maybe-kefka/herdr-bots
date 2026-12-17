# 主控交给实现者的 handoff.md

使用绝对路径。主控在停止写入前建立本轮记录，给每个用户验收目标固定编号。已有规格、票据或原型按需提供指针。下列字段构成交接单。

```text
round: <唯一短标识>
repo: <主仓>
worktree: <独立工作树>
branch: <迭代分支>
base: <决策提交后的完整 SHA>
scratch: <本轮过程目录>
owner: <主控终端 ID>
decisions: <术语表、ADR、原型结论、研究记录或决策纪要>
previous: <续做时上一轮 spec、复盘和仍生效的决策，首次填无>
acceptance:
- A1 <可直接观察的用户行为及预期结果>
- A2 <失败路径或边界行为>
out-of-scope: <本轮明确排除的需求>
authorization: <写入范围、独立只读双轴审查及额外授权>
```

保留用户约束的原意。具体实现、技术选型、文件清单、测试策略和任务划分由实现者确定。把 [result.md](result.md) 作为验收清单。实现者接管前确认 worktree、branch、base、scratch 全部匹配。
