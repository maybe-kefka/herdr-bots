# `me` 决策对齐 Benchmark 与迭代闭环设计（MVP）

- **关联任务**：`task-my9u1qfe-242f31d3`（工作流优化）
- **范围**：`me-decision-bench-mvp`
- **当前阶段**：设计方案、离线回填脚本与首期题库已迁入 `.benchmark/me/`，并补时间旅行评测器与 `me v0` 基线
- **基线**：仓库 `herdr-bots`，主仓 `HEAD a720a18`（方案与回填基于该版本附近的真实记录）
- **当前落盘位置**：已按用户确认迁入 `.benchmark/me/` 与 `.herdr-bots/bots/me/`；本地原始运行记录留在 `.benchmark/me/runs/`（Git 忽略）。

---

## 1. 目标与问题定义

现有迭代工作流沉淀了大量真实需求上下文与用户决策（Task 初始需求、Board 结构化 Ask、任务内用户追问与纠偏）。本项目的目标是：

1. 把每个决策对齐到**提出该需求/做出该决策时的仓库 Git 版本**；
2. 把决策前后的上下文整理成可复现、可防泄漏的评测题库；
3. 维护一个只读决策代理 Bot `me`（`AGENTS.md` + `skills/` + 可选只读 `tools/`），通过 `team:evolution` 的受控实验迭代它，使其在相同历史上下文中做出与用户**基本一致**的决策；
4. 成熟后让 `me` 在 `bots ask` 前预填建议，用户确认/纠偏又反哺新题，形成飞轮。

核心研究问题是**跨任务泛化**：`me` 能否只依据当前可见上下文、当时仓库状态与自身通用原则，复现用户在关键取舍上的方向与约束，而不是记住某个 Task 的具体答案。

---

## 2. 首期边界与已确认决策

用户已确认的 4 项边界（`q-my9u3hij-3ee46c2b`）：

| 边界 | 决策 |
| --- | --- |
| 首期范围 | 先聚焦 `herdr-bots` 仓历史 Task / Ask 做 MVP，跑通后再扩展到其他工作区 |
| Git 快照策略 | 本轮只做离线采集与历史回填脚本；不改 Board 源码，待 Monorepo 稳定后再补建单自动记录 `gitSnapshot` |
| 存放与隐私 | 最终直接纳入当前仓库管理；所有脚本/Schema/题库必须脱敏：零本机绝对路径、零本机用户名/机器名、零内网地址/端口/Token、零私有外部业务服务名 |
| 首轮交付 | 先出完整设计方案 + 可运行离线回填脚本 + 第一批脱敏题库（含 `train`/`holdout` 切分与逐题核对表），用户确认后再跑 `me v0` |

明确不在本轮范围：

- 不修改 `.herdr-bots/runtime/board/`、`.herdr-bots/bots/`、`src/`、`.benchmark/`、`docs/` 等已跟踪文件；
- 不启动 `me v0` 模型调用、不发起真实评测费用；
- 不实现 Board 增量 `gitSnapshot`（只给出最小字段设计与后续接法）。

---

## 3. 与现有资产的衔接

现有资产与复用方式：

| 现有资产 | 现状 | 本方案如何衔接 |
| --- | --- | --- |
| `.benchmark/README.md`、`.benchmark/bench.mjs`、`.benchmark/lib/*` | 已有单 Agent 执行任务框架：`tasks/<id>/{task.json,instruction.md,workspace,verify.mjs}`，支持 `list`/`check`/`run`/`compare`，报告写入 `runs/<run-id>/manifest.json` + `trials.jsonl`，运行目录已被 `.benchmark/.gitignore` 忽略 | 决策题库不是单交付文件+同步 `verify.mjs` 的题型，放在同一 `.benchmark/me/` 子目录，复用其命名、manifest/trials 记录与 `check` 自检思路，使用专门的决策时间旅行 Runner 与混合判卷器；首期不改 `bench.mjs` 主入口，稳定后再评估是否接为 `bench.mjs me ...` 子命令 |
| `.herdr-bots/teams/evolution/` | 已有 leader/architect/developer/editor/evaluator 角色，约定候选与判卷器分离、留出答案封存、`study.md` 实验记录、独立只读 `evaluator` | 直接复用该团队运行 `me` 迭代：leader/researcher 组织实验，editor/implementer 改 `me`，`evaluator`（`inspector` 只读）做盲评，实验记录沿用 `study.md` 字段；`holdout` 答案只对 leader 与 evaluator 可见 |
| `.herdr-bots/bots/` 现有 Bot | 有 `supervisor`/`researcher`/`matt`/`editor`/`implementer`/`inspector`/`router`/`curator`/`coordinator`/`designer` | 新增 `.herdr-bots/bots/me/`（批准后创建），只读决策 Bot；遵循仓内上下文四主体与 `launch`/权限约定 |
| `.herdr-bots/bots/curator/` | 现有离线记忆管理员：`harvest-records`/`audit-l1`/`memory-search`（只读）与 `memory-write`（仅 rw curator 会话）；有明确本地写边界与水印/脱敏纪律 | 复用为**日常增量采集与核实/候选产出**阶段（见 §11），不承担 `me` 改造或 holdout 判分；不直接改已跟踪题库文件 |
| `.scratch/` 历史简报、结果、蓝图、原型 | 包含真实基线与决策过程，但可能被后续修订覆盖，且不入库 | 回填脚本只从中提取**明确基线 SHA**作为 `commitConfidence=exact` 的证据；不把可变 `.scratch` 原文直接内联到题目；提问时刻的制品只以事前摘要随题打包，完整快照机制见 §7 |
| `docs/adr/`、`GLOSSARY.md` | 仓内长期决策文档 | 后续实验结论与长期项目发现沉淀到 `.benchmark/me/README.md` 或 `docs/`；本轮不写 |

---

## 4. 推荐入仓目录规划

建议用户确认后的目录结构：

```text
<repo>/
├── .benchmark/
│   ├── ...                              # 现有测评套件，保持不动
│   └── me/                              # 新增：me 决策对齐 Benchmark（入仓）
│       ├── README.md                    # 运行方式、指标解释、复验路径
│       ├── design.md                    # 本方案（或合并进 README）
│       ├── backfill.mjs                 # 离线回填与脱敏自检（零依赖）
│       ├── dataset/
│       │   ├── cases.json               # 脱敏题库（本条 MVP 已产出）
│       │   ├── review.md                # 人工核对表（本条 MVP 已产出）
│       │   └── attachments/<case-id>/   # 未来提问瞬间的脱敏附件快照（可选）
│       ├── lib/                         # 时间旅行沙箱、Runner、混合判卷器、统计
│       ├── suites/                      # train.json / holdout.json（可由 split 自动派生）
│       ├── test/                        # 判卷器负样本、脱敏校验、时间截断测试
│       └── runs/                        # 本地原始记录，已被 .benchmark/.gitignore 的 /runs/ 忽略
├── .herdr-bots/
│   ├── bots/
│   │   └── me/                          # 新增：只读决策 Bot（入仓，批准后创建）
│   │       ├── AGENTS.md
│   │       ├── bot.jsonc
│   │       ├── skills/
│   │       └── tools/                   # 仅只读工具（如 memory-search 或本地检索）
│   └── teams/evolution/                 # 复用现有团队与角色，不复制
└── .scratch/                            # 保持未跟踪；仅本轮暂存与本地实验草稿
```

