---
name: evolution-study
description: 组织研究团队从假设、基线和候选变更走到独立评估，管理写权交接与复验。
---

# 研究流程

用[实验记录](../../contracts/study.md)贯穿本轮。按需选择成员。用户只要求研究或预览时，交付已有证据与可执行方案即可。

1. **冻结对照。** 先用 Researcher 的实验设计方法检查可证伪性。架构边界不清时，请 architect 只读挑战假设。核对评测程序能执行各组的合理设计。先确定验收口径，再保存基线。真实模型调用、协作和产品修改分别按授权推进。
2. **制作候选。** 在约定工作树中保留已有工作。需要新工作树时使用 `.worktrees/<feature>`。工程改动交 developer，指导材料交 editor。前一位写者交还并核实差异后才移交下一位。leader 持有过程记录，成员写入期间不改候选文件。
3. **对照复验。** 用相同的冻结判卷器评估各组。验证公开 Skill 指导效果时，从空目录用独立设计会话比较原版和候选版。在冻结基线的仓库根目录运行评测，将 `CANDIDATE` 指向另一份候选 Skill 目录。先预览 `node .benchmark/bench.mjs method run delivery --arms skill,revised --candidate "$CANDIDATE" --json`。两组都使用基线脚本。核对材料哈希和预期文档差异。哈希相同只能验证流程，无法测出文档改进。CLI 改动另做产品回归。
4. **独立判断。** 给 evaluator 冻结的版本、原始需求和脱敏证据，先收集独立意见再揭示组名及预期结论。由 leader 运行必要的复判。若执行器或判据有误，保存原成绩，另开评测维护范围。记录新版本，用同一新口径复验基线和候选，注明补测条件。
5. **收束。** 核对当轮交付和实际退出状态。按预设标准给出结论。证据不足时写明最有区分力的下一步。保持原始记录和未获采用的候选可追溯。提交、合并、推送和发布分别遵循用户授权。

## 派发与回收

按 `bots --skill` 核对实际允许的角色与回报地址。交接单写明目标版本、允许路径、禁止接触的材料、完成标准和停止条件。确认 `ROLE`、`WT`、`SCOPE` 和 `BRIEF`，工作目录和简报使用绝对路径。

```bash
args=(--role "$ROLE" --cwd "$WT" --scope "$SCOPE" --brief "$BRIEF" --bg --async --json)
bots resolve "${args[@]}"
# 核实角色、mode、spawn、上下文、launch、信任与 watcher.owner 后执行
bots run "${args[@]}"
```

登记真实 ID，排队后交还会话。投递阻塞时由操作者处理原终端提示。收到通知后核实原 target、版本和证据，补充要求用 `bots send` 发给原负责人。纯投递 watcher 自动移除（`--rm`）；验收后用 `bots close <target...> [--tree]` 回收自有终端（带 `--watch` 时一并清理 watcher），保留未完成的现场。
