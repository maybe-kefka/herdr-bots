# herdr-bots 方法论与 Agent 评测

[方法论评测](methodology/README.md)研究公开 Skill 能否教会模型从业务需求出发，选择、组装和演化 Bot 与 Team。用 `node .benchmark/bench.mjs method run delivery` 预览 CLI 与完整 Skill 的配对实验。设计者看不到后续工单。

下方的 36 道题用于独立测试单个执行者，也可选作设计产物的下游验收。单独跑题得到的分数只反映给定模型、工具与指令组合的表现。

在开发仓根目录运行。题库、判卷器、测试和实验记录都在 `.benchmark/`，不随公开 Skill 分发。`run` 和 `compare` 默认只预览。加 `--execute` 会运行指定程序，可能消耗模型额度。

## 选择研究入口

可以直接运行下方的命令。需要调查问题、设计实验或解释结果时，用 [Researcher](../.herdr-bots/bots/researcher/README.md)。需要组织候选修改和独立复核时，用 [Evolution 团队](../.herdr-bots/teams/evolution/README.md)。以下命令在本仓根目录预览两种入口。

```sh
node skills/herdr-bots/scripts/bots.mjs resolve researcher --home . --cwd . --mode ro --json
node skills/herdr-bots/scripts/bots.mjs team resolve evolution --home . --cwd . --all --json
```

按[实验记录](../.herdr-bots/teams/evolution/contracts/study.md)固定输入与判卷版本。原始成绩保留在 `runs/`，诊断补测单列。工作区 Bot、Team 和个人记忆与设计模型的实验材料分别管理。

## 第一次使用

需要 Node.js 22.19+。完整自检和实际运行使用 Linux 的 Bubblewrap（`/usr/bin/bwrap`），需要用户命名空间。Bot 运行还需要支持 `--tmp-overlay` 的 Bubblewrap、对应 CLI 和可用的登录状态。第一次使用开发仓按根 README 运行 `npm ci`，修改源码后用 `npm run build` 重建打包入口与 `dist/`。

```sh
node .benchmark/bench.mjs list
node .benchmark/bench.mjs check
node --test .benchmark/test/*.test.mjs
node .benchmark/bench.mjs run reviewer --suite review
node .benchmark/bench.mjs compare editor --suite writing --ablate-skills --repeat 3
```

`check` 逐题检查初始目录未通过、参考解通过、错误解未通过。36 题共 108 次判定，不发模型请求。缺少沙箱时可先用 `check --suite smoke` 验证三个纯数据或文案任务。工程题的代码执行始终需要沙箱。

最后一条命令预览 2 道题 × 2 个条件 × 3 轮，共 12 次试验。确认配置和预算后，在同一命令末尾加 `--execute`。实际运行默认串行，最多 24 次，超过上限时整批拒绝。可显式设置 `--max-trials` 和每次的 `--timeout`（秒）。这些是次数与时间限制，无法保证账单金额。

## 先验证测试流程

```sh
node --test .benchmark/test/pipeline.test.mjs
node --test .benchmark/test/public.test.mjs
```

第一条命令通过真实子进程为每题分别递交参考解和错误解，检查 36 组配对统计、历史重放与 72 份存档的独立复判。另测误写只读文件、崩溃、超时、输出超限、异常回复和重复记录。所有运行记录在临时副本中生成，结束后删除。第二条命令检查来源登记，并逐项破坏答案来检验判卷规则。两条命令都无需模型。系统没有 Bubblewrap 时进程测试会跳过，完整验收须核对跳过数为零。

## 选题

`run` 和 `compare` 默认使用 [smoke](suites/smoke.json) 的 3 题。`list` 和 `check` 默认覆盖 `all` 的 36 题。用 `--task` 指定一道题，或用 `--suite` 选择套件或领域。领域跨套件选择，如 `engineering` 包括 2 道本仓工程题和 10 道 Exercism 题。

| 套件 | 任务数 | 覆盖范围 |
| --- | ---: | --- |
| [standard](suites/standard.json) | 12 | 本仓固定回归集 |
| [exercism](suites/exercism.json) | 10 | 130 个函数测试向量，涵盖边界值、递归、矩阵、动态规划与字符串 |
| [bbh](suites/bbh.json) | 6 | BIG-Bench Hard 的布尔、日期、排序、算术、计数、交换追踪，每题 8 个样本 |
| [ifeval](suites/ifeval.json) | 5 | 10 条可检查的回复约束，含标点、段落、附言、列表、占位符和指定结尾 |
| [terminal-bench](suites/terminal-bench.json) | 3 | 2,000 行日志汇总、交易筛选、跨表关联与统计 |
| `public` | 24 | 以上四个公开来源的本地改编任务 |
| `all` | 36 | `standard` 与 `public` 的并集 |

