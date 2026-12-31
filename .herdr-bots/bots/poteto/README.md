# poteto

用 pstack 的工程原则和工作流程做设计、排错、重构、审查与交付。在仓库根目录启动，按需切换到只读审查。

```sh
node skills/herdr-bots/scripts/bots.mjs run poteto --cwd .
node skills/herdr-bots/scripts/bots.mjs run poteto --cwd . --mode ro
```

以上命令沿用工作区的启动配置。新工作树若没有配置默认启动器，可给 `run` 或 `resolve` 加 `--cli pi`，使用已安装的 Pi。

默认 `rw`，继承目标项目上下文，禁止派发。可以直接说「用 poteto-mode 找出这次改动为什么导致重复写入，先复现，再给出验证结果」。只想了解方案时，用只读模式并说明要审查的范围。

## 技能来源与加载

来自 Lauren Tan（@poteto）的 [cursor/plugins · pstack](https://github.com/cursor/plugins/tree/af458a9b16b38f5777f6961c27cd628910380dfa/pstack)，固定提交 `af458a9b16b38f5777f6961c27cd628910380dfa`，按 [MIT 许可证](LICENSE) 分发。

上游 `pstack/skills/` 共 60 项，纳入 57 项，包含 24 条原则。`poteto-mode` 另带 [22 份 playbook](skills/poteto-mode/playbooks/)，例如排查、修复、重构和交付。它们从属于该技能，不单独注册。

本目录的 `skills/` 自动发现，`bot.jsonc` 的 `skills: []` 留给额外路径。预览用 `node skills/herdr-bots/scripts/bots.mjs resolve poteto --cwd . --json`。按 `skills` 中来源为 `bot` 的条目核对清单。`bot.skillPaths` 记录根目录，内置 `bots-cli` 单独计数。

在会话内可运行以下命令。

```sh
bots skills ls
bots skills read poteto-mode
bots skills read poteto-mode playbooks/bug-fix.md
bots skills read principle-prove-it-works
```

「原文」表示该技能目录与上游一致。上游原文可能提到 Cursor、插件命令、子代理或特定模型。按 [AGENTS.md](AGENTS.md) 使用本地可用的技能和项目工具，单会话串行检查，不能据此声称完成了独立多模型验证。技能加载不会安装脚本依赖。使用前请核对所需工具，例如 PR 监控使用 Bun，模型与证明检查依赖相应的工具链。

## 工作流与工具（33 项）

| 技能 | 用途 | 版本 |
| --- | --- | --- |
| [poteto-mode](skills/poteto-mode/SKILL.md) | 按目标选择流程，逐步完成任务并检查交付证据。 | 最小适配，工作树审计不读取会话，活动状态未知时要求复核 |
| [poteto-help](skills/poteto-help/SKILL.md) | 根据问题推荐技能、流程和示例提示。 | 最小适配，换用本地入口，移除插件安装、已排除技能和外部指南的相对链接 |
| [in-your-own-words](skills/in-your-own-words/SKILL.md) | 开始前复述目标和要解决的问题。 | 原文 |
| [sharpen](skills/sharpen/SKILL.md) | 用原始资料、专业方法和独立验收标准改写任务提示。 | 原文 |
| [reframe](skills/reframe/SKILL.md) | 从相邻领域找出准确术语，重新表述问题。 | 原文 |
| [how](skills/how/SKILL.md) | 沿调用路径解释现有实现和职责归属。 | 原文 |
| [why](skills/why/SKILL.md) | 根据提交和评审记录还原决策依据。 | 原文 |
| [teach](skills/teach/SKILL.md) | 结合实现和历史解释一个改动或子系统。 | 原文 |
| [recall](skills/recall/SKILL.md) | 对照获准使用的历史材料与当前状态，恢复工作上下文。 | 最小适配，移除固定会话目录，历史不可用时标明缺口 |
| [ketchup](skills/ketchup/SKILL.md) | 汇总本次会话的新进展和待决定事项。 | 原文 |
| [ketchup-video](skills/ketchup-video/SKILL.md) | 用带字幕的短片回顾会话进展。 | 原文 |
| [architect](skills/architect/SKILL.md) | 从调用方出发设计接口、类型与模块边界。 | 原文 |
| [blast-radius](skills/blast-radius/SKILL.md) | 找出改动可能影响的其他路径并验证安全前提。 | 原文 |
| [figure-it-out](skills/figure-it-out/SKILL.md) | 为缺少现成流程的任务设计可复查的执行步骤。 | 原文 |
| [arena](skills/arena/SKILL.md) | 比较同一需求的候选方案，选出基础方案并吸收其他方案的优点。 | 原文 |
| [swarm](skills/swarm/SKILL.md) | 将任务分片并汇总各片的检查结果。 | 原文 |
| [interrogate](skills/interrogate/SKILL.md) | 从不同角度质疑差异，用可复现证据筛选问题。 | 原文 |
| [tdd](skills/tdd/SKILL.md) | 先编写能复现问题的失败用例，再修复并回归。 | 原文 |
| [typescript-best-practices](skills/typescript-best-practices/SKILL.md) | 在 TypeScript 和 TSX 中落实类型设计与编码规范。 | 原文 |
| [benchmark-checklist](skills/benchmark-checklist/SKILL.md) | 检查瓶颈、重复测量、误差和端到端代表性。 | 原文 |
| [create-verification-skill](skills/create-verification-skill/SKILL.md) | 为真实应用生成可重复执行的验证技能和功能清单。 | 最小适配，使用项目级 `.agents/skills/`，示例回环地址改用 localhost |
| [maintain-verification-skill](skills/maintain-verification-skill/SKILL.md) | 对照源码和实际操作更新验证技能与功能清单。 | 最小适配，改用项目级 `.agents/skills/` 示例路径 |
| [create-formal-verification-skill](skills/create-formal-verification-skill/SKILL.md) | 为普通测试难以覆盖的性质构建形式化验证流程。 | 原文 |
| [maintain-formal-verification-skill](skills/maintain-formal-verification-skill/SKILL.md) | 更新模型和性质，区分验证偏差与实现缺陷。 | 原文 |
| [statechart](skills/statechart/SKILL.md) | 将 TLA+ 模型或 Lean 4 证明绘成 Mermaid 图，定位反例和证明缺口。 | 最小适配，保留运行代码，略去带机器路径的开发测试目录及清单中的测试项 |
| [no-comments](skills/no-comments/SKILL.md) | 审查注释与约束，判断哪些应保留或改用代码表达。 | 最小适配，将上游 Comment Sicko 审查准则作为本地参考，由本会话执行 |
| [no-prose](skills/no-prose/SKILL.md) | 将能强制执行的文档规则转成检查，并删减冗余指令。 | 原文 |
| [correct](skills/correct/SKILL.md) | 从重复纠错中提取可由架构、类型或测试防止的问题。 | 原文 |
| [reflect](skills/reflect/SKILL.md) | 把本轮经验整理为可供确认的技能修改。 | 最小适配，改用获授权的工作区技能路径 |
| [show-me-your-work](skills/show-me-your-work/SKILL.md) | 用 TSV 记录关键决策、依据和结果并回查。 | 最小适配，用本轮获授权的记录和命令输出核对 |
| [technical-writing](skills/technical-writing/SKILL.md) | 按读者需求组织技术文档、提案与变更说明。 | 原文 |
| [unslop](skills/unslop/SKILL.md) | 删减套话，改进文字的清晰度与自然度。 | 原文 |
| [bro](skills/bro/SKILL.md) | 用易懂的日常语言重述上一条回复。 | 原文 |

## 工程原则（24 项）

| 技能 | 用途 | 版本 |
| --- | --- | --- |
| [principle-attack-the-premise](skills/principle-attack-the-premise/SKILL.md) | 多次修复均失败时，直接检验它们共有的前提。 | 原文 |
| [principle-boundary-discipline](skills/principle-boundary-discipline/SKILL.md) | 集中在输入和系统边界校验数据。 | 原文 |
| [principle-build-the-lever](skills/principle-build-the-lever/SKILL.md) | 把重复操作和证明步骤做成可复用工具。 | 原文 |
| [principle-encode-lessons-in-structure](skills/principle-encode-lessons-in-structure/SKILL.md) | 将经验落实到类型、检查或自动化机制。 | 原文 |
| [principle-exhaust-the-design-space](skills/principle-exhaust-the-design-space/SKILL.md) | 用原型和一致的评判标准比较备选方案。 | 原文 |
| [principle-experience-first](skills/principle-experience-first/SKILL.md) | 优先保证用户实际体验。 | 原文 |
| [principle-explain-the-number](skills/principle-explain-the-number/SKILL.md) | 找出测量结果的限制因素并排除误读。 | 原文 |
| [principle-fix-root-causes](skills/principle-fix-root-causes/SKILL.md) | 追溯症状最早出现的位置并修复根因。 | 原文 |
| [principle-foundational-thinking](skills/principle-foundational-thinking/SKILL.md) | 先确定核心数据结构和共享关系，再编写逻辑。 | 原文 |
| [principle-guard-the-context-window](skills/principle-guard-the-context-window/SKILL.md) | 控制原始资料的篇幅，保留结论与可追溯证据。 | 原文 |
| [principle-laziness-protocol](skills/principle-laziness-protocol/SKILL.md) | 用满足需求的最小改动解决问题。 | 原文 |
| [principle-make-operations-idempotent](skills/principle-make-operations-idempotent/SKILL.md) | 让中断后的重试收敛到相同结果。 | 原文 |
| [principle-migrate-callers-then-delete-legacy-apis](skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md) | 迁移调用方后及时删除旧接口。 | 原文 |
| [principle-minimize-reader-load](skills/principle-minimize-reader-load/SKILL.md) | 减少理解代码所需的跳转和隐含状态。 | 原文 |
| [principle-model-the-domain](skills/principle-model-the-domain/SKILL.md) | 把领域约束写入数据结构。 | 原文 |
| [principle-never-block-on-the-human](skills/principle-never-block-on-the-human/SKILL.md) | 在授权范围内先推进可逆工作，识别必要的人工决策。 | 原文 |
| [principle-outcome-oriented-execution](skills/principle-outcome-oriented-execution/SKILL.md) | 围绕目标架构安排迁移，减少临时过渡代码。 | 原文 |
| [principle-prove-it-works](skills/principle-prove-it-works/SKILL.md) | 用真实产物和实际行为验证交付结果。 | 原文 |
| [principle-redesign-from-first-principles](skills/principle-redesign-from-first-principles/SKILL.md) | 把新要求视为初始约束，重新审视设计。 | 原文 |
| [principle-separate-before-serializing-shared-state](skills/principle-separate-before-serializing-shared-state/SKILL.md) | 优先隔离共享状态，再判断是否需要串行化。 | 原文 |
| [principle-sequence-verifiable-units](skills/principle-sequence-verifiable-units/SKILL.md) | 把复杂工作拆成能逐步验收的单元。 | 原文 |
| [principle-subtract-before-you-add](skills/principle-subtract-before-you-add/SKILL.md) | 先移除冗余逻辑和无效依赖。 | 原文 |
| [principle-test-behavior-not-implementation](skills/principle-test-behavior-not-implementation/SKILL.md) | 围绕使用者能观察到的行为编写测试。 | 原文 |
| [principle-type-system-discipline](skills/principle-type-system-discipline/SKILL.md) | 利用类型约束阻止非法状态。 | 原文 |

## 排除项

主技能目录排除以下 3 项。筛选依据是核心流程是否依赖 Cursor 专属能力。

| 技能 | 排除原因 |
| --- | --- |
| `automate-me` | 通过 Cursor 的会话目录、内置 `create-skill` 和技能目录创建个人模式。 |
| `make-bot-ui` | 依赖 Cursor Automations 的 webhook、例程和密钥交接流程。 |
| `setup-pstack` | 探测 Cursor 子代理模型并写入全局 `pstack-models.mdc` 规则。 |

上游另有 [Benny 自动化包](https://github.com/cursor/plugins/tree/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/automations/benny)，其 3 项内部技能不在上述 60 项中。它们都依赖 Cursor Automations，未纳入。

| 内部技能 | 排除原因 |
| --- | --- |
| `setup-benny` | 在 Cursor 中安装并配置 Benny 自动化。 |
| `triage-issue-reports` | 仅由已配置的 Benny 分诊自动化调用。 |
| `reproduce-and-fix-issues` | 依赖 Benny 自动化传入的问题、配置和执行环境。 |
