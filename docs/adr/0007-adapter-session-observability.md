# 由 Adapter 证明会话归属，Board 按任务筛选步骤

[ADR 0002](0002-task-timeline.md) 保护常驻终端中的其他任务。用户单独打开终端抽屉时可查阅整个会话范围的有界摘要。任务页 Event Flow 仅增加一个例外，允许展示服务端可以确认归属的常驻会话结构化步骤。常驻原始终端流与失败摘要的访问边界保持不变。

## 两次核验

1. **终端属于哪个启动计划**。每份计划生成独立的 UUID v4 `launchId`，`resolve` 只做预览。实际启动由 runner 标记 `kind=agent`、`bots.launch_id`、`bots.cli` 与 `bots.home`。Board 先匹配已注册工作区。应用层向 Board 注入 `SessionObservabilityProvider`，通过该工作区的 `AdapterRegistry` 选择 Adapter。Board 域只依赖中立接口。注册工作区前应审查其 Adapter，Node 以当前进程权限加载扩展。
2. **哪个文件属于该终端**。可选能力 `session-observability` 与 `observability` 同时声明。`matchTerminal` 校验命令、标签和可用的应用状态。`locateSession` 限定只读查找范围，要求唯一证据。`parseSession` 复核文件头并返回 `CanonicalTranscript`。自定义 Adapter 的默认读根限于该工作区。接口和接入条件见[会话参考](../../skills/herdr-bots/references/adapters.md)。

Pi 使用工作区 `runtime/sessions/` 下受控目录，核对 `--session-id`、文件名、会话头和 cwd。独占任务还需专属目录及首条用户信封匹配。Codex 在启动 UTC 日期及相邻两天查找 rollout，同时核对 `session_meta.cwd` 和首条开发者指令中的 `<launch_id>`。AGY 由 `SessionStart` 或 `PreToolUse` 在工作区 `runtime/agy-sessions/` 建立启动与会话的私有映射，仅保存标识。核对唯一映射、原生日志路径、首条输入和启动时间。Codex 与 AGY 用户目录仅供只读核验。缺少指纹的旧会话、归属冲突或异常均返回不可用。

## 有界读取与任务视角

校验规范路径、普通文件、单链接与打开前后的身份。最多读取 128 KiB 头部用于核验和元数据，按顺序解析最多 8 MiB 的连续尾段。默认返回最近 60 条，上限 200 条。缓存按终端和启动标识固定文件身份，命中仍复核归属与文件状态。跨越截断处无法推断连续性。

`GET /api/terminals/transcript` 以 `id` 打开终端摘要，标明实际 CLI。任务请求附带 `taskId` 和 `roleId`，服务端核实终端、角色与任务的绑定。常驻 Owner 复用首次启动的任务标签时须核对复用记录、Bot 和工作区。同一终端有多个常驻任期时须按角色和 Timeline 事件区分。

常驻窗口从未归属开始。完整的 `[TASK]`、`[TASK_FOLLOWUP]`、`[HARNESS_NUDGE]` 或绑定 Worker 的 `[RESULT]`、`[BLOCKED]` 可开启本任务片段。核对任务标识及信封内的 `event_id`、`resume_event_id`。其他任务、普通输入、冲突、未知或截断入站、压缩和孤立工具结果终止归属。工具只在同段配对。仅投影本任务的助理与工具步骤，去除继承的模型、供应商和原始工具序号。按查询、任务、角色和可见步骤计算 `revision` 与增量，其他任务的追加不会进入该视图。

运行中缺少可归属步骤时显示「工作中…」。步骤结束后折叠，保留结论。任务说明、追信息、各方消息、正式回报、结单说明和楼层结论采用安全 Markdown，超过三行渲染高度时默认只显示前三行，可展开或收起。
