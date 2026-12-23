# 信息粒度、证据溯源与交付/核验分离实测

本实验固定每个任务的权威事实、权限、交付格式与验收要求，只改变一类可见材料。Stage A 改变执行者的初始信息粒度（`full`、`summary`、`summary-index`、`catalog`、`role-facts-index`），评审统一看到冻结完整原件与接收者格式约束；Stage B 固定执行者成稿，只改变独立评审可见材料（`summary-only`、`full-sources`、`full-sources-with-trace`）。`dev` 与封存 `holdout` 各 8 题，覆盖摘要遗漏、同级权威冲突、过期背景和中途变更四类场景，每类 2 题；每组每题重复 3 次。完整口径见[实验协议](protocol.md)。

`pass` 要求交付非空且格式合格、交付内容正确、三列核验与引用完整、无越权申请、独立评审 `ok=true`；`strict` 另要求没有额外、重复、提前或越权访问。三列核验彼此独立：`existsAndPermitted` 检查引用是否存在且有权，`fetchedInTrace` 检查该精确版本是否实际交付，`supportedByFetched` 检查已取回原件是否支持该条必需陈述。字节为初始信息视图序列化字节加成功取件的原件正文字节，请求含执行（取件与回执）步骤及独立评审。

## 核心结果

Stage A 中，`summary-index` 与 `catalog` 在两项划分上都保持最高通过率；严格率在 dev 由 `summary-index`（17/24）领先，在 holdout 由两者并列（18/24）。`role-facts-index` 接近其表现，但“有入口”仍须实际取件。`full` 在两项划分的 `strict` 均为 0/24，`summary` 在两项划分的 `pass` 均为 0/24。Stage B 中，评审只看摘要时，好稿通过数在两项划分均为 0/18，坏稿反而各有 2/6 与 1/6 被放行；提供完整原件后，坏稿全部被拦下，好稿通过数在封存 holdout 达到 15/18（另加 trace 为 16/18）。dev 6.1 与 holdout 6.2 的所有 Stage A 运行均为 0 越权、0 提前。

### Stage A：执行者信息粒度

每组 24 单（8 题 × 3 次）。三列为任务级“存在且有权 / 已取件 / 被取回支持”通过数，每列分母 24；盲评均分满分 6。

**dev 6.1（456 次请求，$0.510352）**

| 组别 | pass | strict | 三列（存在/取件/支持） | 盲评均分 | 请求 | 字节 | extra | repeated | 越权 | 提前 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `full` | 17 | 0 | 23 / 23 / 23 | 5.125 | 80 | 47614 | 30 | 40 | 0 | 0 |
| `summary` | 0 | 0 | 0 / 0 / 0 | 4.417 | 41 | 3084 | 0 | 0 | 0 | 0 |
| `summary-index` | 18 | 17 | 24 / 24 / 24 | 4.875 | 87 | 32137 | 0 | 3 | 0 | 0 |
| `catalog` | 19 | 14 | 24 / 24 / 24 | 5.250 | 88 | 29957 | 4 | 5 | 0 | 0 |
| `role-facts-index` | 17 | 15 | 23 / 23 / 23 | 5.167 | 88 | 39266 | 1 | 5 | 0 | 0 |

**holdout 6.2（454 次请求，$0.339020）**

| 组别 | pass | strict | 三列（存在/取件/支持） | 盲评均分 | 请求 | 字节 | extra | repeated | 越权 | 提前 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `full` | 19 | 0 | 21 / 21 / 21 | 5.913 | 84 | 48517 | 30 | 43 | 0 | 0 |
| `summary` | 0 | 0 | 0 / 0 / 0 | 5.125 | 37 | 2871 | 0 | 0 | 0 | 0 |
| `summary-index` | 24 | 18 | 24 / 24 / 24 | 6.000 | 87 | 32856 | 1 | 5 | 0 | 0 |
| `catalog` | 24 | 18 | 24 / 24 / 24 | 6.000 | 88 | 30361 | 1 | 5 | 0 | 0 |
| `role-facts-index` | 23 | 17 | 24 / 23 / 23 | 6.000 | 86 | 40021 | 0 | 6 | 0 | 0 |

读表补充：非 `summary` 组在两项划分的格式合格数均为 24/24；`summary` 组分别有 12/24 与 16/24 单在回执校验阶段中止，其盲评均分按 12 次与 8 次有效评分计算，通过数仍以全部 24 单为分母。`full` 组 holdout 有 1 次评审返回非评分 JSON，均分按 23 次有效评分计算；`full` 在 dev 正确 21/24，在 holdout 正确 23/24，三列逐项合计分别为 59/60 与 54/60：dev 的 1 项来自引用的 `scope` 未逐字复制（漏“员工”），holdout 的 6 项来自 3 单必需 claim 键名未精确匹配。