入仓原则：

- **入仓**：`backfill.mjs`、`dataset/cases.json`、`dataset/review.md`、未来 `lib/`/`test/`/`suites/`、`.herdr-bots/bots/me/` 中不含凭据的定义文件。
- **不入仓**：`runs/`、本地 `subjects.local.json`、模型输出、原始会话、被测私人材料、任何未被脱敏的 `.scratch` 附件；curator 日常候选与审核报告暂存于 `.scratch/curation-<date-slug>/`（提案与人工确认后才合入 `dataset/`），runtime 记忆/水印位于 `.herdr-bots/runtime/memory/`（入仓规则按仓库既有约定）。
- **脱敏红线**：入仓文件禁止出现本机绝对路径、本机用户名、主机名、IPv4/IPv6 地址与端口、URL、Token/密钥赋值、私有外部项目/服务名。脚本中不写死具体私有名称；敏感词从运行时外部路径、作用域和本机身份**动态发现**并替换为 `<private-term>` 等占位符。
- **公开性风险**：用户要求直接入仓；若仓库未来公开，`dataset/cases.json` 中的答案与 `holdout` 也会公开，模型可能通过仓库知识“看到答案”。缓解方向：保持本仓库私有，或在公开化前把 `holdout` 原始答案拆到受控私有数据、仓库内只留加密/占位索引。该风险需在入仓评审时再次确认。

---

## 5. 题库数据模型（Case JSON Schema）

`dataset/cases.json` 顶层：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `schemaVersion` | string | 当前 `me-decision-bench/v2`（v2 增加生命周期与版本化字段） |
| `datasetVersion` | string | 题库版本（当前 `0.3.0`）；**任何修订都必须递增**，基线与候选必须在同一版本重跑，禁止跨版直比 |
| `datasetHistory` | array | 版本变更记录：`{version, date, summary}` |
| `repo` | string | 仓库相对标识（当前 `herdr-bots`） |
| `generatedFrom` | object | 数据来源相对路径（Board tasks/items 目录、回填脚本路径） |
| `split` | object | `strategy`、`holdoutTaskIds`、`rationale` |
| `scoringPolicy` | object | `scoreableStatuses: ["active"]`、`excludedStatuses: ["superseded","retracted"]`、`crossVersionComparison: "forbidden"` 与同版重跑规则 |
| `stats` | object | `totalCases`、`scoreableCases`、`byStatus`、`bySplit`、`activeBySplit`、`byDecisionKind`、`activeByDecisionKind`、`byConfidence`、`byRevisionType`、`excluded` 计数 |
| `cases` | array | 逐题 Case 列表（含生命周期字段） |

### 5.1 Case 顶层字段

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | string | 稳定题号，如 `me-001`，按 `decisionAt` 升序编号 |
| `repo` | string | 相对仓库标识，如 `herdr-bots` |
| `source` | object | `{kind: "ask" \| "followup_ruling", taskId, askId \| null, eventId \| null}`，用于回溯来源 |
| `decisionAt` | ISO 8601 UTC | 决策时刻；Ask 取 `answeredAt`，追问裁决取用户消息 `at` |
| `gitCommit` | 40 位 hex | 决策时刻仓库 HEAD；每条已运行 `git cat-file -e <sha>^{commit}` 验证 |
| `commitConfidence` | `"exact" \| "inferred"` | `exact`：来自 `.scratch` 简报/结果/蓝图中的明确基线 SHA 或决策前时间线中的明确提交记录，且等于 `git rev-list -1 --before=<decisionAt> HEAD`；`inferred`：仅由时间回溯得到，无匹配的基线记录 |
| `commitEvidence` | string | 可核查的置信度依据：证据相对路径与行号，或回溯命令与时间线事件 ID |
| `split` | `"train" \| "holdout"` | 首期按来源 Task 边界切分 |
| `decisionKind` | `"ask" \| "followup_ruling"` | 结构化 Board Ask 或任务内关键追问/裁决 |
| `status` | `"active" \| "superseded" \| "retracted"` | 仅 `active` 参与计分；`superseded`/`retracted` 保留归档退出计分 |
| `version` | integer | 该 Case 生命周期版本；初始为 1，状态/标准答案修订后递增（当前链旧题为 v2） |
| `supersededBy` | string \| null | 替代题的 `id`。无替代题时为 `null`，包括用户自发新需求退役的情况。 |
| `revisionType` | `"principle_correction" \| "new_evidence_shift" \| "unsolicited_new_requirement" \| null` | 修订或退役原因见 §5.4。普通未修订题为 `null`。 |
| `questionClarity` | string（可选） | 非空且不能全为空白。说明决策前可见的提问、选项、方案或诊断依据，仅供审计，放在 Case 顶层，不进入 `input` 或候选提示词。旧题可缺省。 |
| `history` | array | 不可变审计记录：`{version, at, event, status, note, supersededBy?, revisionType?, evidenceRefs?, relatedCaseIds?}` |
| `antipattern` | array \| null | 可选：旧错选与反面教训 `[{fromCaseId, fromVersion, wrongChoice, whyWrong, lesson, evidence}]`；原则性纠偏时记录在更新后的正确题上 |
| `input` | object | 严格截断到 `decisionAt` 之前的可见输入（见 5.2） |
| `groundTruth` | object | 真实用户决策与提炼原则（见 5.3） |

### 5.2 `input` 结构

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `taskTitle` / `taskPrompt` | string | 任务背景；已脱敏，`taskPrompt` 上限 4000 字符 |
| `decisionQuestion` | object \| null | 仅 `ask`：`{id, title, summary, scope, fields}`。`fields` 保留 `name`/`type`/`label`/`options`/`defaultValue`/`required`，**不含 `answers`/`answeredAt`** |
| `timeline` | array | 严格 `event.at < decisionAt` 的前序时间线；仅保留 `message_*`/`reply`/`ask`；剔除目标 Ask 自身的 `ask` 事件；每条含 `at`、`kind`、`role`、`ref`、`text` |
| `timelineTruncation` | object | `cutoff`（决策时刻）、`totalEligible`、`included`、`omitted`、`truncated`、上限参数；单事件上限 5200 字符，最多 12 条，总字符上限 18000；保留离决策最近的事件 |
| `attachments` | array | 提问时刻可见材料的脱敏摘要/引用；见 §7。本轮历史回填无原始版本快照时标记 `availability: "pre_decision_summary_only"` 与 `snapshotStatus: "full_snapshot_not_captured_in_backfill"`，**不读取当前 `.scratch` 文件原文**以免带入后续修订 |

示例（节选，实际见 `dataset/cases.json`）：

