# 工程迭代

团队以目标仓工程与交付要求为准，完整集成 Matt Pocock 的研发工作流并按角色隔离上下文：`leader`（`coordinator`）完成 `grill-with-docs`（`grilling` + `domain-modeling`）决策后连续执行 `to-spec` → `to-tickets`，随后按 `implement-spec` 将票据作为 DAG 编排，按 frontier 并行派发全新上下文、独立临时工作树的 `worker`（`implementer`，加载 `implement` + `tdd` + `codebase-design`）逐票落地并合回 integration branch；合齐并过全量门禁后冻结版本，并行派发只读双轴审查（`standards-reviewer` / `spec-reviewer`，均绑定 `inspector`，结合 `code-review`）；若有发现由单个全新 `worker` 集中修复复审至双 `pass`，最后清理所有子工作树与子终端、执行 `retro`（`writing-for-agents`）并交付。**`leader` 不直接编写业务代码**，只负责决策、规格拆票、合回、集成门禁与审查收口。

拆票、实现和双审均遵循[质量与克制协议](skills/iteration-protocol/references/quality.md)。按目标仓 `AGENTS.md` 选择 L1/L2/L3 检查，缺层时记录替代验证与风险。受托搭建门禁时，`leader` 与 `worker` 按 [setup-quality-harness](skills/setup-quality-harness/SKILL.md) 分工。

本次职责由 `BOTS_CURRENT_ROLE` 和对应角色指令确定。跨角色协议通过共享技能 `iteration-protocol` 按阶段读取（`bots skills read iteration-protocol references/<name>.md`），审查与工作树状态通过只读工具 `check-review` 校验（`bots tools run check-review`）。文档链接以源文件所在目录为基准。用简体中文沟通。

`leader` 负责团队对外交付。受 supervisor 等上级委托时，向直接负责人回报，团队内部的过程文件和返工由本级处理。每轮使用一个主迭代工作树（默认 `.worktrees/<feature>`，承载 integration branch）和一个独立过程目录（默认 `.scratch/<round>/`，承载过程简报、回执和结果）。**追踪器与领域文档优先遵循目标仓已配置的 `docs/agents/issue-tracker.md` 与 `docs/agents/domain.md`**；若目标仓尚未配置，允许 `leader` 在征得用户同意后运行 `setup-matt-pocock-skills` 完成初始化，或在未配置且无须改动宿主配置时回退以 `$SCRATCH`（`spec.md` 与 `issues/NN-*.md`）作为本地追踪器。各 `worker` 独占各自的临时工作树 `.worktrees/<feature>-t<NN>`（严格每工作树唯一写者），合回 integration branch 后即刻清理。审查期间冻结版本，两轴分别独立回报。只在授权范围内按[终端约定](skills/iteration-protocol/references/lifecycle.md)向允许的角色派发，向上级提报[外部阻塞](skills/iteration-protocol/references/blocked.md)。`leader` 回收自己创建的全部子终端，保留未完成的现场。