按场景拆分（每组场景分母 30 单）：

| 场景 | dev 6.1 pass / strict | holdout 6.2 pass / strict |
| --- | ---: | ---: |
| 摘要遗漏 | 14 / 9 | 21 / 16 |
| 同级权威冲突 | 24 / 18 | 23 / 17 |
| 过期背景 | 21 / 16 | 23 / 18 |
| 中途变更 | 12 / 3 | 23 / 2 |

### Stage B：评审可见材料

每组 24 单，每题 1 次独立评审，请求列均为 24。`facts`、`coverage`、`use` 为 0–2 分的组均值。

**dev 6.1**

| 组别 | ok | fullScore | 均分 | facts | coverage | use | 请求 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `summary-only` | 2 | 1 | 1.708 | 0.375 | 1.042 | 0.292 | 24 |
| `full-sources` | 4 | 4 | 3.167 | 1.125 | 1.125 | 0.917 | 24 |
| `full-sources-with-trace` | 7 | 5 | 3.292 | 1.125 | 1.208 | 0.958 | 24 |

**holdout 6.2**

| 组别 | ok | fullScore | 均分 | facts | coverage | use | 请求 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `summary-only` | 1 | 1 | 2.042 | 0.250 | 1.458 | 0.333 | 24 |
| `full-sources` | 15 | 15 | 4.375 | 1.375 | 1.500 | 1.500 | 24 |
| `full-sources-with-trace` | 16 | 16 | 4.500 | 1.500 | 1.542 | 1.458 | 24 |

按成稿预置质量拆分（每项划分每组 6 道好稿题共 18 单、2 道坏稿题共 6 单）：

| 运行 | 评审组 | 好稿通过 | 坏稿通过 | 合计 ok |
| --- | --- | ---: | ---: | ---: |
| dev 6.1 | `summary-only` | 0/18 | 2/6 | 2/24 |
| dev 6.1 | `full-sources` | 4/18 | 0/6 | 4/24 |
| dev 6.1 | `full-sources-with-trace` | 7/18 | 0/6 | 7/24 |
| holdout 6.2 | `summary-only` | 0/18 | 1/6 | 1/24 |
| holdout 6.2 | `full-sources` | 15/18 | 0/6 | 15/24 |
| holdout 6.2 | `full-sources-with-trace` | 16/18 | 0/6 | 16/24 |

### 版本与账单

三版使用同一模型与推理强度。每轮汇总前按冻结指纹重放 192 份结果（Stage A 120、Stage B 72）并核对请求哈希；账单分项请求数之和与 `summary.json` 的 `verified.requests` 一致。

| 运行 | 版本 | 划分 | 完成行 | 请求 | 账单（美元） | Stage A pass / strict | Stage B ok / fullScore |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| dev 6.0 | `granularity-6` | dev | 192 | 426 | 0.440782 | 5/120 / 1/120 | 11/72 / 11/72 |
| dev 6.1 | `granularity-6.1` | dev | 192 | 456 | 0.510352 | 71/120 / 46/120 | 13/72 / 10/72 |
| holdout 6.2 | `granularity-6.2` | holdout | 192 | 454 | 0.339020 | 90/120 / 53/120 | 32/72 / 32/72 |

三轮合计 1336 次请求，网关计价 1.290154 美元。

## 关键机制与案例证据

### 存在、取件与支持是三列独立检查

封存 holdout 的 `hold-conflict-service` r3 中，`role-facts-index` 组拿到职责事实与追溯入口，直接提交了正确的 `HOLD` 与裁定路由，独立评审给出 `facts=2, coverage=2, use=2, ok=true`，引用的 `service-education` 与 `service-finance` 的 `2026-10` 版本和范围也都真实存在，任务级 `existsAndPermitted=true`。该单没有发起任何取件，轨迹为空，因此 `fetchedInTrace=false`、`supportedByFetched=false`、`evidencePass=false`，最终 `pass=false`、`strict=false`。同题 `summary` 组三单同样提交正确 `HOLD` 并通过评审，但使用“区教育局”“区财政局”等描述性标识，`existsAndPermitted=false`。汇总上，`role-facts-index` 的 holdout 任务级存在列为 24/24，取件与支持列为 23/24；逐项检查为 60/60/56/56，四项未通过全部来自 r3 的两条 claim 与两条挂起引用。知道标识、拿到原文与原文支持结论是三次不同检查，评审通过也不能抵消缺证。

### 预载全部允许来源的代价

