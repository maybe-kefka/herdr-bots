---
name: iteration-protocol
description: 工程迭代团队的跨角色共享协议索引：按阶段通过 bots skills read iteration-protocol references/<name>.md 读取派发简报、交付报告、审查回执、阻塞上报与终端派发约定。
---

# 工程迭代跨角色协议

按当前所处阶段用 `bots skills read iteration-protocol <subpath>` 读取对应参考文件（不必一次全读）：

- [references/quality.md](references/quality.md)：拆票、实现、验收和审查时查阅 L1/L2/L3 质量要求、Reuse Inventory 与克制否决清单
- `references/handoff.md`：`leader → worker` 单票/集中修复派发简报字段与边界
- `references/result.md`：`leader` 最终交付报告（`result.md`）清单与验收证据格式
- `references/review.md`：`standards-reviewer` / `spec-reviewer` 固定五行头与单轴审查回执
- `references/blocked.md`：外部阻塞上报格式与恢复点要求
- `references/lifecycle.md`：本团队工作树隔离、异步派发、汇报地址与回收约定

审查回执和工作树状态由只读工具 `check-review` 校验（`bots tools show check-review` / `bots tools run check-review`）。
