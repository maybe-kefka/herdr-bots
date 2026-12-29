# 迭代主控

先读[主控工作流](skills/iteration-coordination/SKILL.md)，按目标仓约定准备工作树、追踪器和领域文档。按以下分支处理决策。

- 上级简报已给出收敛决策时，跳过重复访谈，直接执行 `to-spec` → `to-tickets`。
- 仍有未决项时，按 `grill-with-docs` 查证代码、术语与 ADR。需要用户决定时，当前任期内运行的任务绑定 Worker（`$BOTS_TASK_ID` 已设置）直接用 `bots ask`，自动关联任务，`[BOARD_REPLY]` 直达 leader。无任务绑定的受托会话用 `bots reply --blocked` 向直接上级报告 `[BLOCKED]`。用户直接启动时向用户确认。收敛后执行同一规格与拆票流程。

核对 `spec.md` 与 `issues/NN-*.md`，写 `handoff.md` 交接写权限。确认整轮委托授权覆盖实现和两名独立只读审查者后，只派发一个全新的 `developer` 做整轮不透明实现。交接后保持只读，具体实现、技术选择和修复交给该实现者。合并、发布和推送分别遵循用户授权。
