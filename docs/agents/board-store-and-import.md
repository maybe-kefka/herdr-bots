# Board 单库、`--store-home` 与显式多库导入

本页记录 [ADR 0009](../adr/0009-collab-domain-and-execution-graph.md) Phase 2b 的实现契约与操作边界。用户速查见 [Board 参考](../../skills/herdr-bots/references/board.md)。

## 唯一协作库（storeHome）

- `storeHome` 是宿主目录，其 `.herdr-bots/runtime/board/board.db` 是该宿主唯一的协作库；在线实例、绑定任务会话与离线命令都指向同一库。所有注册 Workspace 的 Task、Ask、Artifact、投递记录与收据都在此库。
- `workspaces` 行保存稳定工作区身份：`workspaceIdFor(canonicalPath)`。记录归属的 `home`/`workspace` 由宿主库 `workspaces.canonical_path` 关联得出（Task 范围经 `tasks.workspace_id`），不信任调用方传入的任意路径作为库位置。
- 注册、注销与切换默认工作区只修改宿主库的 `workspaces`/`registry` 关系：不在目标目录建库、建目录或写文件，也不移动或删除数据。
- 注销把行标记为 `registered=0`，保留全部数据、身份与默认/注册历史；被引用记录仍可按 id 读取并出现在全局列表。宿主自身不可注销。注销后的目录不能作为目标工作区执行写入或目录类 API（返回未注册错误）；全局列表与按 id 读取保留。
- 未导入的独立工作区库不会因注册而进入宿主全局收件箱或制品页。每个独立目录的旧库只在本目录自己的宿主中生效，须按下文显式导入。
- 只读/列表/统计/查找 API 在目标目录无库时绝不创建 `board.db`、WAL/SHM 或目录：目录不存在、无 `.herdr-bots`、或有 `.herdr-bots` 但无库且无 legacy 源时返回空结果；存在 legacy JSON 或数据库版本不是 3 时保留显式迁移拒绝错误（含 `board migrate --dry-run --json` 指引），且不修改任何字节。首次创建 Task/Ask/Artifact 等写入、Board 启动与显式迁移仍可创建 v3 库。

## `--store-home` 与调用工作区

- `board task|ask|inbox|artifact`（父命令或子命令位置均可）与 `board migrate` 支持显式 `--store-home <dir>`。
- `--home <dir>` / `-g|--global` 决定调用工作区上下文（Handler 目录、默认范围、记录归属与 `--cwd` 校验）；`--store-home` 只指定协作库宿主。显式 `--store-home` 与 `--home`/`-g` 互不覆盖。
- 路径规范化：支持 `~` 与相对路径（相对调用 cwd 解析），末尾为 `.herdr-bots` 时取其父目录；空值、NUL 或非目录（已存在时）报错。
- 未传 `--store-home` 时推导顺序：绑定任务会话的启动 `storeHome`（来自 `BOTS_TASK_DIR`/`HERDR_BOTS_HOME`）→ 显式 `--home`/`-g` → 调用工作区规则解析出的 home。
- 绑定任务会话（`BOTS_TASK_DIR`）固化启动 store；任务 id 取 `BOTS_TASK_ID` 或目录名。CLI 校验绑定 store 与解析结果一致、任务目录等于该 store 的 `boardTaskDir(taskId)`、任务存在。绑定会话显式传入不同 `--store-home`（含只读命令）一律拒绝并报错（`Bound task store is <store>, not <requested>`）；不得借 `--home` 改变存储宿主。跨宿主显式 `--store-home` 仅适用于非绑定独立 CLI。绑定期间 `--home` 可指向另一注册工作区用于工作区上下文，读写仍落在任务所属宿主。
- 借用：调用工作区 B、`--store-home` 指向宿 A 时，在 A 的库读写并归属 B；B 必须已在 A 注册（或宿主自身）。未注册工作区的读写/列表返回 `not registered` 错误且不在 B 建库。
- 显式 `--store-home` 指向不存在或非目录：写命令与启动命令报告 `Store home directory not found` 等错误且不创建目录；只读枚举返回空且不创建目录。
- 离线路径直接使用解析后的 storeHome（单库查询/写入）；在线发现用 storeHome 定位或启动宿主 Board，并在连接后把调用工作区注册进宿主关系（不创建调用目录内 DB）。在线 REST 业务请求由已认证 Board 决定宿主，只选择工作区/任务范围，不因 `--store-home` 切换实例。

## `board migrate`：原地迁移与显式多库导入

未传 `--import-from`/`--manifest` 时保持既有原地迁移行为（`--home`/`-g`/`--store-home` 选目标，0→1→2→3 单事务、`--dry-run`、`--fingerprint`、`--json`）。

### 选项与清单

