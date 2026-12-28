---
name: iteration-review
description: 在全新只读上下文中结合 code-review 审查指定 base 与 head 间的 Standards 或 Spec 单个轴，返回带版本、依据和定位的独立结论。
---

# 独立单轴审查

1. 读[审查契约](../iteration-protocol/references/review.md)及指定 brief，结合 `code-review` 技能的审查方法论（优先遵循目标仓 `docs/agents/issue-tracker.md` 与 `docs/agents/domain.md`，未配置时以 `$SCRATCH/spec.md` 与 `$SCRATCH/issues/` 为本地追踪器）。核对当前工作树、分支、完整 base 和 head、唯一轴与回报对象。缺少范围或轴时请求补齐。只接收该轴需要的材料，保持独立判断。
2. 用只读 Git 命令核对两个提交存在、base 是 head 的祖先、HEAD 等于指定 head，工作树干净且差异非空。使用 `git --no-optional-locks status --porcelain`、`git log --oneline "$BASE..$HEAD_SHA"`、`git diff --no-ext-diff --no-textconv "$BASE...$HEAD_SHA"`。禁止修改代码、运行构建、写报告文件或进一步派发。
3. 按当前角色注入的单轴规则审查，核对 brief 的 axis 与职责一致。缺少必要来源、范围错误或版本漂移时向派发者返回 `[BLOCKED]`。
4. 在回报前再次核对 HEAD 和干净状态。按固定五行头及正文输出。使用 `HC_TERMINAL_ID` 标识自己，列出可核对的定位和依据。审查报告保持[审查契约](../iteration-protocol/references/review.md)的原始文本，不套 `[RESULT]` 信封；由父终端收集，或用 `bots send <owner> "<完整报告>"`（需要裸命令时用 `hc get "$HC_TERMINAL_ID"` 核实 `labels.owner` 后 `hc send "$OWNER" "$MESSAGE"`）按[终端约定](../iteration-protocol/references/lifecycle.md)回报一次。完成后等待回收。
