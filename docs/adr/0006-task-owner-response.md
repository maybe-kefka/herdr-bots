# 按事件记录 Owner 回应并独立提醒

常驻 Owner 可并行处理多项任务。同一任务中，用户可能在 Owner 回应上一条消息时继续追问，多位 Worker 也可能相继回报。Timeline 的写入顺序无法证明 Owner 看到了哪些消息。

Board 按 Task 和 `ownerEpoch` 回放 Timeline，以 `event_id` 分别跟踪接手、移交接手、恢复、追信息和当届 Worker 的完成或阻塞。一次 Worker 回报及其状态变更只计一次。派工保留待回应事件，移交从新任期重新计算，结单结清。

## 回执

- 从 `[TASK]`、`[TASK_FOLLOWUP]`、绑定 Worker 的 `[RESULT]`、`[BLOCKED]` 或提醒读取 `event_id`。追信息触发恢复时另带 `resume_event_id`，分别指向追信息与恢复。
- 当前 Owner 可用 `bots task reply --task-id <id> --ack <eventId> --message "进展"` 保持任务状态，或改用 `--result`、`--blocked` 正式回报。`--ack` 可重复或用逗号分隔。`POST /api/tasks/:id/reply` 接受可选的非空数组 `ackEventIds`。每项须匹配 `^[A-Za-z0-9][A-Za-z0-9._-]*$`。非法格式拒绝，重复项去重，仅确认本任务当届仍待回应的 ID，全部未命中也记录 `[]`。
- 省略 `--ack` 或由 Owner 本人发起 Ask 时，在等待任务锁前核实当前本地终端的地址、在线工作状态、`turn` 和本轮开始时间 `status_ms`。仅确认向该终端确证送达且 `deliveredAt` 严格早于本轮开始的事件。若有 `deliveredTurn`，还须严格小于当前轮次。轮次证据不足、同轮晚到、在途、失败或送达不明均保留。
- 投递成功时记录送达时间和可得的轮次。新启动须核对 watcher 的发送确认、任务、任期和终端，单凭 `resumed` 无法推定送达。新 Owner 消息、正式回报和本人 Ask 将实际确认的 `ackEventIds` 写入 Timeline。重放时按此数组逐项移除。仅缺此字段的历史回应沿用顺序规则，覆盖此前待回应事件。

## 提醒与诊断

本地 Owner 持续空闲（默认 9 秒）且自有作业与双向投递均已结束时，Board 逐事件复核任期、终端与待回应状态，在任务目录按事件 ID 独占登记后发送 `[HARNESS_NUDGE] task_id=<id> | event_id=<eventId>` 及原因。每项至多提醒一次。明确的状态不符可撤销登记重新计时。中断或确认丢失时保留登记，重启后也可能漏送。

`GET /api/liveness` 的 `ownerTasks` 每个待回应事件一行，含 `taskId`、`epoch`、`eventId`、`target`、`reason` 和 `state`。遇 `unknown` 先核对终端和 Timeline，再按需回应。提醒登记仅用于去重，待回应状态仍由 Timeline 决定。
