# Evolution 研究团队

用一轮有对照的实验判断某个改动值不值得采用。只需独立分析时直接用 `researcher`。已有明确交付规格的开发任务交给 `iteration`。

在本仓根目录先预览全部角色，再检查负责人。确认工作区、模型和权限后，在 hc 管理的终端运行最后一条命令。

```sh
node skills/herdr-bots/scripts/bots.mjs team resolve evolution --home . --cwd . --all --json
node skills/herdr-bots/scripts/bots.mjs team resolve evolution --home . --cwd . --json
node skills/herdr-bots/scripts/bots.mjs team run evolution --home . --cwd .
```

## 首次试用

> 检查 Team 指导是否让模型为独立核查额外创建团队。允许委托只读架构咨询和独立审查。请用现有记录找反例，预览一组对照实验，说明哪些结果会改变建议。本轮只做离线分析，保留现有文件。

| 角色 | Bot | 本轮职责 |
| --- | --- | --- |
| [leader](roles/leader/AGENTS.md) | researcher | 制定方案，运行评测，管理证据与交付 |
| [architect](roles/architect/AGENTS.md) | matt | 只读检查工程假设与边界 |
| [developer](roles/developer/AGENTS.md) | implementer | 实现候选变更，或在单独任务中维护评测工具 |
| [editor](roles/editor/AGENTS.md) | editor | 修订候选 Skill、指令和文档 |
| [evaluator](roles/evaluator/AGENTS.md) | inspector | 只读核对结论和证据 |

[负责人](skills/evolution-study/SKILL.md)按授权直接派发给所需成员，其余角色均不能继续派发。读写模式只限定能力，写入交接由[团队约定](AGENTS.md)管理。用[实验记录](skills/evolution-study/references/study.md)保留复验路径。题库、执行器、判卷器与本机历史继续由项目根目录的 `.benchmark/` 管理。
