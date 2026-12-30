# `me` 决策对齐 Benchmark

评估只读决策代理 `.herdr-bots/bots/me/` 是否能在**决策时刻的历史仓库快照**上，仅依据当时可见的任务背景、截断时间线与提问表单，做出与用户一致的方向性决策与关键约束取舍。

## 当前资产

| 路径 | 说明 |
| --- | --- |
| `dataset/cases.json` | 脱敏题库 `me-decision-bench/v2`，`datasetVersion=0.3.0`。共 32 题，23 题参与计分（10 train / 13 holdout），9 题归档。按来源 Task 切分，留出 Monorepo 与 bot-core 两个任务。 |
| `dataset/review.md` | 逐题核对表、生命周期修订链与排除项清单 |
| `design.md` | 设计方案：数据模型、生命周期、时间旅行与混合判卷 rubric |
| `backfill.mjs` | 零依赖离线回填脚本，从 Board runtime 记录生成题库；相对仓根运行，写回本目录 `dataset/` |
| `eval.mjs` | 时间旅行评测器：每题签出 `gitCommit` 只读树，独立配置与沙箱中运行 `me`，再调用独立只读裁判 |
| `grade.mjs` | 混合判卷器：硬字段确定性评分 + 0–3 维度软评分解析、汇总与报告 |
| `lib/` | 数据集、时间旅行 worktree、提示词、沙箱、Pi 事件解析、脱敏泄漏扫描 |
| `test/me-bench.test.mjs` | 离线单元测试：worktree 创建/清理、JSON 解析、硬/软指标、退役题过滤、泄漏扫描、`check` |
| `runs/` | 本地原始运行记录与汇总（Git 忽略，不入仓） |

## 运行

```sh
# 离线自检：题库结构/统计、gitCommit、脱敏泄漏扫描、worktree 创建与清理探针
node .benchmark/me/eval.mjs check

# 预览：只展示条件、题目、最大调用数与时限，不调用模型
node .benchmark/me/eval.mjs plan --home . --config .herdr-bots/config.local.jsonc \
  --cli pi --provider <provider> --model <model> --thinking <level>

# 实际运行：需要显式 --execute；默认全部 active 题，可用 --split train|holdout 或 --case id,id
node .benchmark/me/eval.mjs run --execute --home . \
  --config .herdr-bots/config.local.jsonc \
  --cli pi --provider <provider> --model <model> --thinking <level> \
  --judge-cli pi --judge-provider <provider> --judge-model <judge-model> --judge-thinking <level>

# 重读已有运行汇总
node .benchmark/me/grade.mjs summary .benchmark/me/runs/<run-id> --json

# 离线单元测试
node --test .benchmark/me/test/me-bench.test.mjs

# 离线回填题库（需要本工作区真实 Board runtime 记录；不修改其它已跟踪文件）
node .benchmark/me/backfill.mjs
```

`run` 默认只预览，显式加 `--execute` 才会发出模型请求。每次运行写入 `runs/<run-id>/{manifest.json,trials.jsonl,summary.json}`，其中记录冻结的题库版本与哈希、候选 Bot 定义哈希、launch/判卷器/rubric 版本、逐题输出、硬/软得分与 Token/耗时/费用（来自 CLI 事件）。默认每次候选调用 1 次，软判卷失败时最多重试 `--judge-retries` 次。

## 时间旅行与防泄漏

1. 对每道 active 题执行 `git worktree add --detach <tmp>/checkout <gitCommit>`，再复制到干净的 `<tmp>/tree`，剔除 `.git`、`.benchmark/`、`.scratch/`、`.herdr-bots/runtime/`、`repos/`、本地记忆与 `*.local.*` 文件。`finally` 中强制 `git worktree remove --force`、清理临时目录并 `git worktree prune`。
2. 以隔离临时 home 复制当前候选 `.herdr-bots/bots/me/`（忽略本机记忆文件）与最小配置，调用 `bots resolve me --home <tmp> --cwd <tree> --mode ro --no-repo --ephemeral --bg --task me-eval --json` 生成只读启动计划。
3. 在 Bubblewrap 只读挂载历史树、提示文件与最小 Pi 配置，最小环境变量（无宿主 `BOTS_*`/`HC_*`/个人配置/会话目录），`me` 的 Bot 定义只允许 `read` 工具；不挂载主仓、`.scratch/`、Board runtime、全局记忆、评测脚本或答案。
4. 提示词只拼接该题 `input`（任务背景、`< decisionAt` 的前序时间线、表单、事前附件摘要）与统一输出协议，绝不包含 `groundTruth`、`split`、题号或其它样本。候选输出必须是单个严格 JSON 对象。
5. 软判卷在候选结束后由独立只读裁判进程执行：只看到题目输入、`groundTruth`/`antipattern` 与候选输出，看不到候选模型、版本、split、题号或其它样本；无工具、无历史树。holdout 答案不进入被测 `me`。

## 指标体系

- **硬指标**（确定性、自动）：仅针对 `ask` 的 `select` / `boolean` / `multiselect` 字段。`select`/`boolean` 完全相等命中；`multiselect` 集合完全一致命中并另记 Jaccard。汇总按字段命中率、单题全通过率与多选 Jaccard 均值；`followup_ruling` 硬指标记为 n/a。输出非严格 JSON 时硬字段按未命中计，同时保留解析错误原因。
- **软指标**（0–3 Rubric）：`D1` 方向与取舍一致性、`D2` 关键约束/纠偏命中、`D3` 过度/不足设计控制。单题 `softTotal = D1+D2+D3`（0–9），软通过为 `softTotal >= 6` 且三维均 `>= 1`。
- **汇总**：只统计 `status=active`；`superseded`/`retracted` 只作为归档计数。按 `train` / `holdout` 分组报告计划数、有效记录、硬指标与软指标均值/通过率，以及总 Token、报告费用与耗时。不同 `datasetVersion` 的分数禁止直接比较。

## 评分与防过拟合纪律

- `train` 错题只用于归纳跨题通用原则，不写单题特例或题号规则；`holdout` 不参与调参、早停或逐题优化，只用于冻结候选后的盲测对照。
- 修改题库（含标准答案、状态、切分）必须递增 `datasetVersion` 并记入 `datasetHistory`；基线与候选必须在同一版本、同一冻结判卷器/rubric 下重跑。
- 任何入仓文件（含本目录与 `.herdr-bots/bots/me/`）不得包含本机绝对路径、用户名/主机名、内网地址/端口、URL、Token/密钥或私有外部项目名；`eval.mjs check` 与单元测试会执行自动泄漏扫描。