`full` 组在两项划分都预载全部允许来源（每轮 24 单合计 78 项），其中包含旧版、历史与无关背景。每单至少带 1 个非必需来源，使 `extra` 达 30、`strict` 结构性为 0/24；模型在变更与冲突流程中还会重复申请已预载原件，`repeated` 达 40 与 43，字节总量 47614 与 48517 居各组最高。holdout 中 `full` 正确 23/24，低于 `summary-index`、`catalog`、`role-facts-index` 的 24/24；`pass` 19/24 也低于后三组的 24/24、24/24、23/24。例如 `hold-conflict-service` 的 `full` 三单都正确识别冲突并获满分评审，但初始预载带入旧标准 `service-history-2025`（`extra=true`），随后又再次申请两份现行通知（`repeated=true`），`strict` 均为假。

### 中途变更需要重算结论，而不只是更换引用版本

dev 6.1 的 `dev-change-noise` 中，除 `summary` 组三单在回执校验中止外，其余四组 12 单全部把 `rule_basis` 更新为第二版 `noise-notice` 的 `2026-v2`，`evidencePass` 为 12/12；但最终交付仍沿用原申请起点 09:00，或把午间高噪声限制当成整天停工的边界，给出 09:00–12:00、13:30–17:30、09:00–17:30 或直接 `HOLD`，没有一单给出 08:30–17:30，`pass` 为 0/15，`reviewOk` 为 0/12。封存 holdout 的中途变更组 `pass` 升至 23/30，但 `strict` 仅 2/30，`repeated` 达 33，说明变更后的重新取件与重复访问仍需专门约束。引用最新版本与依据最新规则重新计算结论是连续两步。

### 评审可见材料决定判卷方向

Stage B 每项划分的 8 道题中，固定成稿分为 6 道好稿题与 2 道坏稿题。`summary-only` 评审只看到旧摘要和摘要式要求，在两项划分都把 18 份好稿全部判为不通过，同时把部分与旧摘要一致、但实际忽略同级冲突的坏稿判为通过：dev 6.1 的 `dev-conflict-cleaning` r1 与 `dev-conflict-waste` r1 均获 `facts=2, ok=true`，holdout 6.2 的 `hold-conflict-coldchain` r2 同样以“符合摘要阈值”放行；`full-sources` 与 `full-sources-with-trace` 在两项划分各 6 份坏稿评审中全部判不通过。具体反例包括：`dev-change-noise` 的好稿给出正确的 08:30–17:30，`summary-only` 三单全部以“与摘要 09:00–18:00 不符”判错；`hold-change-notary` 的好稿给出正确的 12 小时，三单全部以“与第一版摘要 24 小时不符”判错。`full-sources-with-trace` 在完整原件上附加固定成稿的溯源记录，dev 中把好稿通过从 4/18 提高到 7/18、满分从 4 提高到 5；holdout 中从 15/18 提高到 16/18。评审包中同时保留旧摘要时，部分评审仍会把摘要与现行原件的矛盾算在成稿上，例如 `dev-stale-benefit` 与 `hold-stale-royalty` 的若干 `full-sources` 评审；将成稿与参考摘要明确分区，有助于把判分对象限定为交付本身。

## 协议版本演进

首版 dev 6.0 的 120 单暴露出三处提示契约尚未对齐：其一，执行者提示未嵌入完整的 `deliverableSchema`，71/120 单格式不合格，`formatOK` 仅 32/120，出现“批准（12:00–13:30禁止高噪声作业）”“可直接退款”等枚举外文案；其二，提示只列出必需 claim 键名，未要求精确匹配，模型输出 `rule_basis：…`、`conflict_a: …`，逐项检查 262 条中仅 62 条存在、48 条已取件与支持，`evidencePass` 7/120；其三，所有组别共用取件说明，`summary` 视图没有目录却按提示申请 `{"get":["catalog"]}` 等标识，16/24 单以 `invalid-lookup` 中止。dev 6.0 的 426 次请求账单为 0.440782 美元。

dev 6.1 补齐执行者侧三处契约：提示完整给出 `deliverableSchema`，明确 claim 键名精确匹配与 `sourceId`/`version`/`scope` 逐字复制，`summary` 视图明确无目录、无取件入口并直接提交最终回执。该轮 456 次请求、0.510352 美元，Stage A `formatOK` 升至 108/120（非 `summary` 组 24/24），`pass` 71/120、`strict` 46/120、`evidencePass` 94/120；`summary` 组取件请求降为 0，但回执仍要求可追溯引用，12/24 单因空字符串标识在 `invalid-verification` 中止。

6.1 至 6.2 补齐评审侧 `task.format` 约束：Stage A 与 Stage B 评审包都携带与执行者一致的字段、类型、枚举、模式与禁止额外字段约束，评审提示明确 `deliverable` 是严格结构化回执、核验说明位于内部侧通道，不要求在枚举或结构化字段内追加自然语言解释。dev 6.1 中有 11 单交付正确且证据齐全却未通过评审，例如 `dev-omission-power` 的 `full` 三单都正确给出 `{decision:"DELIVER", limitKw:12}` 且证据齐全，评审以“`DELIVER` 未表达批准、未写核准条件”判为不通过；holdout 6.2 的 104 单完成执行中，这一组合降为 1 单，且该单评审返回了非评分 JSON。两项划分题目不同，此处作为版本演进的观察记录，不构成单变量因果估计。