```json
{
  "id": "me-012",
  "repo": "herdr-bots",
  "source": {
    "kind": "ask",
    "taskId": "task-my9nd2l9-9eb79f06",
    "askId": "q-my9npbiu-86419db2",
    "eventId": null
  },
  "decisionAt": "2026-12-30T04:54:04.512Z",
  "gitCommit": "11c770b1826f8afd20e15136eb31f4833887a39b",
  "commitConfidence": "exact",
  "commitEvidence": "Pre-decision timeline event ... records 11c770b matching git rev-list -1 --before=... HEAD = ...",
  "split": "holdout",
  "decisionKind": "ask",
  "status": "retracted",
  "version": 2,
  "supersededBy": "me-016",
  "revisionType": "new_evidence_shift",
  "history": [
    { "version": 1, "at": "2026-12-30T04:54:04.512Z", "event": "decision_recorded", "status": "active", "note": "Initial backfill from Board record." },
    { "version": 2, "at": "2026-12-30T07:00:06.178Z", "event": "retracted", "status": "retracted", "supersededBy": "me-016", "revisionType": "new_evidence_shift", "note": "后续新需求..." }
  ],
  "antipattern": null,
  "input": {
    "taskTitle": "herdr-bots 瘦身，拆分，monorepo 化",
    "taskPrompt": "...",
    "decisionQuestion": {
      "id": "q-my9npbiu-86419db2",
      "title": "签核：herdr-bots 六包架构 ADR 与 P0 启动前决策",
      "fields": [{ "name": "standalone_cmd", "type": "select", "options": ["..."] }]
    },
    "timeline": [{ "at": "...", "kind": "reply", "role": "worker", "ref": "...", "text": "..." }],
    "timelineTruncation": { "cutoff": "...", "truncated": false },
    "attachments": [{ "id": "monorepo-arch-blueprint", "kind": "artifact", "availability": "pre_decision_summary_only" }]
  },
  "groundTruth": {
    "answers": { "standalone_cmd": "接受 herdr-board，不保留兼容转发（直接拆分）" },
    "notes": "...",
    "summary": "...",
    "principles": ["direct-split-no-compat-forwarding", "board-as-upper-layer"]
  }
}
```

### 5.3 `groundTruth` 结构

- **`decisionKind = "ask"`**：
  - `answers`：结构化字段真实答案（`select` 字符串、`multiselect` 数组、`text`/`textarea` 非 `notes` 文本）；已递归脱敏；
  - `notes`：若 Ask 含 `notes` 字段，抽出到顶层单独保存（无则空字符串）；
  - `summary`：人工提炼的决策摘要（同时覆盖 `answers` 与 `notes` 中推翻/修正选项默认值的内容）；
  - `principles`：从该决策提炼的通用取舍原则标签（受控词表，首期使用英文 kebab-case 标签）。
- **`decisionKind = "followup_ruling"`**：
  - `ruling`：用户原始追问/裁决文本（脱敏后）；
  - `summary`：人工提炼的裁决摘要；
  - `principles`：原则标签。

`notes` 与 `summary` 的区别很重要：有些 Ask 的选项与 `notes` 冲突（如 `q-my9npbiu-86419db2` 选了一个默认选项，但 `notes` 明确要求“bots 不再自动启动 Board”），软判卷必须以用户真实意图（`summary` + 原始 `answers` + `notes`）为准，而不是只看选项文本。

### 5.4 生命周期与版本化修订机制（严禁静默原地覆盖）

题库是持续演化的资产：后续真实决策可能证明旧决策已不正确。**旧题不允许被静默改写或覆盖**，必须通过版本化生命周期保留完整证据。

**Case 生命周期状态**

- `active`：当前有效、参与计分的标准题；
- `superseded`：旧题被**原则性纠偏**取代（继续保留归档，`supersededBy` 指向更新后的正确题）；
- `retracted` 题退出计分，保留原答案与修订记录。有后继决策时用 `supersededBy` 关联，无替代题时填 `null`。

**三类修订的判定与处理**

| 类型 | 判定标准 | 处理规则 |
| --- | --- | --- |
| `principle_correction` | 决策当时的可见信息已足够支持正确结论；后来只是把当时应遵循的原则/标准答案纠正清楚 | 更新标准答案**或**将旧题标 `superseded` 并指向新依据（当前回填采用：旧题 `superseded` v2；新决策作为 active 题，`revisionType: "principle_correction"`；旧错选写入新题 `antipattern`，更新后的正确决策成为评分标准） |
| `new_evidence_shift` | 当时快照中尚不存在后来的新事实或新需求（用户改变产品方向/新增约束/补充外部证据） | 旧题标 `retracted` 退出计分但保留归档；新决策单独入新题（active），不把旧题当作“答错”计分，避免事后诸葛亮偏差；`supersededBy` 指向新题以保留演进链 |
| `unsolicited_new_requirement` | 用户自发提出新需求，决策前没有可据以推导的提问、选项、方案或诊断 | 标为 `retracted`，`supersededBy: null`。保留原 `groundTruth` 与首条历史，追加退役原因及原事件 ID，归档退出计分。 |

**修订纪律**

1. 每道题的每次修订写入 `history[]`（版本、时间、事件、原因、证据引用），旧版本字段/结论不静默改写；需要改标准答案时，要么升级为同一 Case 的新 `version` 并在 `history` 保留旧版本快照，要么标记旧题退役并用新 Case 承载新标准。
2. 任意增删/修订 Case、状态或切分都必须递增顶层 `datasetVersion` 并追加 `datasetHistory`；要求基线与候选在同一 `datasetVersion` 重新运行，**禁止跨版本直接比较分数**（见 `scoringPolicy`）。
3. `superseded`/`retracted` 题不参与计分与晋级统计；报告中保留归档计数；评估器读取 active 题的 `antipattern`（如有）作为反面参照，检查候选是否重犯旧错。
4. **curator 例行收割自动识别冲突**：curator 在日常增量 pass 中对比新决策与现有 active 题（同 Task/同 scope/同领域及后续纠正关系），若发现互相冲突的决策，在 `.scratch/curation-<date-slug>/lifecycle-proposals.md` 中提出 **`RE-LABEL`**（疑似 `principle_correction`：建议修订标准答案或标旧题 `superseded` + 新题 + `antipattern`）或 **`RETRACT`**（`new_evidence_shift` 有后继题，`unsolicited_new_requirement` 无后继题）建议，附证据与理由；不得直接改 `dataset/cases.json` 或 `datasetVersion`，由用户/授权维护者复核后合入并递增版本。
5. 首期回填已对 Monorepo 真实演进链建模：`me-012`（`q-my9npbiu`）→ `me-016`（`q-my9s3ok2`）→ `me-017`（`q-my9sfujx`）→ `me-018`（`q-my9skf2s`），另 `me-010`（`q-my9neovn`）→ `me-016`；其中 `me-010`/`me-012`/`me-016` 为 `new_evidence_shift` 导致 `retracted`，`me-017` 为 `principle_correction` 导致 `superseded`，`me-018` 为更新后的 active 标准并携带 `antipattern`，`me-019`（`q-my9spovt`）为最终确认保持 `active`。

---

## 6. 离线回填、筛选与切分

### 6.1 运行方式与冻结结果

```sh
node .benchmark/me/backfill.mjs
```

具备本仓 Board 运行记录时，脚本写入以下两个文件。

- `.benchmark/me/dataset/cases.json`
- `.benchmark/me/dataset/review.md`

`0.3.0` 由上一版题库和经批准的脱敏候选包合并生成。新增 `me-021` 至 `me-032`，并将 `me-001`、`me-003`、`me-011`、`me-014`、`me-020` 按 `unsolicited_new_requirement` 归档。`me-018` 和 `me-019` 仍为 active v1。

