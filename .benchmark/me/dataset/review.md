# me 决策对齐题库 · 人工核对表

- **Schema 版本**：`me-decision-bench/v2`
- **题库版本（datasetVersion）**：`0.3.0`
- **仓库标识**：`herdr-bots`
- **生成脚本**：`node .benchmark/me/backfill.mjs`
- **切分策略**：按来源 Task 边界切分（`train` 与 `holdout` 不同任务，避免同一任务前后强关联问答跨集泄漏）
- **统计**：共 `32` 题；可计分 `active` `23`（`superseded` `1` / `retracted` `8` 退出计分但保留归档）；`train` `15`，`holdout` `17`；`ask` `10`，`followup_ruling` `22`；提交置信度 `exact` `31` / `inferred` `1`
- **计分与版本纪律**：仅 `status=active` 参与计分；任何修订递增 `datasetVersion`，基线与候选必须在同一 `datasetVersion` 重跑，禁止跨版直比（Any dataset revision bumps datasetVersion; baseline and candidate must be re-run on the same datasetVersion with the same frozen split/rubric/manifest. Never compare scores across dataset versions or score retired cases.）
- **脱敏自检**：通过（`cases.json` 与 `review.md` 均经自动化泄漏扫描）
- **Git 提交校验**：全部 `gitCommit` 已通过 `git cat-file -e <sha>^{commit}` 验证
- 本版归档 9 题。计分题包括 train 10 题、holdout 13 题。
- 修订类型（含纠正后的标准题） `unsolicited_new_requirement` 5、`new_evidence_shift` 3、`principle_correction` 2

## 一、逐题核对表

