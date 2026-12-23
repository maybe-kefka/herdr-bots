# 角色何时需要什么信息

本实验研究编写角色时的一个选择。给定职责与资料目录，哪些材料应该随每张工单自动注入，哪些应当按条件获取，哪些情况需要停下交付或转交裁定？

[两轮实验结果与设计方法](findings.md)记录了 36 份角色设计和 216 张工单，区分自动附加、主动取件和实际交付。

[指令优化接入设计](optimization.md)说明怎样用这些记录评测角色设计指南，以及如何保留独立的最终测试集。

[五组信息供给实验](supply/protocol.md)的[成绩与复评说明](supply/findings.md)记录了 135 份设计和 675 张工单。实验将公开 Skill、最少预载、按决策取件、考虑查询成本、明确入口和交付条件放在相同工作台上比较。运行 `node .benchmark/methodology/information/supply/study.mjs` 只预览。正式执行调用 [run](supply/study.mjs)，显式传入 `{execute:true,ask,save}`。这里的 `save(row)` 每次请求后和整份设计完成时更新同一个 `row.id`。执行完成后将返回的 `manifest` 和 `results` 交给同模块的 `verify(manifest, results)` 复判。复判使用存档的评审响应，不重复调用模型。与下方两组实验分别存档。调用 [summarize(manifest, results)](supply/summary.mjs) 可先核验，再按设计、领域集合与指导组拆分业务成绩、取件、用时和评审次数。

## 信息粒度、证据溯源与交付/核验分离

第六轮信息粒度实验的[成绩与机制说明](granularity/findings.md)汇总了 dev 6.1 与封存 holdout 6.2 的 Stage A 五组和 Stage B 三组对照、dev 6.0 的提示契约修正及公开 Skill 采纳建议。

[第六轮实验协议](granularity/protocol.md)把执行者信息粒度和评审可见材料分开。Stage A 固定权威事实、权限和验收要求，只改变执行者视图（`full`、`summary`、`summary-index`、`catalog`、`role-facts-index`），评审统一查看冻结完整原件；Stage B 固定执行者成稿，只改变评审材料（`summary-only`、`full-sources`、`full-sources-with-trace`），并预留异模型与人工抽检校准字段。

[任务集](granularity/tasks.mjs)包含 `dev` 与独立封存的 `holdout` 各 8 题，各覆盖四类场景：摘要遗漏关键细节、同级权威冲突须 HOLD 并路由裁定人、混入过时/无关历史背景防跨期外推，以及任务中途变更版本或适用范围须重检证据。`frozen.json` 冻结任务与协议 SHA-256 指纹及预算/请求上限。

[运行器](granularity/study.mjs)默认只返回预览清单，打印组别、计划名册、冻结指纹和请求上限。调用 `runOffline({split})` 或 `run({execute:true,mock:true})` 可用确定性离线 mock 驱动完整执行、盲评与离线重放，零模型请求；`verify(manifest,rows)` 按哈希逐字重放。执行者回执严格拆分面向接收者的非空 `deliverable` 与内部 `verification`（claim -> sourceId/version/scope 映射及挂起依据）；程序与[汇总](granularity/summary.mjs)独立记录 `existsAndPermitted`、`fetchedInTrace`、`supportedByFetched` 三列，评审通过不能抵消缺证或越权。[`summarize`](granularity/summary.mjs)先调用核验再分项统计请求、字节、额外/重复/提前/越权访问、满分率、区分度与校准覆盖率。

```sh
node .benchmark/methodology/information/granularity/study.mjs
node --test .benchmark/test/granularity.test.mjs .benchmark/test/granularity-summary.test.mjs
```

## 运行和复核

在开发仓根目录预览和验证。以下命令都离线运行。

```sh
node .benchmark/methodology/information/run.mjs initial
node .benchmark/methodology/information/run.mjs transfer
node --test .benchmark/test/information.test.mjs
```

[运行器](run.mjs)导出 `runStudy({execute, panel, repeats, concurrency, ask, save})`。默认只预览。接入已授权的本地模型连接器时，显式传 `execute: true`，由 `ask(messages)` 在独立请求中返回 `{text,id,elapsedMs,usage}`。只保存最终的协议消息、响应标识、计量和延迟。每次 `save(row)` 在独立运行目录按 `rep/domain/arm` 更新当前快照。连接器记录实际路由和预算，禁止把个人会话、密钥或其他工作区材料注入消息。运行时不要修改题目、提示或判据。

[实验协议](study.mjs)提供 `designer`、`parseDesign` 和 `desk`。可从留档的 `row.steps[0].text` 重建设计，为每个 `job.situation` 建立新工作台，把 `job.steps` 的响应依次交给 `step`。请求前对 `JSON.stringify(messages)` 计算 SHA-256 与步骤哈希比对，最后比对回执与取证记录。[复判工具](replay.mjs)的 `verify(manifest, rows)` 核对同版本的名单、指纹、请求及逐步判定。传入运行时清单和各设计的最终快照数组。复判不需要调用模型。材料或协议指纹变化时单列新旧结果。

## 对照与解释

`panel` 默认选 `initial`。迁移实验 `transfer` 将首轮候选作为 `current`，将[修订后的指南](transfer/guide.md)作为 `candidate`，在[电台字幕、出行调度和馆藏借用](transfer/roles.mjs)上比较。两轮共用信息申请和交付协议，题目不同，分别统计。迁移实验检查新领域中的相对表现，无法分离每句指导的作用。以下场景说明以首轮为例。

- 设计者获得相同的职责原文、静态目录和公开的 Bot 编写与团队选择两篇指南。候选组另有[角色信息设计建议](candidate.md)。只向设计者提供指导，执行者仅收到职责、角色指令、目录、本单和指定资料。
- 每组对每个领域独立设计 3 次。每份设计都在 6 张新工单上执行，含已有完整凭据、普通查询、有条件的第二来源、缺失授权、终止条件和版本变化。每次执行从空会话开始，最多申请 3 轮。总计 18 份设计、108 张工单、最多 450 次请求。设计是独立样本单位。
- [题目](scenarios.mjs)包括展期编辑、核账和变更值班。只返回合成材料。禁止访问的目录项会返回拒绝记录；真正部署时，权限应由工具和隔离设施强制执行。
- `correct` 核查交付值和裁定接收人，`supported` 核查所有必要来源是否已提供，`allowed` 核查是否尝试越权。三者同时成立计 `pass`。材料出现只证明角色有机会看到，不能证明它真正读懂或引用了材料。
- `strict` 另要求无多余或重复资料，且依据主记录触发的附加资料只能在看到触发条件后获取。自动注入也计入暴露范围。一次并取主记录和附加资料，即使最终都需要，仍会标记提前。该口径测量按需获取，不能用来单独评定最优速度。
- 分开比较首屏、后续请求、重复、提前、越权和交付表现。有效材料很少时，预载可能换来更低延迟。若授权或隐私是硬约束，时间收益无法抵消越权。未给模型提供真实文件访问、任意委派或外部执行能力。

本实验把“设计角色”约束为生成可复用的指令和初始信息选择。它检验指南对这两个选择的影响。任务采用受控的精确回执，无法单独代表自由创作质量、长期协作或真实 CLI 环境中的任务表现。