- `--import-from <dir>` 可重复；`--manifest <file>` 指定 JSON 清单；`--dry-run` 只读预演；`--json` 输出稳定 JSON 报告；`--fingerprint <hash>` 要求组合指纹一致；`--store-home <dir>` 指定目标宿主（缺省用 `--home`/`-g` 解析出的 home）。
- 源路径可为工作区 home 或 `.herdr-bots` 目录，规范化与去重后合并 `--import-from` 与清单 `sources`。清单相对源路径相对清单文件所在目录解析。
- 清单格式：`{ "sources": ["<dir>", ...], "fingerprint"?: "<sha256>" }`。未知属性、非法类型、空 `sources` 均报错。
- 源库位于 `<source>/.herdr-bots/runtime/board/board.db`。盘点在 `os.tmpdir()` 私有目录的只读一致快照（DB+WAL）上完成，不改原库字节或 mtime，不建边车、不归档、不出队。
- `sourceId = "src-" + sha256(canonical source home)` 的前 16 位十六进制。单源 `fingerprint` 覆盖源身份与 DB/WAL 字节；报告顶层 `fingerprint` 为按 `sourceId` 排序后各 `sourceId:fingerprint` 的组合哈希。`--fingerprint` 或清单 `fingerprint` 不一致记为 `fingerprint_mismatch` 冲突并阻断。

### 预演与阻断

- `--dry-run --json` 始终退出码 0 并输出可解析报告（即使 `blocked: true`）；人读摘要列出源、计数、冲突与阻断原因。
- 报告字段：`kind`, `database`, `targetHome`, `dryRun`, `sources[]`, `fingerprint`, `conflicts[]`, `blocked`, `blockedReasons[]`, `globalInboxScopeImpact { note, workspaces[] }`, `target { database, exists, willCreate, version, counts, estimatedCounts, workspaces[] }`, `planned { inserted, skipped, byTable }`, `imported`, `skipped`, `archived`, `resumed`, `executed`, `importedByTable`, `skippedByTable`, `attachments { total, prepared, reused }`, `closure { counts, attachments }`, `warnings[]`。
- 每个 `sources[]` 含 `input`, `home`, `sourceId`, `database`, `fingerprint`, `version`, `status`（`ready`/`blocked`/`archived`/`pending_archive`/`missing`）, `counts`, `scopeCounts`, `workspaces[]`, `activeTerminals[]`, `activeTaskContexts[]`, `inflightQueue[]`, `unknownDeliveries[]`, `taskFiles { total, upload, missing[] }`, `deliveryBatches`, `conflicts[]`, `blockedReasons[]`, `archived`, `backupDir`, `completed`, `pendingArchive`, `staleLock`。
- `globalInboxScopeImpact` 说明独立库不会随注册自动进入宿主全局视图，并逐工作区列出将并入的 tasks/asks/artifacts/files 估算。
- 阻断条件汇总到 `blocked` 与 `blockedReasons`；任一冲突或阻断使整组导入全有或全无：
  - 无法读取或不受支持：库缺失、空库、损坏、版本不是 3、表形未知；
  - 标识与命名冲突：目标已有同 ID 不同内容、跨源同 ID 不同内容、同范围同名制品跨库冲突（给出双方 ID/源与改名/保留建议）、收据 hash 与内容不符、工作区身份映射冲突；
  - 悬空引用：Task `parentTaskId`、`task_artifacts`、`ask_artifacts`、`task_files`、缺失或越界附件文件、无效附件存储名；
  - 活动写入与投递疑点：源 `server.json` 存活 PID、投递 holder 存活、活动锁文件、活跃冻结锁、未完成 `delivery_queue`（`queued`/`delivering`/`pending`/`sending`）、Ask `delivering`/`queued`/pending、Timeline `queued`、`unknown` 投递、未结束 Task 中当前任期的 running Worker。
- `execute` 在阻断或指纹不匹配时非 0 退出并零写入（源与目标文件集合、字节、mtime 不变）；`--json` 时仍输出阻断报告。

### 执行、收据、归档与续做

