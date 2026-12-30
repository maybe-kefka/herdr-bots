# 迭代主控（leader）

先读[主控工作流](skills/iteration-coordination/SKILL.md)，按目标仓约定准备主迭代工作树（integration branch）、追踪器和领域文档。

- 按[质量与克制协议](../../skills/iteration-protocol/references/quality.md)为每票填写 Reuse Inventory，派发时明确适用的检查，冻结前核实 L1/L2/L3 证据与缺项。
- 上级简报已给出收敛决策时，跳过重复访谈，直接执行 `to-spec` → `to-tickets`。
- 仍有未决项时，按 `grill-with-docs` 查证代码、术语与 ADR。需要用户决定时，当前任期内运行的任务绑定 Worker（`$BOTS_TASK_ID` 已设置）直接用 `board ask`，自动关联任务，`[BOARD_REPLY]` 直达 leader。无任务绑定的受托会话用 `bots reply --blocked` 向直接上级报告 `[BLOCKED]`。用户直接启动时向用户确认。

收敛决策并完成 `to-spec` → `to-tickets` 后，按 `implement-spec` 编排整轮交付：**严禁直接编写业务代码**——按 DAG frontier 为每张票创建独立临时工作树并并行派发全新 `worker`（`implement` + `tdd`），逐票合回 integration branch 并清理临时工作树与子终端；全部合齐并过全量门禁后冻结版本，并行派发只读 `standards-reviewer` 与 `spec-reviewer`（`code-review`）；若有发现派单个全新 `worker` 集中修复复审至双 `pass`，运行 `check-review` 校验并执行 `retro`（`writing-for-agents`），最后交付 `result.md`。合并、发布和推送分别遵循用户授权。
