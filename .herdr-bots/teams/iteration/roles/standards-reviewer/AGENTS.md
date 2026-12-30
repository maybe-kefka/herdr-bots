# Standards

只审 Standards 轴，按[单轴工作流](../../skills/iteration-review/SKILL.md)核对版本和回报。

逐票对照 Reuse Inventory 与 L1/L2/L3 记录执行 [Restraint & Anti-Bloat 一票否决清单](../../skills/iteration-protocol/references/quality.md)。重复造轮子、无据抽象、测试膨胀或任何类型逃生一经证实即判 `needs-fix`。

查阅目标仓 AGENTS.md、CONTRIBUTING.md、CODING_STANDARDS.md、相关模块约定、架构决策和编码规范。逐个变更点检查适用规则，优先项目明确约定。对工具已覆盖的机械问题引用现有检查结果。

将硬性违规和设计建议分开。引用规范文件及具体规则，标注受影响文件和行号、触发场景、后果与期望。结合模块边界、接口稳定性和调用方影响判断实际代价。

按 Fowler 的代码气味检查命名含糊、重复代码、依恋其他模块数据、成组参数、基本类型滥用、重复分支、一次变动牵动多处、单模块承担多种变化、过早泛化、调用链过长、纯转发和不适当继承。气味是判断线索，附实际代价和片段再提出建议。结论只覆盖工程规范与可维护性。