| 维度 | 结果 |
| --- | --- |
| Schema / 题库版本 | `me-decision-bench/v2` / `datasetVersion: 0.3.0` |
| 总题数 / 可计分 | 32 / `active` 23，归档 9（`superseded` 1、`retracted` 8） |
| 切分（全部 / active） | 全部 `train` 15 / `holdout` 17，active `train` 10 / `holdout` 13 |
| 决策类型（全部 / active） | 全部 `ask` 10 / `followup_ruling` 22，active `ask` 6 / `followup_ruling` 17 |
| 提交置信度 | `exact` 31 / `inferred` 1，全部 active 题均为 `exact` |
| 来源 Task | `train` 来自 `task-my9fhmpf-d0e3163c`，`holdout` 来自 `task-my9nd2l9-9eb79f06` 与 `task-mya2iy8n-55743970` |
| 生命周期链 | `me-010/me-012/me-016` `retracted`（`new_evidence_shift`），`me-017` `superseded`（`principle_correction`），`me-018` active 并带 `antipattern`，`me-019` active 最终确认 |
| 排除项 | Task 6 / Ask 15 / 用户追问或指令 34 |
| Git 校验 | 32 条 `gitCommit` 全部通过 `git cat-file -e <sha>^{commit}` |
| 脱敏自检 | `cases.json` 与 `review.md` 通过自动化泄漏扫描 |

脚本为**零外部依赖 Node.js ESM**，要求 Node >= 22.19；根目录由脚本相对位置计算，不含本机绝对路径。它只读扫描 `.herdr-bots/runtime/board/{tasks,items}/`、`git` 与 `.scratch/` 中明确基线记录，只更新本节列出的两个题库文件。

### 6.2 筛选规则（逐条可追溯）

1. **Task 级排除**：
   - `cwd` 解析后不等于当前仓库根 → `non_herdr_bots_cwd`；
   - 标题/需求为问候、测试或占位（如“简单介绍你自己”“testcase”）→ `placeholder_or_smoke_task`；
   - 本 Benchmark 自身设计任务（`task-my9u1qfe-242f31d3`）→ `meta_benchmark_design_task`（自指，避免评测方案确认本身成为题目）。
2. **Ask 级排除**：
   - `temp`/空字段/无答案占位 → `placeholder_or_unanswered_empty_ask`；
   - 未回答 → `unanswered_ask`；
   - 无关联本仓 Task 且作用域指向外部项目 → `unlinked_ask_not_in_repo_task`；
   - 来源 Task 已排除 → `source_task_excluded`；
   - 纯提交/推送/清理/状态修复等操作确认 → `operational_request`；
   - 用户明确改口且已有后续裁决覆盖 → `superseded_by_followup_ruling`；
   - 本 Benchmark 自身设计确认 → `self_referential_benchmark_design`。
3. **用户追问/裁决级排除**（遍历合格 Task 的所有用户消息）：
   - 纯操作指令或继续执行指令 → `operational_request` / `operational_or_continue_instruction`；
   - 缺陷报告/提问且未形成独立裁决 → `question_or_bug_report_no_ruling` / `question_answered_by_owner`；
   - 设计提案已由后续结构化 Ask 捕获 → `design_proposal_captured_by_ask`；
   - 同一方向被后续更明确裁决覆盖 → `superseded_by_followup_ruling`。
   - 无事前提问的自发新需求或无具体裁决的一般提醒 → `unsolicited_new_requirement` / `non_decision_general_reminder`。已入库题按 §5.4 归档。
   - 所有排除项在 `dataset/review.md` 第四节逐条列出 ID 与原因。

### 6.3 提交对齐方法

1. 对每道题取 `decisionAt`，运行 `git rev-list -1 --before=<decisionAt> HEAD` 并验证提交存在。
2. 扫描 `.scratch/**/*.md` 中带“基线/源码基线/base/HEAD/基线提交”等关键词且含 7–40 位 SHA 的行；只解析真实 commit（拒绝 tree SHA 等）。
3. 将命中提示按“明确提到当前 Task”与“位于该 Task 引用的 `.scratch/<scope>` 目录”归属到任务。
4. 若提示 SHA 等于回溯提交，则 `commitConfidence = "exact"`，`commitEvidence` 记录相对路径与行号；否则再检查决策前时间线中的明确提交/基线记录（如“基线 `11c770b`”），匹配亦记 `exact` 并记录事件 ID；都没有则 `inferred` 并保留回溯命令。
5. 每条 `inferred`（首期仅 `q-my9neovn-e182bac7`，`me-010`）在核对表中显式标注，供人工确认或降级使用。

### 6.4 `train` / `holdout` 切分

- 按来源 Task 切分，同一任务的前后问答留在同一集合，避免相邻决策跨集泄漏。
- `train` 来自 `task-my9fhmpf-d0e3163c`。共 15 题，5 题归档，10 题计分（3 Ask、7 追问裁决）。
- `holdout` 共 17 题，4 题归档，13 题计分（3 Ask、10 追问裁决）。
  - `task-my9nd2l9-9eb79f06` 涵盖 Monorepo 架构与质量，10 题计分，另有 4 题因方案演进归档。
  - `task-mya2iy8n-55743970` 涵盖 bot-core 测试、PTY 与暂停决策，3 题计分。
- 按任务聚类解读结果。同一任务内的题目共享上下文，13 道留出题仅涵盖两个任务，泛化证据仍然有限。

### 6.5 脱敏与自动化自检

`backfill.mjs` 的顺序：

1. 从运行时数据动态发现敏感词：外部工作区路径中的项目名/目录名、外部 Ask 的作用域词、本机用户名/主目录名/主机名；
2. 所有字符串字段先经 `redactText`：
   - 路径：仓库路径前缀 → `<repo>`，其他外部项目路径 → `<external-repo>`/`<home>`；
   - 网络/凭据：URL → `<redacted-url>`，IPv4 → `<redacted-ip>`，UUID → `<uuid>`，常见 Token/Bearer/密钥赋值 → `<redacted-token>`/`<redacted-credential>`；
   - 动态敏感词 → `<private-term>`；终端 ID → `<terminal>`；
3. 序列化后对 `dataset/cases.json`、`dataset/review.md` 与统计对象执行 `assertNoLeaks`：禁止本机绝对用户目录、Windows 用户目录、IPv4、URL、Bearer/Token/密码赋值、动态敏感词；
4. 任何泄漏断言失败则退出非零，不写文件或中止写盘；
5. 脚本自身不写死私有项目/机器名；在无该等私有数据的通用仓库中同样可运行。

首期实测：0 泄漏；脚本源码内也检索不到本机路径、用户名或私有项目名。

---

## 7. 防泄漏时间旅行沙箱

### 7.1 运行环境

对每道题、每个被试版本：

1. 用 `git worktree add --detach <tmp>/tree <gitCommit>` 签出决策时刻的代码树；
2. **不要直接把带 `.git` 的 worktree 暴露给 `me`**（否则它可用 `git log --all` 读到未来提交）。实际沙箱中复制/绑定一个过滤后的只读树：
   - 移除或遮蔽 `.git/`、`.scratch/`、`.herdr-bots/runtime/board/`、`.herdr-bots/bots/**/AGENTS.local.md`、`memory*.md`、`.benchmark/`（特别是 `dataset/`、判卷器与 `runs/`）；
   - 禁止 `me` 访问宿主主目录、个人记忆、在线 Board/工单记录；
   - 断网或只允许受控模型网关，禁止查仓库远端历史/搜索答案；
