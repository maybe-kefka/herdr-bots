# herdr-bots

Board 汇集多个工作区的任务与会话。用户可以持续跟进一项工作，即使负责它的会话发生变化。

## Language

### 工作区与参与者

**Workspace**（工作区）
一组共同管理的 Bot、Team 和本地协作记录所属的范围。

**Default Workspace**（默认工作区）
Board 优先展示其 **Handler** 并从中选择 **router** 的 **Workspace**。初始值来自启动 Board 的工作区。

**Context Subject**（上下文主体）
独立拥有规则、记忆、技能与工具的仓库、Bot、Team 或团队角色。

**Handler**（任务处理器）
在一个确定的 **Workspace** 中声明了处理能力和会话方式、可承接 **Task** 的 Bot。常驻处理器可服务多项任务，独占处理器为每项任务使用专属会话。

**supervisor**（项目主管）
负责项目开发、审查与发布协调的常驻 **Handler**。

**router**（路由器）
**Default Workspace** 中为单项 **Task** 选择处理器、澄清意图或拆分跨仓工作的独占 **Handler**。

**coordinator**（项目协调者）
负责单个项目一轮迭代交付的团队 leader 基底。

### 任务与交接

**Task**（任务）
用户发布并可持续跟进的一项工作，有独立的参与记录、附件和 **Timeline**。

**Owner**（任务负责人）
一项 **Task** 在同一时刻至多一位的决策者，负责接收跟进、征询用户、安排执行、移交和结单。
_Avoid_ 将终端的启动者一概称为任务负责人。

**Worker**（任务执行者）
在某一 **Owner** 任期内受托执行工作的 Bot 或 Team，向其启动者回报结果或阻塞。

**Handoff**（任务移交）
将 **Task** 的决策权交给下一位 **Owner** 的交接。已派出的 **Worker** 保留原任期与回报关系。

**Ask**（征询）
需要用户作答的一次请求。与 **Task** 关联的征询在收件箱和该任务中共享同一份答复。

**Timeline**（时间线）
单项 **Task** 的有序记录，包含对话、**Ask**、负责人变更与任务专属的执行进度。

**Task Feed**（任务流）
跨工作区浏览、筛选与打开 **Task** 的入口。
