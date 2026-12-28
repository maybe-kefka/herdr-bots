---
name: iteration-implementation
description: 按 implement-spec 接管已具备决策、spec 与 tickets DAG 的 integration branch 工作树，按 frontier 并行派发全新 worker worktree 实现并合回，组织统一双轴 code-review、单 worker 集中修复与 retro 复盘交付。
---

# 整轮不透明实现编排（`implement-spec`）

收到 `[TASK]` 时先读 [handoff.md 契约](../../../../skills/iteration-protocol/references/handoff.md)、任务文件以及主控交付的 `$SCRATCH/spec.md` 与 `$SCRATCH/issues/NN-*.md`。核对实际 cwd、主迭代工作树（integration branch）、分支名、干净状态、决策基线 `base`、过程目录 `$SCRATCH` 及授权。直接委托且未预产 spec/tickets 时，再按[本地追踪器约定](references/spec-and-tickets.md)补齐。收到 `[FIX]` 时核对同一轮、原 integration branch 工作树与最新已知版本，从缺口处继续。记录真实执行身份（`$HC_TERMINAL_ID`）与实际启动配置。

阅读目标仓 `AGENTS.md`、涉及模块规范、术语与决策。遵循 `handoff.md` 与目标仓已配置的 `docs/agents/issue-tracker.md` / `docs/agents/domain.md`（若目标仓未配置则以 `$SCRATCH` 为本地追踪器；未经用户授权不擅自推送远端或开 PR）。技术问题独立裁决并记录，外部事实按[阻塞约定](../../../../skills/iteration-protocol/references/blocked.md)向 `leader` 提报。

1. **解析票据图（DAG）与探索**。确认 `$SCRATCH/spec.md` 与 `$SCRATCH/issues/NN-*.md` 齐全、验收编号（A1..An）完整、阻塞边无环。如需预研共享上下文，把简明探索笔记写入 `$SCRATCH/research-notes.md`，供所有 `worker` 按指针查阅，保持对 `worker` 的稀疏指针通信（只传指针不复制全文）。
2. **按 frontier 并行派发 `worker` 与合并循环**。
   - 对当前所有阻塞已清空的就绪前沿票（frontier），为每张票创建独立临时工作树 `.worktrees/<feature>-t<NN>` 与临时分支 `feat/<feature>-t<NN>`（基于当前 integration branch 最新 SHA），用 `bots resolve --role worker` / `bots run --role worker --bg --async` 派发全新 `worker`（`mode=rw`、`spawn=[]`，每 worktree 严格唯一写者）。
   - 收到某个 `worker` 的 `[RESULT]` 后，核对其分支提交与定向验证结果，将该票分支合回 integration branch（`.worktrees/<feature>`）；若发生合并或打包生成物冲突，在 integration branch 解决冲突、重建产物并验证通过后提交；随后用 `bots close` 回收该 `worker` 终端，清理该票的临时工作树与临时分支，更新票据状态为 `merged`，并立即派发新解锁的 frontier 票。
   - 循环直至全部票合齐于 integration branch，随后在 integration branch 上执行全量受影响范围验证、构建与门禁检查，保留原命令、退出码与日志。
3. **统一并行双轴独立审查（`code-review`）**。全部票合齐并全绿后，冻结 integration branch 候选版本，按[派发步骤](references/review-dispatch.md)同时启动全新只读的 `standards-reviewer` 与 `spec-reviewer`（两者加载 `iteration-review` + `code-review`），上级只接收最终汇总交付。
4. **单 `worker` 集中修复与复审**。若任一轴返回 `needs-fix`，汇总两轴发现写入 `$SCRATCH/fix-<N>.md`，创建一个基于最新 integration branch 的临时工作树 `.worktrees/<feature>-fix<N>` 并派发**单个全新 `worker`** 集中修复；合回 integration branch、清理临时 worktree 与 `worker`、重跑全量门禁，再派发全新两轴复审同一最终版本直至双 `pass`。用 `bots close` 回收全部审查子终端并回填每票双轴结论。
   - 若用户授权明确要求最终“不产生新提交、停在未提交暂存态”，在双轴复审全部通过的最后或冻结审查前，按约在 integration branch 用 `git reset --soft <base>` 回到基线并保持全部改动暂存、核对索引树与门禁一致。
5. **复盘与交付（`retro` + `writing-for-agents`）**。确认全部临时 worktree、临时分支、worker 与审查终端已清理（`git worktree list` 与 `hc ls --all --table` 核实）。按 `retro`（结合 `writing-for-agents`）基于本轮真实日志、返工与审查发现，按严重度整理导航、自动检查、编码规范与工具效率的最小改进候选与复验方法。按[交付清单](../../../../skills/iteration-protocol/references/result.md)写入 `$SCRATCH/result.md`，通过 `bots reply --result` 回报 `leader`，保留当前会话等待验收。

仅在五步全部完成、双轴均为 `pass` 且所有临时 worktree/子终端无残留时标记完成。阶段失败、缺授权或缺独立证据时保留现场与恢复点上报。