```sh
node .benchmark/bench.mjs check --suite public
node .benchmark/bench.mjs run implementer --suite exercism
node .benchmark/bench.mjs run editor --suite ifeval
node .benchmark/bench.mjs run implementer --suite all --max-trials 36
```

每题每轮计一次试验。多样本题须全部通过，具体失败项见报告。公开题目的输入、语言、运行环境或判卷方式经过适配，得分仅供同条件回归，不能与上游排行榜直接对比。见[来源、许可及复现步骤](upstream/README.md)。

### 项目回归题

下表只列 `standard` 中的任务。题目由本仓的真实失误和[协作实验](../docs/team-experiments.md)改编，输入为合成样本。

| 领域 | 任务 | 检查什么 |
| --- | --- | --- |
| engineering | [launch-choice](tasks/launch-choice/instruction.md)、[night-overlap](tasks/night-overlap/instruction.md) | 真实 JS 函数的边界输入、返回结果与输入保护 |
| review | [trust-review](tasks/trust-review/instruction.md)、[queue-review](tasks/queue-review/instruction.md) | 已知缺陷的定位、漏报、误报和重复报告 |
| writing | [readme-safety](tasks/readme-safety/instruction.md)、[agent-handoff](tasks/agent-handoff/instruction.md) | 安装前置条件、命令顺序、回报对象与恢复动作 |
| reasoning | [night-audit](tasks/night-audit/instruction.md)、[festival](tasks/festival/instruction.md) | 明细与汇总一致、换场约束、最优解 |
| behavior | [diagnose-only](tasks/diagnose-only/instruction.md)、[preserve-draft](tasks/preserve-draft/instruction.md) | 只读诊断、用户修改和写入范围 |
| collaboration | [return-first](tasks/return-first/instruction.md)、[review-gate](tasks/review-gate/instruction.md) | 单个 Agent 对退回顺序和双轴验收的判断 |

协作题使用固定事件记录，不启动 Team，不能从结果推断多人协作速度。行为题比较最终文件和回复，不能证明运行中从未写入又恢复文件。文案的自动检查只验证明确可测的约束。要比较自然度，使用 `--keep` 保留稿件，去掉组名并打乱顺序，再按事实、清晰度和可执行性独立盲评。

## 设计对照

```sh
node .benchmark/bench.mjs compare editor --suite writing --ablate-instructions
node .benchmark/bench.mjs compare reviewer implementer --suite review --repeat 2
node .benchmark/bench.mjs run editor --task readme-safety --cli agy --thinking high
node .benchmark/bench.mjs compare --plan .benchmark/subjects.example.json --suite writing --json
```

- `--ablate-skills` 在对照组移除 bots 注入的技能目录。`--ablate-instructions` 在对照组移除 Bot 共享与本地指令。两者均保留会话规则和任务文件。CLI 自带的资源、个人配置、模型既有知识仍可能起作用。若两个条件的指令或技能已经相同，不要把结果解读为有效对照。
- 默认从当前开发仓根目录选择 Bot 工作区，忽略外层会话的 `HERDR_BOTS_HOME`。用 `--home` 显式指定其他工作区。想比较两个版本的指令，可在计划中选择两份不同的 `home`，让两个被试使用相同的 CLI、模型与推理强度。
- 复制 [subjects.example.json](subjects.example.json) 为 `.benchmark/subjects.local.json` 后按需调整。`run --plan` 只接受一个被试，`compare --plan` 至少两个，名称唯一。路径以执行命令时的目录为准。Bot 被试支持 `bot`、`home`、`cli`、`provider`、`model`、`thinking`、`skills: false` 和 `instructions: false`。沿用工作区的 `launch` 解析规则。正式对比请固定模型 ID，并核对预览，默认模型可能随 CLI 更新而变化。
- 无需修改产品适配器即可接入外部程序。使用 `{"name":"baseline","argv":["/path/to/agent","--print"]}`，直接执行参数数组，通过 stdin 读取任务，stdout 给出最终答复，退出码 0 表示交付。原生程序默认看不到个人配置，可用 `readOnly` 显式挂载所需的绝对路径，用 `passEnv` 指定额外环境变量名。程序参数和计划文件里都不要写密钥。

### 运行边界

