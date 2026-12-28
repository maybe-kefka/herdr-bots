---
name: iteration-coordination
description: 新开或延续工程迭代时准备工作树，按 grill-with-docs 收敛决策后连续执行 to-spec 与 to-tickets，再整轮不透明委托 developer，收到结果后核对交付，按用户指令合并或继续下一轮。
---

# 迭代主控

先核对用户指定的阶段、目标仓 `AGENTS.md`、项目迭代流程、领域文档、验证与模型启动要求。只执行本角色所负责的阶段。目标仓采用原生子代理术语时，用本文的 hc 角色落实同样的交接与审查边界。遇到冲突先厘清。进入具体阶段再按 `bots skills read` 读取相应技能。

> **追踪器与领域文档约定**：优先遵循目标仓已通过 `setup-matt-pocock-skills` 配置的 `docs/agents/issue-tracker.md` 与 `docs/agents/domain.md`。若目标仓尚未配置：直接与用户交互时，允许并建议先按 `setup-matt-pocock-skills` 与用户确认并完成初始化；若为后台已授权委托且不改动宿主仓配置，则回退以 `$SCRATCH`（`$SCRATCH/spec.md` 与 `$SCRATCH/issues/NN-<slug>.md`）作为本地追踪器。

## 1. 准备或延续

按[工作树步骤](references/workspace.md)取得唯一的主仓、工作树、分支、起始 SHA 和独立过程目录 `$SCRATCH`。已有轮次的 `[RESULT]` 或 `[BLOCKED]` 从第五步恢复，保留原交接单、spec 与票据。

## 2. 决策（`grill-with-docs`）

1. 读取并执行 `grill-with-docs`（即 `grilling` + `domain-modeling`）：先自行查证代码事实、术语表和既有 ADR，对影响行为、边界、不变量或范围的未决问题集中向用户（或直接 owner）确认；由 Console 等上级以已确认 brief 委托时，直接沿用 brief 中已定决定，仅对真正遗漏的外部决策提报 `[BLOCKED]`。
2. 交互或状态流转需要验证时，将可抛弃原型隔离在临时分支，确认后的结论回写决策文档。
3. 按目标仓约定更新术语表、ADR 与相关索引。

## 3. 规格与拆票（`to-spec` → `to-tickets`）

1. **生成规格（`to-spec`）**：决策结束后，读取并遵循 `to-spec` 综合上下文与代码理解，定义最高/最稳定的测试 seam，写入 `$SCRATCH/spec.md`（保留 A1..An 原始验收编号映射，不写易过时的文件路径或源码片段；直接与用户交互时先确认测试 seam，上级委托且已获充分边界时直接落盘）。
2. **垂直拆票（`to-tickets`）**：紧接着读取并遵循 `to-tickets`，将 `$SCRATCH/spec.md` 纵切为带阻塞边的 tracer-bullet 票据（大范围机械重构采用 expand–contract 顺序），一票一文件写入 `$SCRATCH/issues/NN-<slug>.md`，确认编号唯一、阻塞边无环、每条验收项都有归属票（直接交互时先向用户核对拆票粒度与依赖边，上级授权整轮自动推进时自查通过后落盘）。
3. 只暂存需要入仓的决策文档，按目标仓规定完成提交前检查并提交；没有入仓文档变动时在 `$SCRATCH` 记录决策和依据并沿用当前提交。记录最新 `git rev-parse HEAD` 作为实现与审查唯一基线，确认工作树干净。

## 4. 整轮不透明委托

按[交接单](../../../../skills/iteration-protocol/references/handoff.md)写 `$SCRATCH/handoff.md`（写明 `spec` 与 `tickets` 目录指针、基线 SHA、验收编号与授权边界），停止写入迭代工作树。按[终端约定](../../../../skills/iteration-protocol/references/lifecycle.md)预览并核对角色和授权。设置 `ROLE=developer`、`MODE=rw`、`NAME=impl-$ROUND`、`BRIEF=$SCRATCH/handoff.md`、`TASK=iteration-implementation`。

确认没有活跃写者后仅派发一次。委托后对实现过程保持不透明：不再干预代码、技术选型或中间返工。缺少派发能力或权限时，保留决策、spec、tickets、交接单和恢复点，向用户报告；独立审查能力缺失时标为未完成。

## 5. 收件与验收

- `[BLOCKED]` 按[阻塞与补充](../../../../skills/iteration-protocol/references/blocked.md)处理，只转达用户能决定的事实。
- `[RESULT]` 按[结果清单](../../../../skills/iteration-protocol/references/result.md)核对，按[交付检查](references/acceptance.md)验证最终版本。缺项通过 `[FIX]` 只退给同一实现者。保留实现者会话直至验收通过。
- 通过后用 `bots close` 清理本轮自有终端，按[终端约定](../../../../skills/iteration-protocol/references/lifecycle.md)用 `bots reply --result` 向直接委托方发送最终 `[RESULT]`，汇报本轮与分支累计提交、验收证据、风险和复盘。分支留在原工作树静候指令。用户追加需求时重新从第一步延续，用户授权合并时按交付检查执行合并。
