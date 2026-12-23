# editor

在工作区根目录用 `node skills/herdr-bots/scripts/bots.mjs run editor --cwd .` 启动（在已启动的 Agent 会话或可选全局安装中可直接用 `bots run editor --cwd .`）。普通 Bot 不传 `--cwd` 时默认落在 Bot 自身目录，操作其他项目时请把 `--cwd` 指向目标目录。Bot 默认 `rw`、禁止派发；先试稿或只做点评时建议加 `--mode ro`，例如「把 README 开头改给第一次打开仓库的人看，先给我试稿，保留命令和使用限制」。需要落盘时明确文件与范围。

技能随 Bot 一起分发。启动配置由调用方的 `bots.editor.launch` 指定，未配置时沿用 `defaults.launch`。

| 技能 | 适用范围 | 来源 |
| --- | --- | --- |
| [chinese-copyediting](skills/chinese-copyediting/SKILL.md) | 中文句子、用词与段落 | 本仓编写 |
| [humanizer](skills/humanizer/SKILL.md) | 英文语气与行文 | [blader/humanizer v5.0.0](https://github.com/blader/humanizer/blob/a7d8ee075f06e624024beac0d4485b179a5e16ab/SKILL.md) 原文，[MIT](skills/humanizer/LICENSE) |
| [dsh-prose-standard](skills/dsh-prose-standard/SKILL.md) | 技术事实、条件与例外 | [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/tree/9e7a0955611d0ce6ad198b8b750cbb90ee1d120b/.agents/skills/dsh-prose-standard) 的中文改编，沿用上游例句，仓库专用检查由目标项目约定，[MIT](skills/dsh-prose-standard/LICENSE) |
