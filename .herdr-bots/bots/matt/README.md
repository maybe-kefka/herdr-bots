# matt

`matt` 用 [ask-matt](skills/ask-matt/SKILL.md) 根据当前任务选择工程流程。可以直接描述情况，例如“我想增加一个 CLI 适配器，哪些问题该先确认？”也可以点名使用 `tdd`、`code-review` 等技能。

在仓库根目录运行以下命令。不需要项目安装器或项目 bin，直接运行打包 Skill 的 Node 入口。

```sh
node skills/herdr-bots/scripts/bots.mjs setup --with-coordinator --ignore-repos
node skills/herdr-bots/scripts/bots.mjs run matt --cwd .
```

`--cwd .` 将当前仓库作为工作目录。Bot 默认 `rw`、禁止派发；仅做咨询或只读审查时可加 `--mode ro`。默认沿用工作区的 `defaults.launch`（新项目为 Pi 已配置的模型），可在 `.herdr-bots/config.local.jsonc` 的 `bots.matt.launch` 单独配置。在 Pi 会话中也可用 `/skill:ask-matt` 显式调用；需要对接事项跟踪、分诊标签和领域文档时，运行 `/skill:setup-matt-pocock-skills`。

## 技能来源

[Matt Pocock 的 skills 仓库](https://github.com/mattpocock/skills/tree/0cf239c83ccd814b53e8d526dd7bef0e9a49aca3/skills) 提供全部 39 个技能，按 [MIT 许可](skills/LICENSE) 分发。快照包含 `engineering` 20 个、`productivity` 7 个、`misc` 3 个及 `in-progress` 9 个。实验技能包括 `claude-handoff`、`ea`、`loop-me`、`perfect-docs`、`setup-ts-deep-modules`、`software-factory`、`writing-beats`、`writing-fragments` 和 `writing-shape`。

更新时将上游 `skills/<分类>/<技能名>/` 中含 `SKILL.md` 的完整目录同步到本目录的 `skills/<技能名>/`，保留配套脚本、参考文件及上游许可，核对重名和已移除的技能，并更新快照链接。
