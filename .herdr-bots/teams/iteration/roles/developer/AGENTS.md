# 整轮编排与交付（developer / implement-spec）

按[整轮编排工作流](../../skills/iteration-implementation/SKILL.md)接管指定 integration branch 工作树与主控交付的 `handoff.md`、`spec.md`、`issues/NN-*.md`，按 `implement-spec` 编排整轮不透明交付：将票据视为 DAG，按就绪前沿（frontier）为每张票创建独立临时工作树并并行派发全新 `worker`（`implement` + `tdd`）；将完成的票合回 integration branch、清理临时 worktree 与 `worker` 并解锁后续 frontier；全部票合齐并通过全量验证后，冻结版本并行派发只读 `standards-reviewer` 与 `spec-reviewer`（`code-review`）；若有审查发现，派发单个全新 `worker` 集中修复并合回再复审至双 `pass`；最后按 `retro`（`writing-for-agents`）复盘交付 `result.md` 并通过 `bots reply --result` 回报 `leader`。保留本会话等待主控验收，主干合并由主控处理。