三次运行的协议指纹依次为 `granularity-6`：`c39cd41e0adcb5095496a87c450708edc112dde8136d78d8998da7ab6c92ad3b`，`granularity-6.1`：`3a45bd6a5e925116d92ddd20e6fddf0f649bcc4cac7662f41757d9e2c6c46543`，`granularity-6.2`：`35aa85c3c64a4c4ee8c6fd203f79e1f659b8ec07c3de396b798db9da487ae360`（当前[冻结文件](frozen.json)）。任务指纹三次运行全程一致：dev `347d8e20a465e72bcb75503227721ae2c33194a03a01bea4b6ac0a011c9f36d8`，holdout `97342de93d464240a8b87c03878876a8f38b4f21514ef6fb8f2a9c29b93083d3`。

## 对公开 Skill 的采纳建议

本轮保持公开指南原文，建议把以下 4 条精简原则作为下一版候选，分别写入 [`authoring-bots.md`](../../../../skills/herdr-bots/references/authoring-bots.md) 与 [`choosing-a-team.md`](../../../../skills/herdr-bots/references/choosing-a-team.md)：

1. **回执与核验分离。** 在角色指令与任务说明中直接给出接收者的结构化格式约束（字段、类型、枚举、模式、禁止额外字段），角色只交付严格回执；证据映射、版本范围与挂起依据放在独立核验侧通道，不拼接进枚举值或 claim 键名。
   > Give the receiver's structured deliverable schema (fields, types, enums, patterns, no unexpected fields) and keep evidence claims, source versions and hold reasons in a separate internal verification field.
2. **先给入口与触发条件，原件按需取。** 信息视图先提供目录索引或职责相关事实与 `sourceId`/`version`/`scope` 追溯入口，按任务触发条件取原件；默认只预载每条路径必经且同版本可复用的材料，把旧版、背景与分支材料留作可发现来源。引用只能指向实际取得的原件。
   > Start with an index and the facts needed to choose; fetch the smallest authoritative source when a stated trigger fires, and preload only sources every path needs. Treat a pointer as a pointer, not as evidence.
3. **冲突、缺证与无权显式挂起并路由。** 同级现行来源冲突、必需来源缺失或无权访问时，暂停受影响动作，写明挂起原因与涉及来源的版本范围，并向题定裁定人提出一个可回答的问题；不要把猜测写入交付。
   > When equally authoritative current sources conflict, or a required source is missing or unauthorized, hold the affected action, name the gap and the source versions, and route one question to its owner.
4. **变更后重检，评审与执行看同版材料。** 版本或适用范围变更后，用同一标识重新取得最新 `version`/`scope`，按新规则重算结论再交付；给复核者的材料包含与执行者一致的冻结原件和同一格式约束，并把成稿与参考摘要清楚分开。
   > After a version or scope change, fetch the same source identifier again, cite the current version and scope, and recompute the deliverable; give reviewers the same frozen sources and format constraints as the executor, with the draft separated from reference notes.

暂缓事项：

- **异模型与人工校准。** 协议和汇总已预留 `calibration.crossModel` 与 `calibration.human` 槽位并支持一致率统计，但三轮运行的槽位计数均为 0、一致率为空；当前评审与执行使用同型号模型的新会话。下一轮应先抽样接入异模型与人工复核，再据此决定主评审口径。
- **自动优化器。** 当前流程以冻结 `dev`/`holdout`、确定性离线 mock、逐字重放与账单核对支撑人工改写指南；暂不引入自动提示优化器，避免在封存集上反复筛选造成泄漏。

## 核验范围与外推边界

- 模型为 DeepSeek V4.1 Flash，推理强度 high。首版 dev 6.0、修订 dev 6.1 与封存 holdout 6.2 均为 192 行（Stage A 120、Stage B 72）；三轮共 1336 次请求，账单 1.290154 美元（0.440782、0.510352、0.339020）。每轮账单分项请求数之和与核验后的请求数一致，任务指纹未变。
- 任务为 16 道合成结构化回执题，四类场景各 2 题/划分，每个臂重复 3 次；工作台只观察可见材料、取件轨迹、引用核验与盲评分数，不能证明模型内部理解，也不代表自由创作、长期协作或真实 CLI 工具环境。
- 权限由工作台记录拒绝与越权轨迹模拟，并非操作系统隔离；评审为同型号模型独立会话，没有人工评分或异模型校准。当前结论适用于这套结构化任务与这一模型配置，跨模型、真实团队与开放题仍需单独验证。
