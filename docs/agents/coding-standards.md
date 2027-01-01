# Coding Standards

本文件是 `herdr-bots` 编写代码与 `code-review` Standards 轴的工程判断规范。机器可校验的架构与打包边界以对应测试脚本为准。

## 核心原则：Code is Truth（双向约束）

代码是系统行为与领域契约的唯一事实源，文档仅提供导航与辅助说明：

- **以代码为准**：行为边界、类型约束与可观测规则以源码、类型定义、Schema 和测试护栏为最终依据；文档与代码出现偏差时以代码核实并同步修正，不凭文档臆测实现。
- **代码自证并强制意图**：正因代码是唯一事实源，代码本身必须清晰表达并主动执行领域意图——通过贴合领域概念的精确命名（如 `ContextSubject`）、最小基类与判别联合等编译期约束、运行时边界校验及自动化测试护栏把规则落进代码，而不是把关键不变量仅停留在文档或注释里。

## 设计与函数

- **单一职责**：每个函数或模块只做一件事，保持单一抽象层级。
- **简单克制（KISS / YAGNI）**：优先直接清晰的方案，不为假设中的未来需求提前设计抽象、开关或配置项。
- **复用与克制**。每票在 Reuse Inventory 中盘点已有 helper 和 `test/support/*` 夹具，说明复用取舍。按 Rule-of-Three 在第三处真实重复后考虑抽象。删除过时用例时保留有效回归断言。
- **扁平控制流与短小函数**：用守卫子句提前返回，控制流嵌套尽量不超过 2 层；函数保持短小无意外副作用，参数超过 3 个时改用选项对象。
- **命名与清洁**：命名直达领域意图，魔法值提取为命名常量；注释说明“为什么”、约束或权衡，不复述代码在做什么；删除废弃代码，不以注释保留死代码。

## TypeScript 与类型建模

- **最小基类 + 判别联合**：多形态数据结构抽取最小公共基类，用 `kind`/`mode` 判别联合（Discriminated Union）配合 `never` 穷尽检查定义各变体，使非法组合及跨变体属性访问在编译期直接报错；避免把多态可选字段揉进同一个宽接口。
- **类型逃生零容忍**。源码、脚本、测试一律用推断、类型守卫或边界校验收窄。禁止显式 `any`、双重断言、无依据强转、TypeScript 抑制注释和内联禁用规则。`npm run lint` 启用 `--no-inline-config`，要求零错误、零警告。
- **基础卫生**：始终使用 `===` 与 `const` / `let`；遵守 `test/backend-architecture.test.ts`（`packages/` 七包依赖图、单文件 ≤500 行）与 `test/board-ui-architecture.test.ts`（前端 FSD 层序）。

## 验证、测试与安全边界

质量层级独立于工作区的 L1 热记忆和 L2 冷记忆。

- **L1 本地**。用 `npm run test:changed` 选测。界面变更构建后运行 `npm run smoke:ui`，复用本机 Chrome 或 `CHROME_PATH`，检查隔离看板的控制台、页面异常与请求失败。
- **L2 PR**。运行 `npm run lint`、`npm run typecheck`、`npm run build`、`npm run test:only -- --lcov-dir <dir>`、`npm run check:bundle`。暂存后用 `npm run audit:diff -- --staged` 核对跳测、类型逃生、私密信息、门禁放宽及重复代码。复用同一目录运行 `npm run check:diff-coverage -- --base <ref> --lcov-dir <dir>` 验证变更可执行行，默认至少 80%，空集单列，避免重复全量测试。
- **L3 深度**。`npm test` 含属性测试，保留失败种子。用 `npm run test:mutate -- <file...>` 定向检查核心逻辑，省略文件时按差异选择。结合覆盖报告分析幸存变异，补充能触发失败的断言。

- **测试隔离**。`npm test` 先构建，`npm run test:only` 复用构建。两者都通过 `scripts/run-tests.mjs` 预加载隔离环境，先并行运行隔离文件，再串行运行共享真实 `hc` 的文件；并发默认取当前机器安全上限，`BOTS_TEST_CONCURRENCY` 接受正整数覆盖。`npm run test:fast`（隔离单测与 fake 集成）与 `npm run test:e2e`（真 `hc`/pi-faux/重型打包/串行 E2E）互斥且并集等于全量，新增测试默认归入 fast，e2e 清单显式维护；两者均支持 `--lcov-dir`。临时目录尊重显式 `TMPDIR`，未设置时默认规避 tmpfs。新增共享资源测试时同步维护串行清单与原因。
- **基础包** `@herdr-bots/hc` 仅用 Node 内置模块，`@herdr-bots/protocol` 保持浏览器安全、零依赖。跨包仅用 `exports` 声明的入口。修改公开接口后构建并运行 `npm run test:only -- test/monorepo-foundation.test.ts`，验证独立 ESM 消费、私有路径拒绝和浏览器打包依赖图。
- **编排库和命令行** `packages/bots` 通过 `@herdr-bots/hc` 使用终端能力，外部运行依赖为 `jsonc-parser`。`packages/cli` 提供独立命令入口。两个包仅按需引用 `protocol` 类型。`packages/collab` 提供协作领域、v3 SQLite WAL 存储与显式迁移及 Task/Ask/Artifact/Outbox/观察/Liveness 用例，仓内依赖限于 `protocol`、`bots` 和 `hc`。纯编排入口对协作领域与 Board 的输入预算各为 0 B，见 [ADR 0009](../adr/0009-collab-domain-and-execution-graph.md)。`packages/board` 负责鉴权、发现、CLI/TUI、HTTP/SSE 与进程/终端适配，以 `protocolMajor: 2` 与 `scoped-assets` 协商协议；`packages/board/src/store/` 已清零，旧 store 导出与导入已移除，禁止和 `packages/cli` 互引。`packages/board-ui` 在仓内仅依赖 `protocol`，见 [ADR 0008](../adr/0008-monorepo-and-board-decoupling.md)。
- **包边界验收** 构建后运行 `npm run test:only -- test/backend-architecture*.test.ts test/monorepo-bots-cli.test.ts test/cli-standalone.test.ts test/skill-bundle-entries.test.ts test/skill-bundle-lazy.test.ts`。架构检查覆盖七包源码与公开导出。仓外消费者只复制包清单、编译产物和声明的依赖，通过 Node 加载钩子检查实际加载的模块。独立入口按分发配置检查 esbuild 全部输入和外部引用。打包 Skill 单独检查轻命令加载。
- **回归测试有效性**：新增回归单测须构造能真实进入目标分支的前置状态，移除对应修复代码时测试应确定失败。
- **安全操作范围**：清理脚本与测试终端回收须显式列举目标（`hc` 测试终端在 `finally` 中 `hc kill` + `hc rm`），严禁遍历数据根目录；禁止全仓破坏性 git 操作（`git checkout -- .`、`git reset --hard`、`git clean -fd`）。

## 交付与表达（No Negative Echo）

- 所有最终产物（文档、注释、标题、commit、交付说明）只从正向目标描述当前采用的状态，不将对话中的否决、试错过程或“无 X”式残留写入产物。
- 交付前核对所有用户可见面，确保不混入与当前任务无关的改动。
