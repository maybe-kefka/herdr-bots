# 按事件记录 Owner 回应并独立提醒

常驻 Owner 可并行处理多项任务。同一任务中，用户可能在 Owner 回应上一条消息时继续追问，多位 Worker 也可能相继回报。Timeline 的写入顺序无法证明 Owner 看到了哪些消息。

Board 按 Task 和 `ownerEpoch` 回放 Timeline，以 `event_id` 分别跟踪接手、移交接手、恢复、追信息和当届 Worker 的完成或阻塞。一次 Worker 回报及其状态变更只计一次。派工保留待回应事件，移交从新任期重新计算，结单结清。

## 常驻 Owner 的任务上下文与简讯

同一终端可同时负责多项任务。用 `board task use <id>` 切入一项，核对终端、工作区、Owner 和 `ownerEpoch`，读取未读入站正文及标识并标为已读。支持 `--json`。用 `board task use` 查看，`board task use --clear` 清除。有效上下文为 `board task` 下的 `show`、`reply`、`handoff`、`done`、`run`、`team` 及 `board ask` 补充任务号。显式 `--task-id <id>` 仅覆盖当次调用。常驻 Owner 发独立征询时，可先清除上下文，或用 `board ask --no-task` 仅跳过本次关联。收到其他任务的投递或简讯后，原上下文变为 stale，写入前须重新切入或显式指定。

移交或结单成功时，在释放任务锁前，仅将原常驻终端中匹配任务 ID 和原 `ownerEpoch` 的选择（含 stale）置为 `none`。保留已读记录和其他任务的选择。重开后须重新切入。操作失败时保留原选择。

受管在线常驻 Owner 的当前任务事件直达。其他任务的 `[TASK]`、`[TASK_FOLLOWUP]`、发给 Owner 的 `[BOARD_REPLY]` 和绑定 Worker 的 `[RESULT]`、`[BLOCKED]` 保留在各自 Timeline。Owner 空闲且双向投递和自有作业结束后，Board 发送一条 `[TASK_DIGEST]`，按任务列出 ID、标题、数量与事件类型，按事件集合持久去重。简讯送达只表明收到了索引。切入前暂停逐项提醒，切入后仍按回执确认待回应项。独占 Owner、离线及非受管终端沿用原投递路径。Worker 发起的 Ask 默认回到该 Worker。

任务卡片和详情优先显示启动失败或离线、待确认、当届运行中 Worker 或 Owner 待命。忙碌的共享终端按有效上下文、活跃任务数和[可核验的最新入站](0007-adapter-session-observability.md)区分本任务与其他任务。证据不足时只显示共享终端忙碌。任务上下文与简讯均不扩大常驻会话的可见范围。

## 征询与回报

需要用户选择、决策、审批或确认时，使用 `board ask` 的 `--field` 或 `--spec` 提供可回答的结构化选项。收件箱中关联任务的 Ask 可通过“查看任务”打开 `#task=<id>` 详情，任务不存在时显示提示。无需即时答复的进展用 `board task reply --message`，阶段成果或最终交付用 `--result`。Worker 用 `board reply` 向原启动者回报，阻塞交由启动者排障，接手、关闭、重派或恢复后保留回报历史。用户侧等待取决于 Owner 显式升级的 `--blocked` 或当届未答 Ask。并发征询须全部作答后才可解除征询导致的等待。

## 回执

- 从 `board task use <id>` 返回的未读事件、`[TASK]`、`[TASK_FOLLOWUP]`、绑定 Worker 的 `[RESULT]`、`[BLOCKED]` 或提醒读取 `event_id`。追信息触发恢复时另带 `resume_event_id`，分别指向追信息与恢复。
- 当前 Owner 可用 `board task reply --task-id <id> --ack <eventId> --message "进展"` 保持任务状态，或改用 `--result`、`--blocked` 正式回报。`--ack` 可重复或用逗号分隔。`POST /api/tasks/:id/reply` 接受可选的非空数组 `ackEventIds`。每项须匹配 `^[A-Za-z0-9][A-Za-z0-9._-]*$`。非法格式拒绝，重复项去重，仅确认本任务当届仍待回应的 ID，全部未命中也记录 `[]`。
- 省略 `--ack` 或由 Owner 本人发起 Ask 时，在等待任务锁前核实当前本地终端的地址、在线工作状态、`turn` 和本轮开始时间 `status_ms`。仅确认向该终端确证送达且 `deliveredAt` 严格早于本轮开始的事件。若有 `deliveredTurn`，还须严格小于当前轮次。轮次证据不足、同轮晚到、在途、失败或送达不明均保留。
- 投递成功时记录送达时间和可得的轮次。新启动须核对 watcher 的发送确认、任务、任期和终端，单凭 `resumed` 无法推定送达。新 Owner 消息、正式回报和本人 Ask 将实际确认的 `ackEventIds` 写入 Timeline。重放时按此数组逐项移除。仅缺此字段的历史回应沿用顺序规则，覆盖此前待回应事件。

## 提醒与诊断

本地 Owner 持续空闲（默认 9 秒）且自有作业与双向投递均已结束时，Board 逐事件复核任期、终端与待回应状态，在任务目录按事件 ID 独占登记后发送 `[HARNESS_NUDGE] task_id=<id> | event_id=<eventId>` 及原因。每项至多提醒一次。明确的状态不符可撤销登记重新计时。中断或确认丢失时保留登记，重启后也可能漏送。

`GET /api/liveness` 的 `ownerTasks` 每个待回应事件一行，含 `taskId`、`epoch`、`eventId`、`target`、`reason` 和 `state`。遇 `unknown` 先核对终端和 Timeline，再按需回应。提醒登记仅用于去重，待回应状态仍由 Timeline 决定。