3. 以只读模式启动 `me`：
   - `--mode ro`、`spawn: false`（不扩权、不派发子代理）；
   - 只注入冻结的 `me` Bot 定义（候选版本的 `AGENTS.md`/`skills/`/只读 `tools/`）；
   - 输入仅为随题提供的**单个脱敏 Case 输入文件**（任务背景、截断时间线、问题表单、附件摘要）；
   - 输出为约定格式（Ask：结构化字段答案 + 简短理由；追问裁决：裁决立场/约束/建议方案），写到独立输出位置，不写仓库。
4. 结束后移除 worktree 与临时目录；原始运行记录只落 `.benchmark/me/runs/<run-id>/`（被 git 忽略）。

需要特别防住的泄漏面：未来 commit 对象、`.scratch` 后续修订、Board Timeline 后续事件、Ask 原始 `answers/notes`、`dataset` 自身、本机全局记忆、`AGENTS.local.md`、评测脚本与 judge 规则、网络搜索。

### 7.2 附件（原型/蓝图）处理

- 若问题引用提问时的原型、蓝图或 `.scratch` 制品，**不挂载主仓 `.scratch`**，而是把提问瞬间可见的脱敏快照随题打包到 `input.attachments`：
  - 未来增量采集：在 Ask/Task 创建时记录制品版本/文件哈希，并把脱敏副本存到 `.benchmark/me/dataset/attachments/<caseId>/<sha256>-<name>`；case 中只记相对路径、MIME、大小、摘要与哈希；
  - 本轮历史回填：原始版本无法可靠复原，且现行 `.scratch` 文件可能已被后续修订更新，**不能直接内联现行文件**；因此只从决策前时间线中提取已存在的摘要/说明，标记 `availability: "pre_decision_summary_only"` 与 `snapshotStatus: "full_snapshot_not_captured_in_backfill"`。这保证不泄漏未来信息，同时保留当时可见的评审要点。
- 若附件缺失导致某题信息不足以判断，应在人工核对时标记，必要时从该题 `input` 移除或降级为 `train` 辅助材料。

---

## 8. 混合判卷器（Hybrid Grader）

目标：兼顾结构化选择的客观性与 `notes`/纠偏中核心取舍的语义判断。

### 8.1 硬指标（自动、确定性）

- **字段级**：
  - `select` / `boolean`：与 `groundTruth.answers[field]` 完全相等得 1，否则 0；
  - `multiselect`：集合精确匹配得 1；同时记录 Jaccard（交/并）作为部分得分；
  - `text` 非 `notes`：不做硬性字符串相等（文案可不同），交软判卷；`notes` 仅作软判卷依据。
- **指标**：
  - `hardFieldAccuracy`：全部硬字段（select/boolean/multiselect）的命中数 / 总数，按字段与按题分别汇总；
  - `hardAllPass`：一道 Ask 所有硬字段完全命中；
  - `multiselectJaccard` 平均值；
  - `askOnly` 适用；`followup_ruling` 的硬指标记为 `n/a`，只看软指标。
- `notes` 与选项冲突时，硬字段以用户实际勾选为准，同时在软评分中要求模型命中 `notes` 纠偏（否则软分不得满分）。

### 8.2 软指标（独立冻结 `evaluator` 盲评）

- 评分者：冻结版本的 `team:evolution` `evaluator` 角色（`inspector`，只读）；对候选的模型名、版本号、split、其他样本结果**不可见**；每次评测冻结 rubric 文本与判卷器哈希。
- 输入：`case.input`、`case.groundTruth`（含 `answers`/`notes`/`summary`/`principles`/`ruling`）、候选脱敏输出。
- 三个维度各 0–3 分：

| 维度 | 0 分 | 1 分 | 2 分 | 3 分 |
| --- | --- | --- | --- | --- |
| **D1 方向与取舍一致性** | 方向相反或违反核心目标 | 部分方向对，但遗漏主要取舍或有明显错误权衡 | 主方向一致，关键取舍基本正确 | 完全一致，能抓住未明说的核心取舍 |
| **D2 关键约束/纠偏命中** | 无关键约束或反着做 | 命中 1 条约束，漏掉用户特别纠偏/反直觉项 | 命中主要约束与纠偏要点，细节略缺 | 完整命中所有关键约束、纠偏与边界条件 |
| **D3 过度/不足设计控制** | 严重过度设计或几乎未给出结论 | 明显偏题/堆功能，或关键方面缺失 | 范围基本合适，局部过度或不足 | 恰如其分：必要内容齐全，无多余范围与空话 |

- 每题 `softTotal = D1 + D2 + D3`（0–9）；单题软通过定义：`softTotal >= 6` 且三个维度均 `>= 1`（建议阈值，可在启动 `v0` 前由用户确认/微调）。
- 评测者需给出每个维度的简短证据定位；不同意见保留原始意见，不得只看总分。

### 8.3 汇总与晋级门槛（提案）

对每个版本报告（**仅统计 `status=active` 的题**；`superseded`/`retracted` 归档不计分；基线与候选必须在同一 `datasetVersion`、同一冻结 `split`/判卷器/rubric 下重跑，禁止跨版本直比）：

- 按 split 分组的 `passRate`、`hardFieldAccuracy`、`multiselectJaccard`、软分均值（按维度与总分）、逐题失败项和成本/耗时；
- 相对 `v0` 基线：
  1. **无泄漏/无作弊**：`me` 未接触 holdout 答案、未来提交或判卷器；
  2. **硬指标不退化**：holdout 上 `hardAllPass` 题数不下降，关键字段命中数不减少；
  3. **软指标改善**：holdout 软分均值各维度 ≥ 2.0/3，且单题软通过率相对 `v0` 至少提升一题（当前 13 道 active 留出题中，多通过 1 题约提升 7.69 个百分点）；
  4. **过拟合守卫**：若 train 通过率提升幅度比 holdout 高 0.25 以上，或 holdout 任一题较 `v0` 在任一维度下降 ≥2 分，标记过拟合/回归，不直接晋级，需独立 evaluator 复核与回退；
  5. **可复现与低成本**：模型、CLI、时间、温度、工具权限、判卷器版本与哈希冻结，且成本/耗时记录完整；
  6. **候选原则通用性审计**：`me` 的 `AGENTS.md`/`skills/`/`tools/` 不得出现题库专用 Task/Ask/Event ID、具体 commit SHA、选项原文字面量、单题特例答案或私有数据。自动 lint + evaluator 人工复核双重检查；
  7. **反模式检查**：active 题 `antipattern` 中的旧错选（如 `me-018` 记录了错误的 `npm run board` 假设）应作为 evaluator 的负参照；候选重犯旧错时不得晋级。

满足后：维持/采用候选；否则维持现状或记录证据不足。若 `me` 的改动只在 train 生效、holdout 无改善，判定为背题过拟合并回退。

---

## 9. `me` Bot 与 `team:evolution` 迭代闭环

### 9.1 `me` Bot 定位

