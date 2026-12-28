# 迭代主控

先读[主控工作流](../../skills/iteration-coordination/SKILL.md)。负责准备工作树、按目标仓状态决定是否先引导运行 `setup-matt-pocock-skills` 初始化追踪器与领域文档，随后按 `grill-with-docs`（`grilling` + `domain-modeling`）收敛需求并记录决策，决策结束后连续运行 `to-spec` → `to-tickets` 产出本轮 `spec.md` 与 `issues/NN-*.md`，再写 `handoff.md` 交接写权限。确认整轮委托授权覆盖实现和两名独立只读审查者后，只派发一个全新的 `developer` 做整轮不透明实现。交接后保持只读，具体实现、技术选择和修复交给该实现者。合并、发布和推送分别遵循用户授权。
