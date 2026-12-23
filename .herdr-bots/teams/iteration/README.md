# 工程迭代团队

Coordinator 担任 leader。Console 获准后可直接用 `bots team run iteration --bg --async` 配合 `--task` 或 `--brief` 派发，leader 向原 owner 回报。也可由用户直接启动团队。

在本仓根目录直接运行打包 Skill（无需项目安装），将 `TARGET` 设为目标仓绝对路径，检查角色、启动配置、技能和工作目录：

```bash
B="node skills/herdr-bots/scripts/bots.mjs"
$B team show iteration
$B team resolve iteration --all --cwd "$TARGET"
$B team resolve iteration --cwd "$TARGET"
$B team resolve iteration --role spec-reviewer --cwd "$TARGET"
```

在 hc 管理的终端执行 `$B team run iteration --cwd "$TARGET"`。普通终端可以通过以下命令让主控获得 hc 回报地址。终端名须未被占用。

```bash
$B team resolve iteration --cwd "$TARGET" --bg --name iteration-lead
$B team run iteration --cwd "$TARGET" --bg --name iteration-lead
hc attach iteration-lead
```

向主控描述目标和范围，例如“新开一轮导出功能迭代。用户能下载筛选后的结果，空结果保留表头。授权整轮委托实现和两个独立只读审查，完成后待合并。”续做时提供上轮工作树和新增目标。合并、推送与发布分别遵循用户授权。

| 角色 | 默认 Bot | 本轮职责 |
| --- | --- | --- |
| [leader](roles/leader/AGENTS.md) | coordinator | 决策、交接、验收 |
| [developer](roles/developer/AGENTS.md) | implementer | 单写者，组织并行审查 |
| [standards-reviewer](roles/standards-reviewer/AGENTS.md) | reviewer | 只读核对规范 |
| [spec-reviewer](roles/spec-reviewer/AGENTS.md) | reviewer | 只读核对需求 |

迁移时复制本团队目录和三个独立 Bot，或在调用方配置中绑定可用的同类 Bot。查看 [team.jsonc](team.jsonc) 确认依赖。团队独占编排技能和交接契约。目标仓存在同类技能时，在调用方 `config.local.jsonc` 的 `roles["iteration/<role>"]` 下为相应角色设置 `"skills": { "cwd": false }`（保留目标仓项目指令），并可按需设置 `launch` 选择 CLI 与模型。按目标仓规则确认实际启动配置和用户授权。

按[终端约定](contracts/lifecycle.md)传递[交接单](contracts/handoff.md)、[阻塞信息](contracts/blocked.md)、[审查回执](contracts/review.md)和[交付报告](contracts/result.md)。每轮使用独立工作树（默认 `.worktrees/<feature>`）与独占过程目录（默认 `.scratch/<round>/`），分别隔离代码提交与过程文件。主控核对实际终端、报告正文和验收证据；脚本仅验证工作树、版本与回执标识，作者身份和判断质量需另行核对。

```bash
node "$BOTS_TEAM_DIR/contracts/check-review.mjs" "$WT" "$BRANCH" "$BASE" "$HEAD_SHA" "$SCRATCH" "$IMPL_ID"
```
