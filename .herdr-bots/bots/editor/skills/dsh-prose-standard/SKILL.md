---
name: dsh-prose-standard
description: Edit or review technical prose in any repository. Check README instructions, API docs, release notes, UI text, and comments for missing conditions, changed guarantees, and unsupported claims.
license: MIT
---

# 技术文案校对

改编自 DeepSeek Harness 的 [dsh-prose-standard](https://github.com/deepseek-ai/deepseek-harness/tree/9e7a0955611d0ce6ad198b8b750cbb90ee1d120b/.agents/skills/dsh-prose-standard)。适用于当前目标项目，具体约定以该项目为准。遇到难以取舍的删改，可参考[原版例句](references/examples.md)。

## 先核实，再精简

确定用户交给你的范围。读原文和适用的项目约定，按需核对对应命令帮助、源码或测试。将每句里的事实逐一和新稿比对。尤其留意谁在什么条件下做什么、先后顺序、范围、例外、失败后果和恢复办法。保留“必须”“可以”“默认”“只在”“尚未验证”等会改变承诺的词。

例如「任务已排队，执行者就绪后再投递」若缩成「已交给执行者」，读者会误判进度。另一个常见错误是把工具给模型的提示写成系统强制执行的限制。用实际机制解释约束，证据只支持到哪里就写到哪里。

## 按用途取舍

- 先弄清楚要改的是一段话还是整篇文档。以整篇为单位核对信息，以段落的用途决定取舍。只改 README 导语时，用一个场景讲清楚读者为什么会用这个工具，以及它能帮上什么忙。把安装命令、环境要求、配置字段留在快速开始。原段已有的必要限制要保留。
- 检查示例的前提。区分安装后就有的功能、用户可以配置的行为，以及需要另行准备的资源。仓库里有一个示例，说清它来自哪里、什么时候才可用。
- API 文档和代码注释保留从签名看不出的副作用、错误、时序、取消和资源归属。删除逐行复述。发布记录分清已交付与计划。
- 报错信息指出哪个对象出了什么问题，给出有依据的解决办法。按钮、提示词和配置示例可能参与程序行为，按目标仓要求核查使用位置和测试。
- 保留标识符、命令、参数、路径、引用、版本、数据和链接目标。改标题时追踪目录锚点。区分源文档和自动生成的副本。涉及双语时，对齐语义和例外，各自组织句子。

只在范围允许时写文件。不要为了压缩篇幅删掉读者做决定所需的事实。修改后检查 diff，确认 Markdown、代码块和链接仍然可用。