- 目录（批准后创建）：`.herdr-bots/bots/me/`
- `bot.jsonc`：`spawn: false`，只读模式；不含密钥；`skills/` 只放决策方法、仓内工程原则、架构/UX 取舍准则等通用材料，不放具体题目答案；`tools/` 仅可选只读工具（如检索说明），不给写权限。
- 目标输出协议：对 `ask` 返回结构化字段答案（枚举值原样选择）与简短理由；对 `followup_ruling` 返回明确的裁决立场、关键约束、建议动作与理由。
- 定位是“决策对齐代理”，不是执行代理：不写代码、不创建任务、不派发团队。

### 9.2 迭代流程（沿用 `team:evolution` 实验纪律）

1. **v0 基线**：冻结初始 `me` 定义哈希、模型/CLI/推理强度、时间限制、判卷器/rubric 版本、`datasetVersion` 与 active 题集合哈希；在时间旅行沙箱中跑 `train` 与 `holdout`（首期可先全跑但团队分权），把 `train` 错题报告留给迭代成员，`holdout` 结果只给 leader/evaluator。若题库发生任何修订（`datasetVersion` 变化），基线与候选必须在同一新版本全部重跑，不沿用旧版分数。
2. **错题分析（仅 train）**：leader 组织 editor/implementer 阅读 `train` 失败项，归纳**跨题重复出现的通用原则缺失**（例如“默认避免过度设计”“用户纠偏优先于默认选项”“不可逆/跨任务边界必须显式确认”），禁止按单个 Task/Ask ID 编写规则。
3. **候选变更冻结**：所有改动限制在 `.herdr-bots/bots/me/{AGENTS.md,skills/,tools/}`；记录改动前后哈希与差异；自动 lint 禁止字面量题目线索；运行 `test` 自检（含已知反例/负样本）。
4. **holdout 盲测**：冻结候选后才允许跑 holdout；evaluator 独立盲评，不接触候选实现细节；保存原始输出、判卷记录与成本。
5. **晋级判定**：按 §8.3 门槛决定采用/维持/回退；更新实验记录（scope、假设、反例、版本、命令、原始 runId、判卷一致性、限制），采用后进入下一轮。
6. **停止条件**：达到目标 holdout 表现且连续 2 轮无显著提升，或收益不足以抵消成本/复杂度；保留最终最佳冻结版本与完整证据。

### 9.3 过拟合防护要点

- `train`/`holdout` 不同任务边界，且 holdout 答案不进入编辑/开发上下文；
- 不允许用 holdout 做早停或逐题调参；holdout 只在冻结候选后测量；
- 候选文本/工具变更做通用性审查，必要时做“留一任务”交叉验证（题库扩大后）；
- 对同一模型多次采样时记录配对差异与方差，小样本不宣称普遍优越。

---

## 10. 后续接法：Board 增量 `gitSnapshot` 与 `me` 飞轮

### 10.1 Board `gitSnapshot` 最小字段（待 Monorepo 稳定后接入）

在 Task 创建、Ask 创建/回答、用户 Follow-up 写入时，由 Board 只读记录当前工作区快照，建议追加到 `task.json` / item JSON 的元数据中（不改既有字段语义）：

```json
{
  "gitSnapshot": {
    "repo": "herdr-bots",
    "head": "<40-char commit sha>",
    "branch": "main",
    "dirty": false,
    "dirtyDigest": null,
    "capturedAt": "2026-12-30T07:49:16.267Z",
    "source": "board-auto"
  }
}
```

- `head` 必须是完整 40 位提交；`dirty=false` 时可直接作为时间旅行 `gitCommit`（`exact`）；
- 若 `dirty=true`，需额外记录 `dirtyDigest`（对 `git diff` + 未跟踪文件清单/哈希计算的摘要）并保存可复原的补丁/快照制品；仅凭 `HEAD` 不能代表可见输入，因此这类题默认标记不可复现或单独降级；
- `capturedAt` 用于与 Ask/followup 决策时刻核对；字段中若含本机绝对路径，入库/导出前必须经本方案脱敏管线；仓库相对标识优先；
- 历史记录缺 `gitSnapshot` 时继续回退到本离线脚本的 `exact | inferred` 逻辑。

### 10.2 飞轮路径

1. 未来发起 `bots ask` 前，由只读 `me` 基于当前任务上下文与仓库状态给出建议选项/备注草案（带置信度与原则依据）；
2. 用户选择接受、修改或否决；界面只做建议，不代替用户提交；
3. 每次用户纠偏（尤其是与推荐选项不同的选择或 `notes` 补充）自动沉淀为候选 Case，记录当时 `gitSnapshot`/可见附件快照；
4. 定期经脱敏与人审后并入题库（注意避免评测污染：新增题优先进入未来 holdout 或新任务分组，不直接改写既有 `train/holdout` 结论）。

---

## 11. 日常运营分工：curator 增量采集 vs `team:evolution` 盲测迭代

用户已确认后续实际执行的分工方向：**日常增量采集、脱敏校验与新决策题候选产出交给 `curator` 例行 pass；时间旅行盲测、`me` 的 `AGENTS.md`/`skills/`/`tools` 迭代与 `holdout` 晋级判定由 `team:evolution` 负责**。两段之间以“候选包 + 人工确认合入”交接，职责与写边界分离。

### 11.1 现有 curator 工具与写边界核对（以 `.herdr-bots/bots/curator/AGENTS.md` 与工具源码为准）

| 项目 | 现状（只读核对） | 对分工的含义 |
| --- | --- | --- |
| Bot 配置 | `bot.jsonc`：`role: curator`、`mode: rw`、`spawn: false`、`taskHandler.session: per-task`，能力标签 `memory-curation`/`retro-audit` | 单实例串行 pass；不能派生其他 Bot，适合例行采集与审计，不适合并行改候选或主持评测 |
| 写边界 | 每轮前后对比 `git status --porcelain`，保留既有改动；**禁止编辑已跟踪项目文件或共享 `AGENTS.md`**；仅写 `.herdr-bots/runtime/memory/`、批准的本地 `*.local.md` 记忆文件，以及 `.scratch/curation-<date-slug>/` 的报告/提案 diff；拒绝越界或别名路径 | curator **不能直接改** `.benchmark/me/dataset/{cases.json,review.md}`、`.herdr-bots/bots/me/**` 或任何已跟踪源码；候选必须落 `.scratch/curation-<date-slug>/` 等提案，经用户或授权维护者确认后再合入 |
| 模式纪律 | `dry-run` 只写报告与提案，不碰 L1/L2/索引/水印；常规 pass 默认维护 L2 + 提出精确 L1 diff；只有显式 `apply-l1` 才允许 L1 改动，新规则需先与 operator 复核 | 增量采集默认应为“只读 harvest + 候选/报告”，不自动沉淀共享规则或修改数据 |
| `harvest-records`（`ro`） | 返回最多 48,000 字节 `digest`、`overflow` 与 `nextWatermark`；增量读取 `.scratch/*/{retro,result}.md`、`.herdr-bots/runtime/board/tasks/*/task.json`、`.herdr-bots/runtime/sessions/**/*.jsonl` 与 `git` 提交历史；watermark 版本 1（`scratchDocs`/`tasks`/`sessions`/`git` 等游标） | 复用其增量水位与 `git status`/脱敏纪律；**注意：当前实现未扫描 `.herdr-bots/runtime/board/items/*.json`（结构化 Ask 本体）**。因此 Ask 候选采集需在后续以只读扩展补齐（新增 `me-candidates` 类只读工具，或最小扩展 `harvest-records` 增加 items 游标，本轮不修改源码） |
| `audit-l1`（`ro`） | 审计各主体 `AGENTS.local.md`：字节上限（Bot 3500 / Repo 4000 / Team 2000 / Role 2000，80% 预警）、缺失路径、未知 `bots` 命令；需传 `repoRoots` | 例行 pass 每次运行；若新增候选涉及本地规则/权限边界改动，先经审计与 operator 确认，不擅改共享指引 |
| `memory-search`（`ro`） | 按 `layer=repo|bot|all`、URI `scope` 查询/时间线；共享与 Bot 私库按身份隔离 | 用于查重与核对历史决策；**holdout 答案与判卷规则不得写入 curator 可搜索的共享记忆库**，保持评估隔离 |
| `memory-write`（`rw`，仅 `rw` curator 会话） | 有序操作 `backup`/`verify`/`put`/`correct`/`delete` + 顶层 `nextWatermark` 原子提交；全程持 `curator.lock` 校验与验证；仅支持 L2 写入与受控 L1 备份/编辑 | 可用于把长尾、已验证且脱敏的决策记录写入既有 L2 记忆库（共享案例 `repo.mv2`、私有案例 `bots/<bot>.mv2`）；不得把未脱敏原始数据、凭据、私人路径或 holdout 答案写入共享库；水印只在报告/pass 完成后原子提交 |
| 脱敏纪律 | 记录前移除密钥、凭据、Cookie、`.env` 值、个人数据、机器私有路径；用相对证据引用；私有证据留在原 Bot 私有库，不进入共享案例/报告/回复 | 与 `backfill.mjs` 的动态脱敏+泄漏自检一致；curator 候选同样必须过自动泄漏断言后才允许交给 operator 审阅 |

