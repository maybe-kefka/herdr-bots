# 本地追踪器约定（`spec.md` 与 `issues/NN-*.md`）

正常流程由 `leader` 在决策结束后连续调用 `to-spec` 与 `to-tickets` 产出本轮规格与票据，并随 `handoff.md` 一并移交给 `developer`；仅在直接委托、未由 `leader` 预产时由 `developer` 补齐。

## 追踪器路径约定

优先遵循目标仓通过 `setup-matt-pocock-skills` 配置的 `docs/agents/issue-tracker.md` 与 `docs/agents/domain.md`。若目标仓尚未配置且本轮采用本地模式，以 `$SCRATCH`（即 `.scratch/<round>/`）作为本地追踪器：

- **规格**：`$SCRATCH/spec.md`，遵循 `to-spec` 模板并保留 `handoff.md` 中的 `A1..An` 验收编号映射与测试 seam 决定。
- **票据**：`$SCRATCH/issues/<NN>-<slug>.md`，遵循 `to-tickets` 的本地一票一文件格式，按依赖顺序从 `01` 编号，声明 `Blocked by`、`Status: ready-for-agent` 与验收项映射（`Acceptance: A1...`），避免写入易过时的源码片段。

## 交付回填

`developer` 逐票完成后在对应票据或 `result.md` 中回填最终状态（`done`）与 Standards / Spec 双轴最终结论及版本号。
