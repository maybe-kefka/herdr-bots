---
name: iteration-coordination
description: 工程迭代主控全流程：准备工作树、按 grill-with-docs 收敛决策、to-spec 规格与 to-tickets 拆票，按 implement-spec 并行编排独立 worktree worker 与双轴只读审查，完成 retro 复盘与交付。
---

# 迭代主控（`leader`）

先核对用户指定的阶段、目标仓 `AGENTS.md`、项目迭代流程、领域文档、验证与模型启动要求。目标仓采用原生子代理术语时，用本文的 hc 角色落实同样的隔离与审查边界。遇到冲突先厘清。进入具体阶段再按 `bots skills read` 读取相应技能。

> **核心纪律**：`leader` 只写决策文档、`spec.md`、`issues/NN-*.md`、派发简报与交付/复盘记录，并在 integration branch 解决合回/打包冲突与执行全量门禁；**严禁直接编写业务代码**——所有票据实现与审查修复必须派发全新上下文、独立临时工作树的 `worker`（`implementer`）完成，保持主控上下文轻量、客观、不腐烂。
> **追踪器与领域文档约定**：优先遵循目标仓已通过 `setup-matt-pocock-skills` 配置的 `docs/agents/issue-tracker.md` 与 `docs/agents/domain.md`。若目标仓尚未配置：直接与用户交互时，允许并建议先按 `setup-matt-pocock-skills` 与用户确认并完成初始化；若为后台已授权委托且不改动宿主仓配置，则回退以 `$SCRATCH`（`$SCRATCH/spec.md` 与 `$SCRATCH/issues/NN-<slug>.md`）作为本地追踪器。

## 1. 准备或延续

按[工作树步骤](references/workspace.md)取得唯一的主仓、主迭代工作树（integration branch）、分支、起始 SHA 和独立过程目录 `$SCRATCH`。

## 2. 决策（`grill-with-docs`）

1. 按[主控指引](../../AGENTS.md)区分已收敛简报、任务绑定与普通委托。已收敛时直接进入第三步。否则执行 `grill-with-docs`（`grilling` + `domain-modeling`），只确认影响行为、边界、不变量或范围的未决问题。
2. 交互或状态流转需要验证时，将可抛弃原型隔离在临时分支，确认后的结论回写决策文档。
3. 按目标仓约定更新术语表、ADR 与相关索引。

## 3. 规格与拆票（`to-spec` → `to-tickets`）

1. **生成规格（`to-spec`）**：综合上下文与代码理解，定义最高/最稳定的测试 seam，写入 `$SCRATCH/spec.md`（保留 A1..An 原始验收编号映射，不写易过时的文件路径或源码片段）。
2. **垂直拆票（`to-tickets`）**：将 `$SCRATCH/spec.md` 纵切为带阻塞边的 tracer-bullet 票据（大范围机械重构采用 expand–contract 顺序），一票一文件写入 `$SCRATCH/issues/NN-<slug>.md`，确认编号唯一、阻塞边无环、每条验收项都有归属票。
3. 只暂存需要入仓的决策文档，按目标仓规定完成提交前检查并提交；没有入仓文档变动时在 `$SCRATCH` 记录决策和依据并沿用当前提交。记录最新 `git rev-parse HEAD` 作为实现与审查唯一基线 `BASE`，确认工作树干净。

## 4. 按 frontier 并行编排 `worker` 与合回（`implement-spec`）

1. 如需预研共享上下文，把简明探索笔记写入 `$SCRATCH/research-notes.md`，供所有 `worker` 按指针查阅（只传指针不复制全文）。
2. 按[派发简报](../../../../skills/iteration-protocol/references/handoff.md)与[终端约定](../../../../skills/iteration-protocol/references/lifecycle.md)，对当前所有阻塞已清空的就绪前沿票（frontier），为每张票创建独立临时工作树 `.worktrees/<feature>-t<NN>` 与临时分支 `feat/<feature>-t<NN>`（基于当前 integration branch 最新 SHA），执行 `bots resolve --role worker` / `bots run --role worker --bg --async` 派发全新 `worker`（`mode=rw`、`spawn=[]`，每 worktree 严格唯一写者）。
3. 收到某个 `worker` 的 `[RESULT]` 后，核对其分支提交与定向验证结果，将该票分支合回 integration branch（`.worktrees/<feature>`）；若发生合并或打包生成物冲突，在 integration branch 解决冲突、重建产物并验证通过后提交；随后用 `bots close` 回收该 `worker` 终端，清理该票的临时工作树与临时分支，更新票据状态为 `merged`，并立即派发新解锁的 frontier 票。
4. 全部票合齐于 integration branch 后，在 integration branch 上执行全量受影响范围验证、构建与门禁检查，保留原命令、退出码与日志。

## 5. 并行双轴独立审查与单 `worker` 集中修复（`code-review`）

1. 全部票合齐并全绿后，冻结 integration branch 候选版本 `HEAD_SHA`，按[派发步骤](references/review-dispatch.md)同时启动全新只读的 `standards-reviewer` 与 `spec-reviewer`（两者绑定 `inspector`，加载 `iteration-review` + `code-review`）。
2. 若任一轴返回 `needs-fix`，汇总两轴发现写入 `$SCRATCH/fix-<N>.md`，创建基于最新 integration branch 的临时工作树 `.worktrees/<feature>-fix<N>` 并派发**单个全新 `worker`** 集中修复；合回 integration branch、清理临时 worktree 与 `worker`、重跑全量门禁，再归档旧回执并派发全新两轴复审同一最终版本直至双 `pass`。用 `bots close` 回收全部审查子终端。
   - 若用户授权明确要求最终“不产生新提交、停在未提交暂存态”，在双轴复审全部通过后按约用 `git reset --soft <BASE>` 回到基线并保持全部改动暂存、核对索引树与门禁一致。

## 6. 复盘、验收核对与交付（`retro` + `writing-for-agents`）

1. 确认全部临时 worktree、临时分支、worker 与审查终端已清理（`git worktree list` 与 `hc ls --all --table` 核实）。
2. 按[交付检查](references/acceptance.md)运行只读工具 `check-review` 验证最终工作树、分支、基线与两份同 SHA 独立审查回执。
3. 按 `retro`（结合 `writing-for-agents`）基于本轮真实日志、返工与审查发现，按严重度整理导航、自动检查、编码规范与工具效率的最小改进候选与复验方法，按[交付清单](../../../../skills/iteration-protocol/references/result.md)写入 `$SCRATCH/result.md`。
4. 按[终端约定](../../../../skills/iteration-protocol/references/lifecycle.md)向直接委托方发送最终 `[RESULT]`，任务绑定 Worker 用 `board reply --result`，普通委托用 `bots reply --result`（缺外部决定时按[阻塞与补充](../../../../skills/iteration-protocol/references/blocked.md)处理），汇报本轮与分支累计提交、验收证据、风险和复盘。分支留在原工作树静候用户指令；用户授权合并时按[交付检查](references/acceptance.md)执行合并。