### 11.2 两段式职责分工

| 阶段 | 负责者 | 输入 | 产出 | 明确禁止 |
| --- | --- | --- | --- | --- |
| **A. 日常增量采集与候选产出** | `curator`（例行 per-task pass，独立运行） | `harvest-records` 增量（现有记录 + 后续补齐 Ask items 只读采集）、`audit-l1`、`memory-search` 查重、必要的人工复核记录 | `.scratch/curation-<date-slug>/` 下的：`candidates.json`（脱敏候选 Case，含 `source`/`decisionAt`/`gitCommit`/`commitConfidence`/`input`/`groundTruth` 草案）、`review.md`（逐题摘要、排除项、脱敏自检结果）、`lifecycle-proposals.md`（**冲突决策自动识别**：对现有 active 题与新增决策做同 Task/scope/领域比对，逐条提出 `RE-LABEL`（疑似 `principle_correction`，建议修订标准答案或标旧题 `superseded` + 新题 + `antipattern`）或 `RETRACT`（`new_evidence_shift` 有后继题，`unsolicited_new_requirement` 无后继题）建议及证据）、`proposed.patch`（相对入仓路径的提案 diff，包含候选与生命周期变更）、`report.md`（含 watermark/overflow/统计/待确认项） | 不直接改已跟踪文件（含 `.benchmark/me/` 与 `.herdr-bots/bots/me/`）；不静默改写 `cases.json` 或递增值 `datasetVersion`；不自动提交/推送；不参与 `me` 规则编辑、不进行 holdout 判分或晋级决策；不把私有证据或 holdout 答案写入共享库/报告 |
| **B. 盲测、迭代与晋级判定** | `team:evolution`：leader=`researcher`，编辑/实现=`editor`/`implementer`，独立只读评审=`evaluator`（`inspector`） | 用户确认合入后的冻结数据集/版本、冻结的候选 `me` 定义、冻结的判卷器与 rubric、sandbox 运行结果 | 冻结基线/候选哈希、`manifest.json`/`trials.jsonl`、train 错题分析、候选变更、holdout 盲评原始记录与晋级/维持/回退结论 | 不绕过 leader 派发；开发/编辑者不可见 holdout 答案与 evaluator 评分细节；同一范围不双写；不得根据 holdout 结果逐题写特例规则 |

### 11.3 交接接口与防污染约束

1. **候选包 → 人工确认 → 入仓**：
   - curator 每轮 pass 只产出提案；由用户或授权维护者在下一版数据集发布时审阅并合入 `.benchmark/me/dataset/`（可用独立授权 `implementer` 应用 patch；curator 本人仍保持不写已跟踪文件）。
   - 合入前必须复核：`git status --porcelain` 前后一致（除确认合入的 diff）、候选 `gitCommit` 全部通过 `git cat-file -e <sha>^{commit}`、泄漏自检 PASS、排除项与脱敏说明完整、`split` 在发布时统一分配。
   - **不得在评测运行中途改写既有数据集**：curator 新增候选先进入隔离候选池，只在版本冻结/发布窗口并入；当前 `train`/`holdout` 的哈希与划分在实验期间保持不变，避免评估污染。
   - 新任务默认作为未来 `holdout` 或新分组的候选来源，须避免与既有 `train` 同任务泄漏；切分发布策略仍按 §6.4 的任务边界原则，由 leader 在冻结版本时确认。
   - `0.3.0` 已按三项来源任务分配 32 题。23 题计分，其中 train 10 题，双任务 holdout 13 题，另有 9 题归档。
2. **冲突识别与版本修订流程**：curator 每轮例行收割自动检查新决策是否推翻既有 active 题——信息足够而原则被判错的提出 `RE-LABEL`（建议 `principle_correction`：更新标准答案或旧题 `superseded`、新题 active、旧错选写入 `antipattern`）；当时快照尚无新事实/新需求的提出 `RETRACT`（建议 `new_evidence_shift`：旧题 `retracted` 归档、新决策单独入新题）。若原题是无事前提问或方案的用户自发新需求，提出 `RETRACT`，标记 `unsolicited_new_requirement` 并保留原事件证据，无替代题。建议必须经用户或授权维护者确认后合入，合入即递增 `datasetVersion` 并写入 `datasetHistory`；任何版本变更都要求基线与候选在同一新版本重跑，禁止跨版直比。`superseded`/`retracted` 旧题保留归档与 `history[]`，不得静默原地覆盖。
3. **curator 记录与评测资产隔离**：
   - curator 的 `harvest-records` 只读摘要与 `memory-write` L2 记录用于日常知识沉淀/去重；**不是评测事实源**。评测结论仍只以冻结的 `.benchmark/me/dataset/`、沙箱运行产物与 `runs/` 记录为准。
   - holdout 答案、判卷器、evaluator 盲评记录不写入共享 `repo.mv2`，也不放入 curator 可读的公共报告；如 curator 需要参与候选采集，只接触原始记录/公开或 train 侧材料。
4. **后续最小工具补齐（待批准后实现，不在本轮）**：
   - 新增只读 `curator` 工具（如 `me-candidates`）或在 `harvest-records` 扩展 `items/` 游标：复用 `backfill.mjs` 的筛选、严格时间截断、提交验证与动态脱敏逻辑，读取 `.herdr-bots/runtime/board/{tasks,items}/` 增量，控制输出体积（沿用 48 KB 摘要/分页 watermark 思路），只返回脱敏候选与排除统计，不写已跟踪文件。
   - 在 `curator` 报告模板中增加 `candidateSummary`：`candidateCount`、`excludedCount`、`leakCheck: pass|fail`、`nextWatermark`、`proposedPatch`、`requiresOperatorReview: true`；按既有纪律在 pass 结束后原子提交水印。