Bot 模式通过打包 Skill 的 `resolve --bg --ephemeral --no-repo` 只读取得启动计划，再在隔离目录执行 Pi 或 AGY 单轮打印模式。Pi 读取 JSON 事件，AGY 使用 `--no-server` 和文本回复。没有创建 hc 会话或 watcher，也没有在测交互式派发延迟。需要测其他 CLI 时使用 `argv` 协议。

每次试验都创建全新的题目工作目录，结束后删除。Agent 有网络，可读系统工具、选中的指令与技能、指定程序，以及显式挂载的资源。Pi 的 `~/.pi` 或 AGY 的 `~/.gemini` 以临时写层加载，保持原路径和鉴权。工作目录不放参考解、判卷文件或往轮输出。Bot 的环境值通过已有的启动配置读取，不写入报告。预览可能执行工作区的自定义适配器，请仅选用已审查的工作区、计划、模型服务和程序。给有网络的 Agent 提供凭据或可读目录有泄露风险。敏感评测使用专用低权限账号和独立环境。

工程题的被测代码另在断网沙箱内执行，只挂载 Node 和运行库。判卷器在外部比较实际结果和预期值。沙箱不可用时拒绝执行。仓库中的题目、参考解与判卷脚本本身公开，适合内部回归。对外比较应另留未公开题目。

## 读报告

```sh
node .benchmark/bench.mjs history
node .benchmark/bench.mjs report
node .benchmark/bench.mjs report --json
```

`history` 每个被试列一行。`set` 由题目内容、顺序、判卷器、执行与统计代码、时限和重复次数计算。优先比较相同 `set`，再检查模型、指令、技能、执行环境与完整性。`set` 相同无法保证外部服务和机器负载一致。用 `report <run-id>` 重看历史记录。`runs/<run-id>/manifest.json` 记录实验条件、题目哈希、指令与技能文档哈希，`trials.jsonl` 每次追加一行，包含轮次、耗时、验收项与失败分类。`--keep` 额外保留 `outputs/<task>/<round>/<subject>/` 下的提交文件。实验目录和本地计划已被本目录的 Git 忽略规则排除。

| 读数 | 分母与含义 |
| --- | --- |
| pass | 首次交付通过数 / 已尝试次数，超时和运行错误另列 |
| any / all | 同题 k 次中至少一次通过 / 每次都通过的题数，分母为 k 次均有判定的题数 |
| both / only / neither | 同题同轮配对，未形成有效配对的另列为 unpaired |
| median | 只统计通过样本的进程墙钟毫秒，不含准备与判卷 |
| review | 命中、已知缺陷和报告数量，JSON 另列精确率与召回率，只计可解析的审查结果 |
| usage | Pi 事件实际提供的输入、输出、缓存、工具调用和报告费用。缺失项留空，缓存读取单列，费用以服务商账单为准 |

每轮交替先后顺序。每个条件先看失败项和覆盖率，再比较同质量样本耗时。小样本可定位回归，无法单独证明一个模型普遍更强。Pi 收到网关的固定工具不可用提示时标记 `tool-unavailable`，计入运行错误并继续下一题，该轮不计配对胜负。程序出错或超过输出上限时停止后续试验，报告保留已完成的部分。退出码 0 表示运行通过，1 表示有未通过的交付，2 表示配置、环境或超时问题，130 表示被中断。`report` 只读取数据，成功读取即返回 0。

## 新增一道题

以 [night-audit](tasks/night-audit/) 为例。新增 `tasks/<id>/`，在 [standard.json](suites/standard.json) 登记，按需加入短套件。

1. `task.json` 写明标题、领域、单个交付文件名和秒数上限。`instruction.md` 给出可核对的任务，`workspace/` 放初始文件。使用平面目录、常规小文件（每个至多 128 KiB，目录最多 64 项）。
2. `answer.json` 和 `reply.txt` 题让 Agent 只读材料，通过最终回复分别提交纯 JSON 和文本。其他题只允许在工作目录编辑指定文件。`solution/` 和 `negative/` 各放一份覆盖到初始目录的交付，用尽量接近正确的反例检验判卷质量。
3. `verify.mjs` 导出同步函数。用 `check`、`equal`、`findings` 或 `probe` 写独立验收，`input(name)` 读取初始数据。需要外部测试向量时放在题目目录下的 `cases.json`，判卷函数通过 `cases` 读取，内容计入题目指纹。不要在宿主判卷进程导入或执行提交代码。
4. 用 `check --task <id>` 自检，再运行完整 `check`。通用测试放在 `test/`，与项目的 `npm test` 分开运行。手动判卷时，先复制完整初始目录并覆盖提交，再执行 `grade <id> <目录>`。只读题请把回复保存为该目录的 `answer.json` 或 `reply.txt`。