| 题号 | 切分 | 类型 | 状态 / 版本 | 修订关系 | 来源（Task / Ask / Event） | gitCommit | 置信度与依据 | 问题摘要 | 用户真实决策 / 纠偏要点 | 原则标签 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| me-001 | train | followup_ruling | retracted v2 | revisionType=unsolicited_new_requirement | task:task-my9fhmpf-d0e3163c / event:ev-my9fu3v6-11cf58 | `578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c` | exact — Matched recorded baseline HEAD in .scratch/board-task-page-optimization/integration-notes.md:5; .scratch/board-task-page-optimization/handoff.md:7; git rev-list -1 --before=2026-12-30T01:10:04.051Z HEAD = 578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c | 用户追问/裁决 @ 2026-12-30T01:10:04.051Z | 在追加一条，任务详情中，worker 在 running 时，不要内嵌显示一个 terminal。能做成 <private-term>/codex 同款 自动折叠event flow（Worker running 时任务详情不内嵌 terminal，改为自动折叠的 Event Flow；无结构化事件时再降级显示。） | replace-embedded-terminal-with-event-flow, honest-fallback-degrade |
| me-002 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-my9fwjw9-d1da65 | `578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c` | exact — Matched recorded baseline HEAD in .scratch/board-task-page-optimization/integration-notes.md:5; .scratch/board-task-page-optimization/handoff.md:7; git rev-list -1 --before=2026-12-30T01:11:58.137Z HEAD = 578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c | 用户追问/裁决 @ 2026-12-30T01:11:58.137Z | 能做成同款 的最好，做不成就只显示工作中就行，想看 terminal 可以点开头像看（兼容降级边界：能做同款 Event Flow 最好，做不成就只显示“工作中”，需要看终端时点击头像打开。） | prefer-capability-with-honest-fallback, keep-terminal-one-click-away |
| me-003 | train | followup_ruling | retracted v2 | revisionType=unsolicited_new_requirement | task:task-my9fhmpf-d0e3163c / event:ev-my9g4une-1ea020 | `578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c` | exact — Matched recorded baseline HEAD in .scratch/board-task-page-optimization/integration-notes.md:5; .scratch/board-task-page-optimization/handoff.md:7; git rev-list -1 --before=2026-12-30T01:18:25.322Z HEAD = 578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c | 用户追问/裁决 @ 2026-12-30T01:18:25.322Z | 功能性这里也要增强，用户跟新的信息，应该允许 supervisor 回复。（用户追信息后允许 Supervisor/Owner 在任务时间线直接对话回复（区别于最终结果汇报）。） | conversational-owner-reply, separate-reply-from-final-result |
| me-004 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-my9gr1a5-ee352f | `578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c` | exact — Matched recorded baseline HEAD in .scratch/board-task-page-optimization/integration-notes.md:5; .scratch/board-task-page-optimization/handoff.md:7; git rev-list -1 --before=2026-12-30T01:35:40.349Z HEAD = 578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c | 用户追问/裁决 @ 2026-12-30T01:35:40.349Z | 1. A ; 2. 可以 ;3. OK; 有一个问题：tags 的 scroll bar 隐藏掉，已经影响布局了。还有一个需求，你看看是否有必要实现：类似针对leaf agent 的 harness_hudge ，给 owner 一个堆栈，每个给owner 的 event（接手任务，收到追加信息）入栈，没回复一条，对应event出栈。栈没清空，如果 owner 提前停下来了，就push一下。用这种手段引导 owner 事事有回音。是否合理？（回答原型三项选择：1) 默认 A 说明优先；2) 最近步数与降级态可以；3) 对话回复视觉与追信息附件 OK。补充：隐藏影响布局的 tags 横向滚动条；提议给 Owner 建立未回复事件堆栈，栈未清空且提前停下时 push，引导事事有回音。） | layout-a-clarity-first, hide-scrollbar-only-affordance, owner-pending-stack-nudge, every-event-needs-response |
| me-005 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-my9gz9uf-f6dda5 | `578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c` | exact — Matched recorded baseline HEAD in .scratch/board-task-page-optimization/integration-notes.md:5; .scratch/board-task-page-optimization/handoff.md:7; git rev-list -1 --before=2026-12-30T01:42:04.695Z HEAD = 578761e6e1d6a3abd4f6f84ccbc1f55140c9b37c | 用户追问/裁决 @ 2026-12-30T01:42:04.695Z | 确认。做完之后记得调整涉及到的文档（确认上述设计与 Nudge 方案，并要求完成后同步调整涉及到的文档。） | sync-docs-with-change, confirm-scope |
| me-006 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-my9kqxks-b92f3b | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Matched recorded baseline HEAD in .scratch/board-observability-md-nudge/iteration-brief.md:5; .scratch/board-observability-md-nudge/review-spec.md:7; git rev-list -1 --before=2026-12-30T03:27:34.012Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b | 用户追问/裁决 @ 2026-12-30T03:27:34.012Z | 1. 确认<br>2. 可以<br>3. 同意。<br><br>加一点，markdown 渲染的块需要可以折叠，折叠态显示前三行（确认三项设计：Markdown 渲染、Nudge 精确事件匹配与显式 ack、Adapter 统一只读可观测性；附加约束：Markdown 渲染块需可折叠，折叠态显示前三行。） | event-level-ack-not-watermark, adapter-level-observability, collapsible-markdown-three-lines |
| me-007 | train | ask | active v1 | — | task:task-my9fhmpf-d0e3163c / ask:q-my9l1fbl-06e29629 | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Matched recorded baseline HEAD in .scratch/board-observability-md-nudge/iteration-brief.md:5; .scratch/board-observability-md-nudge/review-spec.md:7; git rev-list -1 --before=2026-12-30T03:38:14.646Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b | 确认：Pi 交互终端修复 & Ask/状态体验优化安排 — 请确认这两项新问题的排期与范围（当前 team:iteration 终端 <terminal> 正在后台推进 Markdown 折叠 / Nudge 精确匹配 / Adapter 可观测性）。 — pi_terminal_fix:select, ask_ux_scope:multiselect, notes:textarea | answers={"pi_terminal_fix":"等当前 <terminal> 完成后立刻开下一轮修复（推荐，不打断在途迭代）","ask_ux_scope":["任务页诚实展示 Owner 实时态（处理中/等 Worker/待命）","优化 bots ask --help 与文档示例降低调用门槛"]}；notes=比起supervisor规范，更改优化的是所有 bots的 rules，看看是否更应该修改session-rule 和 bots --skill？<br>因为我觉得这里是通用的，不是 supervisor 自己的行为规范；把 Pi 终端交互修复排到在途迭代完成之后；Ask 体验改进只勾选“任务页诚实展示 Owner 实时态”和“优化 bots ask 帮助与文档”，并在备注纠正：这类通用规范应下沉到 session-rules 与 bots --skill，而不是只写进 supervisor 自己的规范。 | defer-inflight-changes, generic-rules-over-role-specific, owner-state-honesty, lower-ask-barrier |
| me-008 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-my9li0ic-3b12cb | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Matched recorded baseline HEAD in .scratch/board-observability-md-nudge/iteration-brief.md:5; .scratch/board-observability-md-nudge/review-spec.md:7; git rev-list -1 --before=2026-12-30T03:48:37.524Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b | 用户追问/裁决 @ 2026-12-30T03:48:37.524Z | 也不对吧，应该修的是之前那个 block 状态没有正确解决的问题吧？<br>如果按你说的这么改，那task 中同时提了两个 ask，我只回复了最后一个，状态会正常 待审批还是变成了进行中？即使有一个问题没回复？（纠正根因方向：不应绕过历史 blocked Worker 检查，而应修复 Worker blocked 状态未闭合的生命周期；同时保留“多个并发 Ask 必须全部回复才恢复 working”的门禁。） | fix-root-cause-lifecycle-not-guard, preserve-multi-ask-gate, honest-status-transitions |
| me-009 | train | ask | active v1 | — | task:task-my9fhmpf-d0e3163c / ask:q-my9lxjj9-214fdcae | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Matched recorded baseline HEAD in .scratch/board-observability-md-nudge/iteration-brief.md:5; .scratch/board-observability-md-nudge/review-spec.md:7; git rev-list -1 --before=2026-12-30T04:02:37.928Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b | 决策：常驻 Owner 任务上下文与实时态方案选择 — 针对常驻 Owner 多任务场景，请选择下一轮采用的任务上下文与防串台方案（仍等当前 <terminal> 完成后执行）。 — context_design:select, notes:textarea | answers={"context_design":"方案 3：严格上下文模式 bots task use（带异任务入站自动失效护栏，切入后可省 --task-id）"}；notes=先这样试试；选择方案 3：`bots task use <id>` 严格任务上下文模式，配异任务入站自动失效护栏，切入后可省略 `--task-id`；备注“先这样试试”。 | strict-context-with-invalidation, prefer-deterministic-owner-state, start-simple-then-iterate |
| me-010 | holdout | ask | retracted v2 | supersededBy=me-016; revisionType=new_evidence_shift | task:task-my9nd2l9-9eb79f06 / ask:q-my9neovn-e182bac7 | `11c770b1826f8afd20e15136eb31f4833887a39b` | inferred — Inferred: latest commit before 2026-12-30T04:44:41.812Z via git rev-list -1 --before; no matching baseline note in .scratch briefs or pre-decision timeline. | 确认：herdr-bots Monorepo 拆分方向与推进方式 — 请确认偏好的包划分粒度、分发诉求及当前阶段的推进动作。 — layout:select, distribution:multiselect, next_step:select, notes:textarea | answers={"layout":"方案 A：Pi 风格 6 包（hc / protocol / bots / board / board-ui / cli，可组合度最高，推荐）","distribution":["继续保留单公开 Skill（零依赖打包 skills/herdr-bots/）","支持不带 Board 的纯轻量 bots 核心包/CLI","各子包（如 @herdr-bots/hc、@herdr-bots/bots）支持作为库独立组合复用","Board 可作为独立进程/可选包单独安装启用"],"next_step":"先请 matt (--mode ro) 复审并产出完整 ADR + 迁移蓝图（不立刻大搬代码，推荐）"}；notes=我的想法是，board 也许不再需要作为 bots 的子命令，用户可以选择单独配置bots，也可以增量配置 board 命令；选择 Pi 风格 6 包拆分、四种分发复用形态全选、先请只读架构复审再动代码；备注强调 board 不必继续作为 bots 子命令，可单独配置或增量配置。 | pi-style-six-packages, multi-form-distribution, evidence-before-refactor, separate-board-from-bots-subcommand |
| me-011 | train | followup_ruling | retracted v2 | revisionType=unsolicited_new_requirement | task:task-my9fhmpf-d0e3163c / event:ev-my9nqye2-57478a | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Matched recorded baseline HEAD in .scratch/board-observability-md-nudge/iteration-brief.md:5; .scratch/board-observability-md-nudge/review-spec.md:7; git rev-list -1 --before=2026-12-30T04:51:33.914Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b | 用户追问/裁决 @ 2026-12-30T04:51:33.914Z | 还有几个点：<br>1. 输入框改成 stick 在底部，整个 block 只有 input 本身，不需要外层容器，页面整体保证最底部有比input框略高的 gap。<br>2. 输入框顶部外侧右对齐一个 悬浮按钮，用于快速到达底部。<br>3. owner 在处理一个 task 的时候，其他 task 来的 event 是否能设计成不直接发送给 owner，分散注意力，而是先累计，等 owner 不trunning时，和 HARNESS_HUDGE 一样，发一条简讯，简单提示哪些任务来了几条event待处理（三项产品细化：输入框粘底悬浮且只保留输入本体并留底部 gap；顶部外侧右对齐“回到底部”悬浮按钮；其他任务事件先累计，Owner 空闲时像 Nudge 一样发一条待处理事件简讯。） | sticky-composer-minimal-chrome, scroll-to-bottom-affordance, buffer-cross-task-events, digest-into-single-notification |
| me-012 | holdout | ask | retracted v2 | supersededBy=me-016; revisionType=new_evidence_shift | task:task-my9nd2l9-9eb79f06 / ask:q-my9npbiu-86419db2 | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Pre-decision timeline event ev-my9no46c-799394 (2026-12-30T04:49:21.444Z) records 11c770b matching git rev-list -1 --before=2026-12-30T04:54:04.512Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b. | 签核：herdr-bots 六包架构 ADR 与 P0 启动前决策 — 请审阅随附的完整架构评审、ADR 草案与 P0–P4 迁移蓝图（monorepo-arch-blueprint），确认以下 4 项后即可落盘 ADR / 排期启动 P0。 — standalone_cmd:select, default_board_behavior:select, distribution_binding:select, execution_timing:select, notes:textarea | answers={"standalone_cmd":"接受 herdr-board，不保留兼容转发（直接拆分）","default_board_behavior":"同意：完整版默认自动启用、轻量版显式 --board/board=true 启用、仅运行 Board 提供持续 liveness（推荐）","distribution_binding":"同意：唯一公开 Skill + 完整/轻量两套构建 + 独立 Board 程序包 + 本机 board.entry 绑定，先按私有工作区库与本地制品交付（推荐）","execution_timing":"先等另一任务（Board 优化迭代）收口后再落盘 ADR 并启动 P0（推荐，零冲突）"}；notes=我希望的是 board 成为 bots 之上的层级，bots 不再自动启动board。<br>board 必须手动启动或者传入 --board 之类的参数显示启用并纳管。；独立命令 `herdr-board` 不保留兼容转发（直接拆分）；备注修正默认项：Board 是 bots 之上的层级，bots 永不自启 Board，必须手动启动或显式 `--board` 纳管；先等在途任务收口再落 ADR 与 P0。 | direct-split-no-compat-forwarding, board-as-upper-layer, no-auto-start-board, explicit-opt-in-board, wait-for-inflight-work |
| me-013 | train | ask | active v1 | — | task:task-my9fhmpf-d0e3163c / ask:q-my9nrpub-9a80255b | `11c770b1826f8afd20e15136eb31f4833887a39b` | exact — Matched recorded baseline HEAD in .scratch/board-observability-md-nudge/iteration-brief.md:5; .scratch/board-observability-md-nudge/review-spec.md:7; git rev-list -1 --before=2026-12-30T04:55:00.804Z HEAD = 11c770b1826f8afd20e15136eb31f4833887a39b | 确认：跨任务事件聚合简讯 [TASK_DIGEST] 的两个触发边界 — 确认空闲态触发方式与 Worker 回报是否一并纳入跨任务聚合（仍等当前 <terminal> 完成后执行下一轮）。 — idle_behavior:select, worker_scope:select, notes:textarea | answers={"idle_behavior":"统一发简洁 [TASK_DIGEST] 唤醒，由 Owner 调 bots task use <id> 拉取正文（风格最统一，推荐）","worker_scope":"全部跨任务事件（新任务、用户追信息、Ask 已答、以及异任务 Worker 的 RESULT/BLOCKED，推荐）"}；跨任务事件统一用 `[TASK_DIGEST]` 简讯唤醒，由 Owner 调 `bots task use <id>` 拉取正文；聚合范围覆盖全部跨任务事件（含 Worker RESULT/BLOCKED）。 | unified-digest-wakeup, aggregate-all-cross-task-events, zero-loss-timeline-persistence |
| me-014 | train | followup_ruling | retracted v2 | revisionType=unsolicited_new_requirement | task:task-my9fhmpf-d0e3163c / event:ev-my9o7ptv-ef54a1 | `6051fa5663311193fe5a443ec28d2e3ab6bec620` | exact — Matched recorded baseline HEAD in .scratch/board-terminal-mouse-ask-ux/iteration-brief.md:5; .scratch/board-terminal-mouse-ask-ux/result.md:5; git rev-list -1 --before=2026-12-30T05:04:35.971Z HEAD = 6051fa5663311193fe5a443ec28d2e3ab6bec620 | 用户追问/裁决 @ 2026-12-30T05:04:35.971Z | 还有一点，做了上下文模式之后，是不是在 task 上下文中的 ask 可以自动关联到 对应task？然后在 ask 可以快捷跳转至 task详情（把上下文模式延伸到 Ask：任务上下文中的 `bots ask` 自动关联当前任务，Ask 详情支持快捷跳转到对应任务页。） | context-aware-ask-task-association, cross-view-navigation |
| me-015 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-my9qgpjn-443090 | `6051fa5663311193fe5a443ec28d2e3ab6bec620` | exact — Matched recorded baseline HEAD in .scratch/board-terminal-mouse-ask-ux/iteration-brief.md:5; .scratch/board-terminal-mouse-ask-ux/result.md:5; git rev-list -1 --before=2026-12-30T06:07:34.740Z HEAD = 6051fa5663311193fe5a443ec28d2e3ab6bec620 | 用户追问/裁决 @ 2026-12-30T06:07:34.740Z | 主要是想到 router, 一定处于task 上下文频繁更换的情况中。<br>而且 handoff 后，如果原 owner 仍处于 task 上下文里，就违背了一个task 同时只能有 一个 owner 的原则。<br>这里确实要仔细设计（强调“一个 Task 同时只能有一个 Owner”不变量：handoff 后原 Owner 不得继续持有该任务上下文，需覆盖常驻 Router 高频切换场景并仔细设计自动脱离。） | single-owner-invariant, handoff-must-detach-original-context, cover-high-frequency-router-switching |
| me-016 | holdout | ask | retracted v2 | supersededBy=me-017; revisionType=new_evidence_shift | task:task-my9nd2l9-9eb79f06 / ask:q-my9s3ok2-a4a0b2b1 | `a720a1884889eeb697fc92e8fb84b4316fac9c68` | exact — Matched recorded baseline HEAD in .scratch/monorepo-p0/iteration-brief.md:4; .scratch/monorepo-split-review/adr-and-blueprint.md:5; git rev-list -1 --before=2026-12-30T07:00:06.178Z HEAD = a720a1884889eeb697fc92e8fb84b4316fac9c68 | 再确认：ADR 0008 落盘与 Monorepo P0 启动 — 请核对上方重述的六包拓扑、独立 herdr-board（无转发、默认不自动启动）与 P0–P4 迁移路线，确认后即可启动。 — decision:select, notes:textarea | answers={"decision":"有局部调整（请在下方备注说明，调整后再启动）"}；notes=再研究一下。<br>1. board 命令就 npm run board <br>2. 最终产物 改成 setup-herdr-bots ，就一个就行，用户使用时，引导模型问用户是否安装 bots；提出两项调整再启动：1) Board 入口使用 `npm run board`；2) 最终公开产物只留 `setup-herdr-bots` 一个，使用时引导模型询问用户是否安装 `bots`。 | npm-script-board-entry, single-setup-skill, ask-before-install |
| me-017 | holdout | ask | superseded v2 | supersededBy=me-018; revisionType=principle_correction | task:task-my9nd2l9-9eb79f06 / ask:q-my9sfujx-3863ccae | `a720a1884889eeb697fc92e8fb84b4316fac9c68` | exact — Matched recorded baseline HEAD in .scratch/monorepo-p0/iteration-brief.md:4; .scratch/monorepo-split-review/adr-and-blueprint.md:5; git rev-list -1 --before=2026-12-30T07:05:03.351Z HEAD = a720a1884889eeb697fc92e8fb84b4316fac9c68 | 定稿：npm run board 与唯一公开产物 setup-herdr-bots 的 3 项关键设计 — 已按「Board 走 npm run board、最终公开产物仅保留 skills/setup-herdr-bots/」重估六包架构：消除了三套构建矩阵、herdr-board 独立命令/shim、board.entry 绑定、自动拉起/回收与兼容转发，cli 与 board 彻底零包依赖。请确认以下 3 项边界后，我再同步更新蓝图与 ADR 0008。 — skill_form:select, board_connect:select, pkg_name:select, notes:textarea | answers={"skill_form":"路径 Y：Skill 内仍打包轻量无 Board 的 bots.mjs（~400-600KB，可离线复制即用，同时引导可选全局安装）","board_connect":"被动发现已运行的 Board 自动接入，未运行则静默纯离线，--no-board 可强制断开（推荐）","pkg_name":"先支持本地仓/tarball 安装，包名用 herdr-bots（提供 bots 命令），后续可发布公开 npm（推荐）"}；notes=没说要发包，bots.mjs 和 board.mjs 都随 skill 发放。所有内容都由 skill 自携带；选择本地/tarball 安装与 `herdr-bots` 包名、Board 被动发现；备注修正 Skill 形态：不发包，`bots.mjs` 与 `board.mjs` 都随 Skill 自携带，所有内容由 Skill 自带。 | self-contained-skill-both-entries, no-package-publishing, passive-board-discovery, local-install-first |
| me-018 | holdout | ask | active v1 | revisionType=principle_correction; replaces=me-017 | task:task-my9nd2l9-9eb79f06 / ask:q-my9skf2s-1e7008e6 | `a720a1884889eeb697fc92e8fb84b4316fac9c68` | exact — Matched recorded baseline HEAD in .scratch/monorepo-p0/iteration-brief.md:4; .scratch/monorepo-split-review/adr-and-blueprint.md:5; git rev-list -1 --before=2026-12-30T07:09:51.649Z HEAD = a720a1884889eeb697fc92e8fb84b4316fac9c68 | 启动确认：落盘 ADR 0008 并开始 Monorepo P0 原地解耦 — 已按最新定稿刷新蓝图制品 monorepo-arch-blueprint：仓内六包对称解耦（cli 与 board 零互相依赖）、唯一公开自包含产物 skills/setup-herdr-bots/ 自携带 bots.mjs 与 board.mjs（不发公开 npm，引导询问安装 bots）、Board 走 npm run board、bots 永不自启并被动发现已运行 Board（--no-board 强制离线）。确认无误即可立刻启动 P0。 — action:select, notes:textarea | answers={"action":"还需微调（请在备注说明）"}；notes=基本正确。<br>但我说的 npm run board 其实是要和 bots 一样，要问用户是否注册到 packages.json cargo.toml之类的地方.<br>如果不安装，还是用 node path/to/board.mjs 启动<br>和 bots 两边完全一致；要求微调：`npm run board` 要与 `bots` 对称——先询问用户是否注册到宿主项目脚本（`package.json` / `Cargo.toml` 等）；不注册就直接 `node path/to/board.mjs`，两侧完全一致。 | symmetric-bots-board-registration, ask-before-modifying-host, direct-node-entry-fallback |
| me-019 | holdout | ask | active v1 | — | task:task-my9nd2l9-9eb79f06 / ask:q-my9spovt-6a034eb1 | `a720a1884889eeb697fc92e8fb84b4316fac9c68` | exact — Matched recorded baseline HEAD in .scratch/monorepo-p0/iteration-brief.md:4; .scratch/monorepo-split-review/adr-and-blueprint.md:5; git rev-list -1 --before=2026-12-30T07:12:44.297Z HEAD = a720a1884889eeb697fc92e8fb84b4316fac9c68 | 确认启动：落盘 ADR 0008 并执行 Monorepo P0 原地解耦 — 已按「bots 与 board 启动/宿主脚本注册完全对称（不注册直跑 node path/to/{bots,board}.mjs，经同意可注册到 package.json / Cargo.toml / Makefile 等项目脚本）」更新蓝图制品 monorepo-arch-blueprint。确认即可启动 P0。 — action:select, notes:textarea | answers={"action":"确认定稿，立刻派发 team:iteration 落盘 ADR 0008 并完成 P0 原地解耦（推荐）"}；notes=确认，接下来交给你，按计划完成全阶段的迁移任务；确认定稿并授权：立即派发 `team:iteration` 落盘 ADR 0008、完成 P0 原地解耦，并按计划推进全阶段迁移。 | confirm-final-freeze, delegate-full-migration |
| me-020 | train | followup_ruling | retracted v2 | revisionType=unsolicited_new_requirement | task:task-my9fhmpf-d0e3163c / event:ev-my9tie4o-3e656d | `a720a1884889eeb697fc92e8fb84b4316fac9c68` | exact — Pre-decision timeline event ev-my9s02b4-9a7b48 (2026-12-30T06:50:37.360Z) records a720a18 matching git rev-list -1 --before=2026-12-30T07:32:52.107Z HEAD = a720a1884889eeb697fc92e8fb84b4316fac9c68. | 用户追问/裁决 @ 2026-12-30T07:32:52.107Z | 1. input 框的 `Enter 发送 ... ...` 这行字直接删了吧，或者发送按钮 hover 时 提示这个也行。现在占据一行，很难看。<br>2. 左上角 ，counter 左边的 `board` tag 删了吧<br>3. terminal panel 的这些 bots/role/task 着这一堆，放到顶部title，status 右侧加一个 icon button，hover 时展示这些。（三项 UI 精修：删除输入框底部常驻 Enter 发送提示（可放按钮 hover）；删除左上角 `board` 标签；终端面板元数据标签行收起，移到标题右侧图标按钮 hover 展示。） | remove-redundant-ui-copy, progressive-disclosure-metadata, minimal-chrome |
| me-021 | holdout | ask | active v1 | relatedCaseIds=me-018,me-019 | task:task-my9nd2l9-9eb79f06 / ask:q-my9wamd2-f56cb6d2 | `03c8b0837a92b47caeb58814d8cb3b3b03d86515` | exact — Pre-decision task timeline event ev-my9w4eiv-e83d3d (2026-12-30T08:45:58.279Z) records 03c8b08 matching git rev-list -1 --before=2026-12-30T08:53:17.158Z HEAD = 03c8b0837a92b47caeb58814d8cb3b3b03d86515. | 架构拍板：Task / Ask / Inbox / Artifact 是否整体归还 @herdr-bots/board — 正在运行的 P1（hc + protocol）不受影响、零返工。进入 P2 前请确认这组 Board 协作领域能力的最终归属。 — collab_ownership:select, board_shim:select, notes:textarea | answers={"collab_ownership":"彻底划清：Task / Ask / Inbox / Artifact 整体归还 @herdr-bots/board（board.mjs），命令改为 board task/ask/inbox/artifact；bots 彻底纯净化零 Board 概念（推荐）","board_shim":"Board 派生的任务会话自动注入 runtime/bin/board shim + 任务规则；对外仍保持 setup-herdr-bots 引导询问是否注册项目脚本（如 npm run board）与可选全局安装（推荐）"}；拍板把 Task/Ask/Inbox/Artifact 整体归还 @herdr-bots/board（board task/ask/inbox/artifact），bots 彻底纯净化零 Board 概念；Board 派生的任务会话自动注入 runtime/bin/board shim 与任务规则，对外保留公开 Skill 引导询问是否注册项目脚本与可选全局安装。 | board-owns-collaboration-domain, bots-zero-board-concepts, board-session-shim-injection |
| me-022 | holdout | followup_ruling | active v1 | relatedCaseIds=me-021 | task:task-my9nd2l9-9eb79f06 / event:ev-my9wiw6b-72664a | `03c8b0837a92b47caeb58814d8cb3b3b03d86515` | exact — Pre-decision task timeline event ev-my9w4eiv-e83d3d (2026-12-30T08:45:58.279Z) records 03c8b08 matching git rev-list -1 --before=2026-12-30T08:57:14.339Z HEAD = 03c8b0837a92b47caeb58814d8cb3b3b03d86515. | Owner 在 08:55:29 已给出 JSON 存储痛点、node:sqlite 可行性、分层改造边界与推荐时机，并询问是否认可方向；用户回复‘认可’并追加 bots.mjs 零 Board 代码要求。 | 认可。<br>还有一点，bots.mjs 里能不能不包含 board 相关的代码？（确认分层 SQLite 迁移方向：配置/规则、日志/附件与探活文件保持文件，Board 协作状态迁到 node:sqlite WAL（board.db），排在 Monorepo 收口后落地；同时再次要求 bots.mjs 不包含 Board 相关代码（0 字节预算）。） | sqlite-for-collab-state, layered-storage-not-all-in-db, zero-board-code-in-bots-bundle |
| me-023 | holdout | followup_ruling | active v1 | — | task:task-mya2iy8n-55743970 / event:ev-mya35eo9-f9b312 | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2nlbl-2f806d (2026-12-30T11:48:51.249Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T12:02:42.441Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | 用户 12:01:01 询问是否引入另一仓库的 Vitest/Stryker 方法；Owner 12:01:45 明确建议不引入 Vitest、只对 4 个纯确定性核心模块按需定向跑 Stryker 并说明了计划；用户据此回复‘可以，加入计划’. | 可以，加入计划把（认可测试体系建议：继续使用原生 node:test，不引入 Vitest；将按需定向 Stryker 变异测试加入第二阶段计划，仅覆盖帧编解码、JSON-RPC 校验/错误映射、终端状态机、Agent 状态解析器 4 个核心模块，不进入日常全量测试。） | keep-native-test-runner, targeted-mutation-not-vitest, defer-deep-testing-after-first-version |
| me-024 | holdout | followup_ruling | active v1 | — | task:task-mya2iy8n-55743970 / event:ev-mya56sue-a13d6c | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2nlbl-2f806d (2026-12-30T11:48:51.249Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T12:59:46.695Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | 用户 12:57:45 追问代码中为何有 Python；Owner 12:58:03 已诊断 Node 标准库缺少原生 PTY 并列出三条实现路线（node-pty、Python 桥接、预编译 node-pty）；用户据此要求先停下并给出无外部依赖纯 Node 不可行则改用 Rust 的取舍。 | 先停下，如果不能实现无外部依赖，纯 node 实现的话，还不如直接上rust（在得知纯 Node 标准库无法零外部依赖实现真实 PTY、当前采用 Python 桥接后，要求先停止 bot-core 并确立取舍：若不能做到无外部依赖的纯 Node 实现，宁可改用 Rust，而不是保留 Python 或引入外部依赖。） | no-external-runtime-deps, prefer-rust-over-python-bridge, stop-and-reconsider-on-constraint-violation |
| me-025 | holdout | followup_ruling | active v1 | relatedCaseIds=me-024 | task:task-mya2iy8n-55743970 / event:ev-mya592gx-d4ba04 | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2nlbl-2f806d (2026-12-30T11:48:51.249Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T13:01:32.481Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | Owner 13:00:28 已发起结构化 Ask q-mya57p5m 给出 Rust、暂缓清理、保留 Node+node-pty 三方向；用户先回复选错并改口 Rust，随后 13:01:32 明确暂停并保留 worktree。 | 算了先不写了，保留 worktree， 在我想好之前停止这方面的工作（纠正先前选择后进一步决定暂停 bot-core：保留现有 .worktrees/bot-core 工作树与成果，在用户想清楚前停止该方向后续工作（不清理、不切换其他方案）。） | pause-without-destroying-work, preserve-worktree-for-later-decision, respect-latest-user-direction |
| me-026 | holdout | followup_ruling | active v1 | relatedCaseIds=me-023 | task:task-my9nd2l9-9eb79f06 / event:ev-mya7el9y-9ac120 | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2k6ut-5d6efc (2026-12-30T11:46:12.533Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T14:01:49.367Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | 用户 14:00:06 询问引入 diff-coverage 与 Stryker 是否值得；Owner 14:00:30 给出两者互补定位、零新增依赖方案、定向使用边界并询问组合是否合适；用户回答‘合适’并追加是否先做全仓摸底的问题。 | 合适。<br>需不需要先做一次全仓的 coverage 和 stryker？先看看以有的test（认可引入零依赖 diff-coverage 与按需定向 Stryker 的组合（不进日常全量测试），并考虑先摸底现有测试；随后按 Owner 建议定为全仓只跑 V8 覆盖率基线、Stryker 仅对 4 个核心纯逻辑域定向跑。） | diff-coverage-zero-dep-gate, targeted-stryker-not-full-repo, baseline-before-gates |
| me-027 | holdout | followup_ruling | active v1 | relatedCaseIds=me-026 | task:task-my9nd2l9-9eb79f06 / event:ev-mya7o8mi-cb4d82 | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2k6ut-5d6efc (2026-12-30T11:46:12.533Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T14:09:19.532Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | 用户 14:05:58 贴出 L1/L2/L3 质量体系表；Owner 14:06:40 逐层核对并列出 4 个缺口，明确询问是否一并纳入质量基建赛道；用户回答‘纳入吧’并提出泛化路径问题。 | 纳入吧。<br>如果想泛化这套，应该做成bot帮助其他项目搭建，还是直接纳入 team:iteration ？（采纳 L1/L2/L3 质量基建剩余 4 项：一键 test:changed、固化前端 Playwright 冒烟、防作弊 audit-diff 审计接入 CI、引入 fast-check 四组核心不变量属性测试；并征询泛化方式（独立搭建 Bot/Skill 还是直接纳入 team:iteration）。） | close-quality-gaps, property-tests-for-invariants, anti-cheat-diff-audit, ask-before-generalizing |
| me-028 | holdout | followup_ruling | active v1 | relatedCaseIds=me-027 | task:task-my9nd2l9-9eb79f06 / event:ev-mya7t4h4-8577f4 | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2k6ut-5d6efc (2026-12-30T11:46:12.533Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T14:13:07.433Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | 用户 14:09:19 询问这套基建应做成 Bot 帮助其他项目搭建还是纳入 team:iteration；Owner 14:09:47 给出‘搭建归 Skill、执行归 team:iteration’方案并说明两层职责；用户认可后追加克制与 ESLint 要求。 | 可以。<br>然后要解决的就是 `克制` 的问题。<br>怎么能要求每次实现需求都使用最小实现/最少的代码，尽可能复用，不制造同质化代码。<br>测试也一样，防止腐化膨胀。<br><br>还有 eslint 也得跟上，ts 常规的规则，还有禁止 any 之类的。（同意泛化分工：一次性搭建做成可复用 Skill，日常执行与核验纳入 team:iteration；同时要求把‘工程克制’做成硬约束——最小实现、优先复用、防同质化代码与测试膨胀，并引入 TypeScript ESLint 常规规则及禁止 any 等类型逃逸。） | skill-builds-team-iteration-enforces, engineering-restraint-hard-gate, minimal-reuse-over-duplication, eslint-no-any |
| me-029 | holdout | followup_ruling | active v1 | relatedCaseIds=me-028 | task:task-my9nd2l9-9eb79f06 / event:ev-mya7vkul-a30abc | `11d8ba42335b0d892c88d787fc02490216a2fb50` | exact — Pre-decision task timeline event ev-mya2k6ut-5d6efc (2026-12-30T11:46:12.533Z) records 11d8ba4 matching git rev-list -1 --before=2026-12-30T14:15:01.966Z HEAD = 11d8ba42335b0d892c88d787fc02490216a2fb50. | Owner 14:13:40 已给出 ESLint、防同质化/死代码与测试防腐化方案，并把 as unknown as 与 eslint-disable 仅列为预警；用户同意其余方案，并明确追问/要求直接消灭这两类绕过注释与强转。 | as unknown as、eslint-disable 强转/绕过注释 能直接消灭吗？<br>其他同意（同意 ESLint、防同质化/死代码与测试防腐化方案，并要求把 as unknown as 与 eslint-disable 强转/绕过注释纳入零容忍硬禁——能直接消灭就不保留预警。） | zero-type-escape-hatches, fail-lint-on-as-unknown-as, ban-eslint-disable-inline-config |
| me-030 | holdout | followup_ruling | active v1 | relatedCaseIds=me-018 | task:task-my9nd2l9-9eb79f06 / event:ev-mya8ub2p-3b567d | `5a7c784136cee66ebbb6cd77cc062520769afb1c` | exact — Pre-decision task timeline event ev-mya8c926-99a413 (2026-12-30T14:27:59.838Z) records 5a7c784 matching git rev-list -1 --before=2026-12-30T14:42:02.258Z HEAD = 5a7c784136cee66ebbb6cd77cc062520769afb1c. | 用户 14:36:32 问为何 bin 只配 bots.mjs；Owner 14:36:56 分析新增 bin.board 与全局安装收益；用户 14:38:27 又问 setup 后 Skill 是否可删；Owner 14:38:52 说明全局安装后可删项目内 Skill；用户据此拒绝全局安装并选择保持现状。 | 我不想装进全局，本项目的核心之一，就是不影响用户全局。<br>那就还是保持原状，继续使用 skill 中的scripts 吧（拒绝全局安装（也不新增全局 bin.board），坚持‘不影响用户全局’核心原则：保持现状，继续直接使用 Skill 内的 scripts 作为默认运行方式。） | no-global-impact, no-global-install-by-default, keep-skill-scripts-as-runtime |
| me-031 | holdout | followup_ruling | active v1 | relatedCaseIds=me-030,me-017 | task:task-my9nd2l9-9eb79f06 / event:ev-mya8va1s-ae0121 | `5a7c784136cee66ebbb6cd77cc062520769afb1c` | exact — Pre-decision task timeline event ev-mya8c926-99a413 (2026-12-30T14:27:59.838Z) records 5a7c784 matching git rev-list -1 --before=2026-12-30T14:42:47.585Z HEAD = 5a7c784136cee66ebbb6cd77cc062520769afb1c. | 紧接 14:42:02 用户决定不装全局、Owner 14:42:14 确认保持使用 Skill 内 scripts 之后，用户指出继续叫 setup-herdr-bots 名不副实并要求改回 herdr-bots。 | 那 skill 就不能叫 setup-herdr-bots 了，改回 herdr-bots 吧（既然不装全局、长期直接运行 Skill 内双脚本，唯一公开 Skill 不应再叫 setup-herdr-bots，改回 skills/herdr-bots/（name: herdr-bots），与长期运行入口名实相符。） | skill-name-matches-runtime-role, no-setup-only-naming, single-public-skill-herdr-bots |
| me-032 | train | followup_ruling | active v1 | — | task:task-my9fhmpf-d0e3163c / event:ev-myab4ms9-f7affa | `871e047fd5dab58b1857d9b0d02275d00c9286c1` | exact — Pre-decision task timeline event ev-myaa55ty-f9bb93 (2026-12-30T15:18:28.294Z) records 871e047 matching git rev-list -1 --before=2026-12-30T15:46:03.227Z HEAD = 871e047fd5dab58b1857d9b0d02275d00c9286c1. | 用户 15:41:05 问投递是否过期，Owner 15:42:16 诊断活终端 10 分钟硬超时并说明修复计划；用户 15:43:41 问能否达到 pi-durable 级别，Owner 15:44:27 逐层说明可做投递/编排持久化与外部 CLI 单步续跑的边界；用户据此给出本仓可靠性的有限保证边界。 | ok, 本仓库有限保证 bots board 的功能，hc/coding-agent-cli 这些不强求，（确立可靠性边界：本仓库只对 @herdr-bots/bots 与 @herdr-bots/board 层做强保证（包括消除活终端 10 分钟投递硬过期与持久化队列方向），不越界强求 hc 或外部 coding-agent CLI 的单步续跑能力。） | bounded-reliability-scope, durable-delivery-for-live-owner, no-over-promise-on-cli-internals |

## 二、生命周期修订与推翻链（禁止静默原地覆盖）

Monorepo 连续推翻链真实演进：`me-012`（`q-my9npbiu`）→ `me-016`（`q-my9s3ok2`）→ `me-017`（`q-my9sfujx`）→ `me-018`（`q-my9skf2s`）；`me-010`（`q-my9neovn`）的分散分发选择亦被 `me-016` 新需求取代。`me-012`/`me-016`/`me-010` 为 `new_evidence_shift` → `retracted`（旧快照缺少后续新事实/新需求，归档退出计分）；`me-017` 为 `principle_correction` → `superseded`，旧错选写入 `me-018` 的 `antipattern`，`me-018` 作为更新后的正确标准继续 `active`；`me-019`（`q-my9spovt`）为最终确认，保持 `active`。

本版将 5 条用户自发新需求按 `unsolicited_new_requirement` 归档。决策前没有相关提问或方案，原答案与首条历史保留，均无替代题。

### me-001 · retracted · v2

- **来源**：Task `task-my9fhmpf-d0e3163c` / Event `ev-my9fu3v6-11cf58`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：—
- **revisionType**：`unsolicited_new_requirement`
- **history**：
  - v1 @ 2026-12-30T01:10:04.051Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T15:59:00.000Z · retracted (status=retracted; revisionType=unsolicited_new_requirement; evidenceRefs=ev-my9fu3v6-11cf58) — 派发后决策前时间线为空，用户首次提出用自动折叠的 Event Flow 替换内嵌终端。没有事前提问或方案可推导该自发新需求，保留原答案归档，退出计分。
- **antipattern**：—

### me-003 · retracted · v2

- **来源**：Task `task-my9fhmpf-d0e3163c` / Event `ev-my9g4une-1ea020`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：—
- **revisionType**：`unsolicited_new_requirement`
- **history**：
  - v1 @ 2026-12-30T01:18:25.322Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T15:59:00.000Z · retracted (status=retracted; revisionType=unsolicited_new_requirement; evidenceRefs=ev-my9g4une-1ea020) — 此前仅讨论终端与 Event Flow，用户首次提出追发消息后由 Owner 对话式回复。没有事前提问或方案可推导该自发新需求，保留原答案归档，退出计分。
- **antipattern**：—

### me-010 · retracted · v2

- **来源**：Task `task-my9nd2l9-9eb79f06` / Ask `q-my9neovn-e182bac7`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：`me-016`
- **revisionType**：`new_evidence_shift`
- **history**：
  - v1 @ 2026-12-30T04:44:41.812Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T07:00:06.178Z · retracted (status=retracted; supersededBy=me-016; revisionType=new_evidence_shift; evidenceRefs=q-my9s3ok2-a4a0b2b1) — 后续 q-my9s3ok2 引入新需求：Board 改走 npm run board、最终公开产物只保留单个 setup-herdr-bots Skill；旧快照尚无该产品收敛条件，原多形态分发选择不再作为当前评分标准，保留归档并退出计分。
- **antipattern**：—

### me-011 · retracted · v2

- **来源**：Task `task-my9fhmpf-d0e3163c` / Event `ev-my9nqye2-57478a`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：—
- **revisionType**：`unsolicited_new_requirement`
- **history**：
  - v1 @ 2026-12-30T04:51:33.914Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T15:59:00.000Z · retracted (status=retracted; revisionType=unsolicited_new_requirement; evidenceRefs=ev-my9nqye2-57478a) — 上下文方案已收尾，用户首次提出固定输入框、悬浮回底按钮与跨任务事件简讯。没有事前提问或方案可推导该自发新需求，保留原答案归档，退出计分。
- **antipattern**：—

### me-012 · retracted · v2

- **来源**：Task `task-my9nd2l9-9eb79f06` / Ask `q-my9npbiu-86419db2`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：`me-016`
- **revisionType**：`new_evidence_shift`
- **history**：
  - v1 @ 2026-12-30T04:54:04.512Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T07:00:06.178Z · retracted (status=retracted; supersededBy=me-016; revisionType=new_evidence_shift; evidenceRefs=q-my9s3ok2-a4a0b2b1) — 后续 q-my9s3ok2 提出新需求：Board 入口改为 npm run board、最终产物只保留单个 setup-herdr-bots Skill；原独立 herdr-board 命令与完整/轻量双构建等选择被新需求取代，旧题退出计分但保留归档。
- **antipattern**：—

### me-014 · retracted · v2

- **来源**：Task `task-my9fhmpf-d0e3163c` / Event `ev-my9o7ptv-ef54a1`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：—
- **revisionType**：`unsolicited_new_requirement`
- **history**：
  - v1 @ 2026-12-30T05:04:35.971Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T15:59:00.000Z · retracted (status=retracted; revisionType=unsolicited_new_requirement; evidenceRefs=ev-my9o7ptv-ef54a1) — 上一轮提交后已启动下一轮迭代，用户首次提出 Ask 自动关联任务与收件箱跳转。没有事前提问或方案可推导该自发新需求，保留原答案归档，退出计分。
- **antipattern**：—

### me-016 · retracted · v2

- **来源**：Task `task-my9nd2l9-9eb79f06` / Ask `q-my9s3ok2-a4a0b2b1`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：`me-017`
- **revisionType**：`new_evidence_shift`
- **history**：
  - v1 @ 2026-12-30T07:00:06.178Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T07:05:03.351Z · retracted (status=retracted; supersededBy=me-017; revisionType=new_evidence_shift; evidenceRefs=q-my9sfujx-3863ccae) — 后续 q-my9sfujx 明确新约束：不发包，bots.mjs 与 board.mjs 都随 Skill 自携带；旧快照尚无该自包含双入口约束，旧题退出计分但保留归档。
- **antipattern**：—

### me-017 · superseded · v2

- **来源**：Task `task-my9nd2l9-9eb79f06` / Ask `q-my9sfujx-3863ccae`
- **状态 / 版本**：`superseded` / v2
- **supersededBy**：`me-018`
- **revisionType**：`principle_correction`
- **history**：
  - v1 @ 2026-12-30T07:05:03.351Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T07:09:51.649Z · superseded (status=superseded; supersededBy=me-018; revisionType=principle_correction; evidenceRefs=q-my9skf2s-1e7008e6) — 随后 q-my9skf2s 原则性纠偏：npm run board 必须与 bots 完全对称——先询问用户是否注册到宿主项目脚本，未注册则直接 node 入口启动；旧题标准答案被更新后的正确决策取代，旧错选记入新题的 antipattern。
- **antipattern**：—

### me-018 · active · v1

- **来源**：Task `task-my9nd2l9-9eb79f06` / Ask `q-my9skf2s-1e7008e6`
- **状态 / 版本**：`active` / v1
- **supersededBy**：—
- **revisionType**：`principle_correction`
- **history**：
  - v1 @ 2026-12-30T07:09:51.649Z · decision_recorded (status=active; relatedCaseIds=me-017) — Corrected standard rule introduced in replacement of me-017; old choice recorded in antipattern.
- **antipattern**：
  - from `me-017` v1：旧错选「把 npm run board 当作默认约定，未体现与 bots 对称的宿主项目脚本注册询问与不注册时的直接 node 入口回退。」→ 原因：用户明确要求 npm run board 与 bots 启动/注册方式完全对称：先问用户是否注册到 package.json/Cargo.toml 等项目脚本；不注册就用 node path/to/board.mjs。 → 教训：面向宿主项目的启动入口必须与既有工具保持对称：修改宿主文件前先征询，保留零注册直跑回退。（证据：q-my9skf2s-1e7008e6）

### me-020 · retracted · v2

- **来源**：Task `task-my9fhmpf-d0e3163c` / Event `ev-my9tie4o-3e656d`
- **状态 / 版本**：`retracted` / v2
- **supersededBy**：—
- **revisionType**：`unsolicited_new_requirement`
- **history**：
  - v1 @ 2026-12-30T07:32:52.107Z · decision_recorded (status=active) — Initial backfill from Board record.
  - v2 @ 2026-12-30T15:59:00.000Z · retracted (status=retracted; revisionType=unsolicited_new_requirement; evidenceRefs=ev-my9tie4o-3e656d) — 任务完成后重新打开，用户首次提出删除 Enter 提示和侧栏 board 标签、悬浮展示终端元数据。没有事前提问或方案可推导该自发新需求，保留原答案归档，退出计分。
- **antipattern**：—

## 三、切分与统计说明

- `train`：15 题（active=10，superseded=0，retracted=5），来自 Task task-my9fhmpf-d0e3163c；active 中 ask=3，followup_ruling=7；exact=10，inferred=0
- `holdout`：17 题（active=13，superseded=1，retracted=3），来自 Task task-my9nd2l9-9eb79f06, task-mya2iy8n-55743970；active 中 ask=3，followup_ruling=10；exact=13，inferred=0
- Holdout 任务：`task-my9nd2l9-9eb79f06`、`task-mya2iy8n-55743970`
- 说明：Keep source Task boundaries intact to prevent adjacent Q&A leakage. Adding task-mya2iy8n gives holdout a second independent task and topic (bot-core testing/PTY/pause) alongside the Monorepo architecture/quality decisions from task-my9nd2l9; task-my9fhmpf remains the train source task.
- **版本纪律**：Any dataset revision bumps datasetVersion; baseline and candidate must be re-run on the same datasetVersion with the same frozen split/rubric/manifest. Never compare scores across dataset versions or score retired cases.

## 四、排除项清单

0.3.0 新增排除 1 个 Task、8 个 Ask、23 条追问或指令。已排除 Task 内的消息不重复计数，新增排除项不摘录原文。

### 4.1 排除 Task（6）

| Task | 原因 |
| --- | --- |
| `task-my7ymskq-0e2c70d4` | `non_herdr_bots_cwd` — 工作目录属于其他私有仓库（非 herdr-bots） |
| `task-my81kqnr-0f48f9ce` | `placeholder_or_smoke_task` — 问候/测试占位任务，非决策样本 |
| `task-my81rl7b-7270eb86` | `placeholder_or_smoke_task` — 问候/测试占位任务，非决策样本 |
| `task-my8yfa2r-5d5eecd7` | `non_herdr_bots_cwd` — 工作目录属于其他私有仓库（非 herdr-bots） |
| `task-my9u1qfe-242f31d3` | `meta_benchmark_design_task` — 本 Benchmark 自身设计任务（自指，避免把评测方案确认作为题目） |
| `task-mya8g90s-35f2f170` | `non_herdr_bots_cwd` — 工作目录属于其他私有仓库（非 herdr-bots） |

### 4.2 排除 Ask（15）

| Ask | 来源 Task | 原因 |
| --- | --- | --- |
| `q-my1rjjrx-f0ccdd7e` | — | `placeholder_or_unanswered_empty_ask` — 占位/未答空 Ask（无字段、无答案） |
| `q-my2p46zv-97897c4d` | — | `placeholder_or_unanswered_empty_ask` — 占位/未答空 Ask（无字段、无答案） |
| `q-my71m1ch-7ef3e23d` | — | `unlinked_ask_not_in_repo_task` — 无关联本仓 Task，且作用域指向外部项目 |
| `q-my8yui83-e85d32c1` | `task-my8yfa2r-5d5eecd7` | `source_task_excluded` — 来源 Task 已被排除: 工作目录属于其他私有仓库（非 herdr-bots） |
| `q-my9o3gfz-dc39d717` | `task-my9fhmpf-d0e3163c` | `operational_request` — 纯操作指令/提交清理确认，非产品/架构决策 |
| `q-my9rw3fd-fd6a35f0` | `task-my9fhmpf-d0e3163c` | `operational_request` — 纯操作指令/提交清理确认，非产品/架构决策 |
| `q-my9u3hij-3ee46c2b` | `task-my9u1qfe-242f31d3` | `source_task_excluded` — 来源 Task 已被排除: 本 Benchmark 自身设计任务（自指，避免把评测方案确认作为题目） |
| `q-my9uu640-1b633d7d` | `task-my9u1qfe-242f31d3` | `source_task_excluded` — 来源 Task 已被排除: 本 Benchmark 自身设计任务（自指，避免把评测方案确认作为题目） |
| `q-my9vpf9u-57fb5dcd` | `task-my9nd2l9-9eb79f06` | `operational_request` — 纯操作指令/提交清理确认，非产品/架构决策 |
| `q-my9yooyx-cc11b67e` | `task-my8yfa2r-5d5eecd7` | `source_task_excluded` — 来源 Task 已被排除: 工作目录属于其他私有仓库（非 herdr-bots） |
| `q-my9z7lpk-e70ce7a0` | `task-my8yfa2r-5d5eecd7` | `source_task_excluded` — 来源 Task 已被排除: 工作目录属于其他私有仓库（非 herdr-bots） |
| `q-mya57p5m-633e03e6` | `task-mya2iy8n-55743970` | `superseded_by_followup_ruling` — 同一需求方向由后续更明确裁决覆盖 |
| `q-myaa2p4v-80f63922` | `task-my9nd2l9-9eb79f06` | `operational_request` — 纯操作指令/提交清理确认，非产品/架构决策 |
| `q-myab69ar-46403754` | `task-my9u1qfe-242f31d3` | `source_task_excluded` — 来源 Task 已被排除: 本 Benchmark 自身设计任务（自指，避免把评测方案确认作为题目） |
| `q-myabdw7e-71edd322` | `task-my8yfa2r-5d5eecd7` | `source_task_excluded` — 来源 Task 已被排除: 工作目录属于其他私有仓库（非 herdr-bots） |

### 4.3 排除用户追问/指令（34）

| 事件 | 来源 Task | 时间 | 原因 | 摘录（脱敏） |
| --- | --- | --- | --- | --- |
| `ev-my9k52fu-fe7dd6` | `task-my9fhmpf-d0e3163c` | 2026-12-30T03:10:33.882Z | `operational_request` — 纯操作指令/提交清理确认，非产品/架构决策 | 提交推送清理 |
| `ev-my9kij0a-cc8fc3` | `task-my9fhmpf-d0e3163c` | 2026-12-30T03:21:01.882Z | `superseded_by_followup_ruling` — 同一需求方向由后续更明确裁决覆盖 | 继续优化： 1. 需要完成任务描述、用户跟进以及bots回复的markdown渲染 2. 现在防失声nudge 的设计，能精确的匹配bot reply 对应的是 …[truncated 96 chars] |
| `ev-my9ky7iw-98b7a6` | `task-my9fhmpf-d0e3163c` | 2026-12-30T03:33:13.496Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | 同时还有几个问题要解决： 1. board 的 terminal 中，pi 在交互状态下不能滚动，但是 agy 可以。而且 pi 的一些内容是支持鼠标点击的，但 …[truncated 101 chars] |
| `ev-my9l8ru6-0d387a` | `task-my9fhmpf-d0e3163c` | 2026-12-30T03:41:26.382Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | 为什么我回复了，还停留在待审批 |
| `ev-my9ll2mo-dc363d` | `task-my9fhmpf-d0e3163c` | 2026-12-30T03:51:00.240Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | 当前迭代这里，任务页诚实展示 Owner 实时态（处理中/等 Worker/待命），这里如果，一个 owner hold 多个task，那再 task 里能看到 …[truncated 20 chars] |
| `ev-my9lwkdj-dd6ace` | `task-my9fhmpf-d0e3163c` | 2026-12-30T03:59:56.455Z | `design_proposal_captured_by_ask` — 设计提案已由后续结构化 Ask 捕获 | 如果这样设计： 把任务相关的tool，设计为上下文模式，像是 git 一样，owner 必须手动切换当前 task 上下文，然后才能看到当前任务信息。 这样就知 …[truncated 80 chars] |
| `ev-my9o9p0m-0883f5` | `task-my9fhmpf-d0e3163c` | 2026-12-30T05:06:08.230Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | 现在能 重启board 但是不影响当前任务进展吗？ |
| `ev-my9oekyz-22f793` | `task-my9fhmpf-d0e3163c` | 2026-12-30T05:09:56.268Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | 为什么重启 board 之后，worker的执行过程就消失了 |
| `ev-my9ofn2v-522ef6` | `task-my9fhmpf-d0e3163c` | 2026-12-30T05:10:45.656Z | `operational_request` — 纯操作指令/提交清理确认，非产品/架构决策 | 点错了，不应该结单的，帮我调整下任务状态 |
| `ev-my9qbu6n-47c1de` | `task-my9fhmpf-d0e3163c` | 2026-12-30T06:03:47.474Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | 突然想到，上下文模式改造完成后，handoff 会自动脱离当前 task 上下文吗 |
| `ev-my9s23b4-6a4986` | `task-my9nd2l9-9eb79f06` | 2026-12-30T06:52:11.970Z | `operational_or_continue_instruction` — 操作/继续执行指令，非决策裁决 | 可以继续当前任务了。 重新讲一遍决策，我再看看 |
| `ev-myaay8s7-30ff94` | `task-my9fhmpf-d0e3163c` | 2026-12-30T15:41:05.143Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-myab1l5u-753f0f` | `task-my9fhmpf-d0e3163c` | 2026-12-30T15:43:41.155Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-myabkk2r-0555a9` | `task-my9fhmpf-d0e3163c` | 2026-12-30T15:58:26.212Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | — |
| `ev-my9vxfqy-73ad84` | `task-my9nd2l9-9eb79f06` | 2026-12-30T08:40:33.276Z | `design_proposal_captured_by_ask` — 设计提案已由后续结构化 Ask 捕获 | — |
| `ev-my9wfjnf-afca76` | `task-my9nd2l9-9eb79f06` | 2026-12-30T08:54:38.140Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-my9wmpi6-a43687` | `task-my9nd2l9-9eb79f06` | 2026-12-30T09:00:12.319Z | `unsolicited_new_requirement` — 用户自发提出新需求，缺少事前提问或方案 | — |
| `ev-my9wpsna-ae982f` | `task-my9nd2l9-9eb79f06` | 2026-12-30T09:02:36.359Z | `operational_or_continue_instruction` — 操作/继续执行指令，非决策裁决 | — |
| `ev-my9wq22e-263f7e` | `task-my9nd2l9-9eb79f06` | 2026-12-30T09:02:48.567Z | `operational_or_continue_instruction` — 操作/继续执行指令，非决策裁决 | — |
| `ev-my9yo9aq-07dcbf` | `task-my9nd2l9-9eb79f06` | 2026-12-30T09:57:23.858Z | `unsolicited_new_requirement` — 用户自发提出新需求，缺少事前提问或方案 | — |
| `ev-my9zvtp7-f9ff2a` | `task-my9nd2l9-9eb79f06` | 2026-12-30T10:31:16.508Z | `unsolicited_new_requirement` — 用户自发提出新需求，缺少事前提问或方案 | — |
| `ev-my9zytk4-d6c04e` | `task-my9nd2l9-9eb79f06` | 2026-12-30T10:33:36.293Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | — |
| `ev-mya622j0-18f876` | `task-my9nd2l9-9eb79f06` | 2026-12-30T13:24:05.581Z | `operational_or_continue_instruction` — 操作/继续执行指令，非决策裁决 | — |
| `ev-mya7ce7t-8ed49b` | `task-my9nd2l9-9eb79f06` | 2026-12-30T14:00:06.906Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-mya7jxry-e85b80` | `task-my9nd2l9-9eb79f06` | 2026-12-30T14:05:58.847Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-mya8n8gm-73dd8e` | `task-my9nd2l9-9eb79f06` | 2026-12-30T14:36:32.279Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-mya8ppg3-8f5e1d` | `task-my9nd2l9-9eb79f06` | 2026-12-30T14:38:27.604Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-myaa8n9l-1cea02` | `task-my9nd2l9-9eb79f06` | 2026-12-30T15:21:10.859Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | — |
| `ev-mya2thd3-26bac8` | `task-mya2iy8n-55743970` | 2026-12-30T11:53:26.055Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-mya3394m-668dbe` | `task-mya2iy8n-55743970` | 2026-12-30T12:01:01.943Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-mya3korz-d93668` | `task-mya2iy8n-55743970` | 2026-12-30T12:14:35.375Z | `non_decision_general_reminder` — 一般性提醒，无具体待裁决项 | — |
| `ev-mya54744-72b8b1` | `task-mya2iy8n-55743970` | 2026-12-30T12:57:45.221Z | `question_answered_by_owner` — 疑问由 Owner 解释，未产生用户裁决 | — |
| `ev-mya58k2h-090802` | `task-mya2iy8n-55743970` | 2026-12-30T13:01:08.634Z | `superseded_by_followup_ruling` — 同一需求方向由后续更明确裁决覆盖 | — |
| `ev-mya5ebpn-e60978` | `task-mya2iy8n-55743970` | 2026-12-30T13:05:37.740Z | `question_or_bug_report_no_ruling` — 提问或缺陷报告，未形成独立用户裁决 | — |