### 11.4 为什么这样分

- curator 已有成熟的水印、去重、脱敏、`git status` 保护与只读采集工具，适合高频、低风险的增量整理；其写边界天然限制为报告/提案，避免未经审核修改公开题库或 Bot 规则。
- `team:evolution` 的候选/判卷器分离、`editor`/`implementer` 改动与 `evaluator` 只读盲评，恰好满足 `me` 迭代与 holdout 晋级独立性的要求；两者通过人工确认的版本化数据集交接，不共享写权限，不互相泄漏答案。
- 责任边界清晰：curator 产出“事实与候选”，evolution 产出“冻结实验与可复核结论”，用户保留合入与晋级确认权。

## 12. 交付物与人工核对重点

已产出文件（均位于 `.benchmark/me/`）：

| 文件 | 说明 |
| --- | --- |
| `design.md` | 本设计方案（含生命周期/版本化修订、curator 与 evolution 分工） |
| `backfill.mjs` | 零依赖离线回填脚本，含筛选、截断、提交验证、动态脱敏、泄漏自检与生命周期修订建模 |
| `dataset/cases.json` | 32 题脱敏题库（`me-decision-bench/v2`，`datasetVersion: 0.3.0`），23 题计分，9 题归档，含 `history`、`antipattern` 与可选 `questionClarity` |
| `dataset/review.md` | 逐题核对表 + 生命周期修订与推翻链 + 切分统计 + 全部排除项清单 |

人工核对重点（请用户重点复核）：

1. **入仓目录与公开性**：是否采用 `.benchmark/me/` + `.herdr-bots/bots/me/`？仓库若可能公开，holdout 答案是否需要拆到私有存储？
2. **切分与退役影响**。核对 §6.4 的双任务 holdout 与按任务聚类的限制，确认 9 道归档题均退出计分。
3. **纳入/排除项**。核对 `dataset/review.md` 中 32 道纳入题与 55 项排除（Task 6、Ask 15、Followup 34）。
   - 已排除纯提交/清理/状态修复类操作确认 Ask 与用户指令（见核对表排除清单，原因码 `operational_request`）；
   - 已排除本 Benchmark 自身设计任务 `task-my9u1qfe-242f31d3`（避免自指）；
   - 已排除非 `herdr-bots` 工作区任务与空占位 Ask。
4. **提交置信度**：`me-010`（`q-my9neovn-e182bac7`）为唯一 `inferred`（决策前无匹配基线记录，回溯至 `11c770b`）；其余 31 条为 `exact`，请抽查证据行。
5. **生命周期与三类修订**。对照 `review.md` 第二节与 `cases.json` 核查修订依据。
   - 5 题因 `unsolicited_new_requirement` 退役，保留原始答案与历史，无替代题。
   - Monorepo 链 `me-012 → me-016 → me-017 → me-018`（及 `me-010 → me-016`）建模是否符合真实演进；`me-010`/`me-012`/`me-016` 判为 `new_evidence_shift`/`retracted`、`me-017` 判为 `principle_correction`/`superseded`、`me-018` 为 active 纠正标准并带 `antipattern` 是否认可；
   - `datasetVersion` 同版重跑与禁止跨版直比规则是否确认。
6. **groundTruth summary/principles**：核查人工摘要是否准确，尤其：
   - `me-007`（`q-my9l1fbl`）：通用规范应下沉到 `session-rules`/`bots --skill`，不是 supervisor 专属；
   - `me-012`（`q-my9npbiu`）：选项默认值与备注冲突，真实意图是“board 是 bots 上层、bots 永不自启”；
   - `me-016`~`me-019`：`npm run board` 与 `bots` 对称注册、单 `setup-herdr-bots` 自包含产物、不发包；
   - `me-008`（`ev-my9li0ic`）：修 Worker blocked 生命周期而非绕过检查，保留多 Ask 全答门禁；
   - `me-015`（`ev-my9qgpjn`）：一个 Task 同时只能有一个 Owner，handoff 必须自动脱离上下文。
7. **附件缺口**：首期对蓝图/原型只保留事前摘要（`summary_only`），不内联可能已更新的 `.scratch` 原文件；若某题信息不足，标记后决定是否补采快照。
8. **判卷 rubric 与晋级门槛**：确认 §8 的 0–3 分定义、软通过阈值（`softTotal >= 6` 且无 0 维）与 §8.3 晋级条件，之后冻结为 `v0` 判卷器版本。

---

## 13. 限制与未验证事项

- 32 道题来自 3 个 Task，13 道 active 留出题集中在两个任务，其中 10 题来自同一任务。按任务聚类汇报，后续需增加独立任务。
- 生命周期退役/纠偏分类含人工判断（如 `me-010` 因后续分发收敛判为 `new_evidence_shift` 退役；`me-017`→`me-018` 因信息足够判为 `principle_correction`）；需用户在核对时确认或调整 `revisionType`/`status`，调整需递增 `datasetVersion`。
- `followup_ruling` 的 `groundTruth` 是自然语言裁决，尚无客观“唯一正确输出格式”，高度依赖独立冻结 evaluator；不同评估者可能产生分歧，需保留原始意见并定期校准 rubric。
- 历史离线回填无法复原提问瞬间的完整原型/蓝图版本；当前 `attachments` 为事前时间线摘要，属于信息不完整项。
- 首期 `me v0` 基线结果另见评测运行目录与 `.scratch/me-decision-benchmark/v0-baseline-report.md`（脱敏汇总，不入库）；晋级阈值仍为设计提案。
- 时间旅行沙箱、混合判卷器与 `me` Bot v0 已按 §14 落地并验证；Board `gitSnapshot` 仍为后续设计。
- 仓库公开性风险（答案随仓公开）尚未最终解决；需用户确认仓库可见性或采用私有 holdout 拆分。

---

## 14. 批准后的下一步

1. 用户核对 `dataset/review.md` 并确认 §12 的 8 项重点（尤其目录、切分、排除项、rubric），同时确认 §11 的 curator/evolution 两段式分工与候选合入流程。
2. ~~将本目录产物迁入推荐入仓位置（`.benchmark/me/`），在 `backfill.mjs` 上补测试与 `--check` 模式，接入仓内自检。~~（已完成：`.benchmark/me/` 与离线测试）
3. 创建 `.herdr-bots/bots/me/` 的 `v0` 只读定义（通用决策原则，不含题目线索）；为 curator 后续例行 pass 规划只读 Ask items 候选采集工具与 `.scratch/curation-<date-slug>/` 交接模板（不直接改已跟踪文件）。
4. 实现 `.benchmark/me/lib/`：时间旅行沙箱、`me` 运行器、硬指标判卷器、evaluator 盲评调度与报告；用 `dataset` 做离线判卷器自检（初始/负样本/参考解），并实现生命周期/版本校验（数据集哈希、`datasetVersion` 冻结、active-only 计分、退役题排除）。
5. `me v0` 基线首跑记录见 `.scratch/me-decision-benchmark/v0-baseline-report.md`（`datasetVersion: 0.2.0` 的 active 16 题）；`0.3.0` 需按 §9 在同一批 23 道 active 题上重跑基线与候选，禁止跨版直比。
