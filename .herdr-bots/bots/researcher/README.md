# Researcher

适合独立调查问题、设计实验、维护题库和复核报告。需要组织候选改动与独立审查时，使用本仓的 `evolution` 团队。

在本仓根目录检查启动计划，确认工作目录、权限和技能来源后再启动。只读分析可在两条命令中都加 `--mode ro`。

```sh
node skills/herdr-bots/scripts/bots.mjs resolve researcher --home . --cwd . --json
node skills/herdr-bots/scripts/bots.mjs run researcher --home . --cwd .
```

## 独立任务示例

- “复核这次七轮实验。哪些未通过项来自设计，哪些来自执行器？只读现有记录。”
- “为新的 Team 指导页设计配对实验，给出预算和可复现命令，先预览。”
- “为判卷器补充一种等价架构和一个无效反例，只运行离线验证。”

[工作指令](AGENTS.md)按需选择技能。`rw` 允许维护评测文件，`spawn: allowed` 支持担任团队负责人。模型、预算和本地偏好由调用方管理。