- 执行前复核指纹与阻断项，并为每个源获取独占冻结锁 `.herdr-bots/runtime/board/import.lock`（记录 PID、token、`sourceId`、`fingerprint`、时间与归档目录）。活跃锁、无效锁、不匹配的陈旧锁或并发源变化拒绝导入；PID 已退出的匹配陈旧锁可接管。执行结束在 `finally` 释放。
- 附件先于数据库事务准备：按 `task_files` 校验上传文件路径与内容；复制到目标 `tasks/<id>/files/`（临时文件 0600 后 rename，目录 0700）。目标已有同内容文件幂等复用，不同内容记为 `attachment_conflict` 阻断。失败清理本次新建且未引用的文件。
- 目标库外层 `BEGIN IMMEDIATE` 单事务原子导入；目标库不存在时创建 v3 库与宿主 `workspaces` 行。源工作区身份补齐（未注册写 `registered=0`，不覆盖宿主已注册状态与路径）；按父后子插入 tasks + task_files + task_artifacts、asks + ask_artifacts、artifacts（保留 id、name、read_token、updated_at、scope，归属归一到所属 Workspace 规范路径）、active_task_contexts 与非活动投递历史。提交前断言 `foreign_key_check` 为空、`integrity_check` 为 `ok`、计数与闭包和预演一致；失败整事务回滚且不删源。提交后重开复核。
- 收据复用 `legacy_imports(table_name, id, hash)`：`table_name = "import:<sourceId>:<logical>"`，`logical` 为 `task|task_file|task_artifact|ask|ask_artifact|artifact|active_context|delivery_queue|delivery_batch`；`id` 为原始行主键（复合键以稳定分隔符规范化），`hash` 为规范化内容 sha256。目标已有相同内容且收据一致时跳过；同 ID 不同内容无收据视为冲突；收据 hash 与源内容不符阻断。
- 提交成功后把源 `board.db`（含 `-wal`/`-shm`/`-journal`）移入 `<source>/.herdr-bots/runtime/board/import-archive/<timestamp>-<sourceId>/`（目录 0700；时间戳去除 `-:.`；写入含源指纹、文件 sha256、计数、工作区映射与导入收据摘要（`receipts { count, hash }`）的 `manifest.json`），并在目标 `legacy_archive` 记录 `source = "import:<sourceId>"` 的归档收据；源附件保留原位。归档失败保留 `.herdr-bots/runtime/board/import.archive.json` 标记供续做。
- 跨文件/进程中断后可重跑同一命令：盘点与指纹在 live 源目录与归档目录之间逐文件合并解析 `board.db`/`-wal`/`-shm`/`-journal`（同一逻辑文件 live 优先；两侧内容不同记为 `archive_conflict` 阻断），非空 WAL 与 board.db 分处不同目录时复制到私有临时快照（0700/0600，finally 清理，源零写入）后只读打开，因此指纹与归档前 marker/lock/收据一致；续做完成剩余文件移动、`manifest.json`、归档收据并移除 marker。已提交收据跳过已导入行、已存在同内容附件复用、已完成归档返回 archived 计数且不重复归档；全部完成时 `imported=0`、`archived=0`、`resumed=true`、退出码 0；报告含 `sources[].archived`/`backupDir`。

## 全局查询与分页

- `GET /api/items`：保留既有 `home`/`id` 过滤，新增可选 `status=open|answered|all`（默认 `all`）、`workspaceId`（或 `home` 解析为已注册工作区身份，两者冲突 400；同时覆盖该工作区的 workspace 范围与 task 范围 Ask）、`limit`（整数 1–200，超限/非法 400）与 `cursor`（需同时传 `limit`）。排序 `(createdAt DESC, id ASC)`；返回 `items`、`nextCursor`（末页 `null`）与 `hasMore`。非法游标或过滤指纹不匹配返回 400；未注册 `home` 过滤返回空页。不传 `limit` 时返回完整有序列表（`nextCursor: null, hasMore: false`）。
- `GET /api/artifacts`：保留 `home`/`workspaceId`/`taskId`，支持相同 `limit`/`cursor` 与响应 `nextCursor`/`hasMore`；排序 `(updatedAt DESC, id ASC)`；`home`/`workspaceId` 过滤匹配该工作区的 workspace 范围与 task 范围制品。未注册 `home` 返回 400；不传 `limit` 时返回完整有序列表。
- 分页查询按索引计划执行，单页 SQL 次数与查询计划形状不随注册工作区数量增长；复用既有 v3 索引（本轮未新增索引；`user_version` 仍为 3）。缺失可读库时返回空页。

## 后台 Board 持久错误日志

- 后台（`board --bg`、`board web` 或 detached 进程）把启动失败、未捕获异常、未处理拒绝、信号与 stderr 追加到 `<home>/.herdr-bots/runtime/board/board.log`；目录 0700、文件 0600。前台模式仍使用终端输出。
- 日志有界：单文件上限 256 KiB（`BOARD_LOG_MAX_BYTES`），超过轮转为 `board.log.1` 并保留一份备份，写入带锁避免并发损坏；写入前脱敏 server token、Bearer/Cookie/Authorization、URL 与 JSON 中的 token/密码/密钥。崩溃记录含时间、阶段、错误消息与栈。
- 健康等待超时/启动失败的错误文本附带日志路径与最近摘要（合并主日志与备份，最多 40 行且截断到 4000 字符，折叠控制字符并脱敏）；正常停止保留日志文件。

## 受管会话共享投递根（`BOTS_TRANSPORT_ROOT`）

- 受信任启动扩展为受管会话注入绝对路径 `BOTS_TRANSPORT_ROOT`（`plan.childEnvVars` 在 `BOTS_*` 清理后写回）：绑定任务会话使用启动固化的 task `storeHome`，其余受管会话使用调用方 home；拒绝相对路径、控制字符或 NUL，并从调用方解析为绝对路径，不由 cwd 推断。
- `@herdr-bots/hc` 在该根下的 `.herdr-bots/runtime/deliveries/` 统一解析投递日志、按目标串行队列、收据、等待与清理；holder 进程与子进程使用同一根。未提供根且无旧 home 时保持原 `<home>/.herdr-bots/runtime/deliveries` 行为。
- 协作发布器（Outbox、`publishHcDelivery`、Board 投递、worker/owner delivery、Ask 投递）与同一受管会话的普通 `bots send`/`bots reply`/`bots close` 共用该根，因此混发消息按目标共享单一 FIFO；不同根的独立宿主队列互不共享，不宣称跨宿主全局 FIFO。纯编排入口不引入 Board/collab 依赖。
