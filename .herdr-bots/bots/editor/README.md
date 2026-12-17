# editor

在目标项目中运行 `bots run editor`。先试稿可以用 `bots run editor --mode ro`。例如「把 README 开头改给第一次打开仓库的人看，先给我试稿，保留命令和使用限制」。需要落盘时明确文件与范围。

技能与 Bot 一起分发。模型由调用方的 `bots.editor.route` 选择，未配置时沿用 `work`。

| 技能 | 适用范围 | 来源 |
| --- | --- | --- |
| [chinese-copyediting](skills/chinese-copyediting/SKILL.md) | 中文句子、用词与段落 | 本仓编写 |
| [humanizer](skills/humanizer/SKILL.md) | 英文语气与行文 | [blader/humanizer v5.0.0](https://github.com/blader/humanizer/blob/a7d8ee075f06e624024beac0d4485b179a5e16ab/SKILL.md) 原文，[MIT](skills/humanizer/LICENSE) |
| [dsh-prose-standard](skills/dsh-prose-standard/SKILL.md) | 技术事实、条件与例外 | [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/tree/9e7a0955611d0ce6ad198b8b750cbb90ee1d120b/.agents/skills/dsh-prose-standard) 的中文改编，沿用上游例句，仓库专用检查由目标项目约定，[MIT](skills/dsh-prose-standard/LICENSE) |
