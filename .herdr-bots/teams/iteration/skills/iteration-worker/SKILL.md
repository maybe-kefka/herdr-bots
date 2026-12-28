---
name: iteration-worker
description: 在全新上下文与独立临时 worktree 中按 implement + tdd 完成单张票据或单轮审查修复，同步 integration branch 后回报 developer。
---

# 单票实现（`implement` + `tdd`）

收到 `developer` 的 `[TASK]` 时先核对：本票编号（或 `fix-N.md`）、专属临时工作树 `.worktrees/<feature>-t<NN>`、本票分支、integration branch 名称与期望基线 SHA、`$SCRATCH/spec.md` 与目标票据路径。只通过指针读取所需上下文，不触碰主仓或其他票的工作树，不派生子代理。

1. **对齐基线**。确认当前临时工作树干净且基于最新 integration branch；若落后于 integration branch，先同步对齐再开始修改。
2. **TDD 实现（`tdd` + `codebase-design`）**。修改任何行为前先按 `tdd` 技能写失败测试，逐切片红→绿→重构；当模块接口、深浅或测试 seam 存疑时查阅 `codebase-design`。遇到缺失外部决策或与 spec 冲突时立即用 `bots reply --blocked` 上报 `developer`，不擅自改写需求。
3. **验证与同步 integration branch**。常规运行类型检查与定向单测；本票完成后，先将当前 integration branch 最新提交合入本票分支并解决任何冲突（若触发构建产物变更则重新构建），再执行本票覆盖范围内的验证与提交前检查，保留命令与退出码。
4. **提交并回报**。将本票改动提交到本票分支，确认工作树干净并记录完整 `HEAD` SHA；按 `developer` 约定把单票验证摘要与日志路径附在回报中（跳过单会话 `code-review`，全量双轴审查由 `developer` 在 integration branch 统一组织），通过 `bots reply --result "<scope/票号/HEAD SHA/验证命令与退出码>"` 回报 `developer`，等待合并与 `bots close` 回收。
