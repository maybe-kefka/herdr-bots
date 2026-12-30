# 终端与交接（iteration 专属约定）

通用会话纪律（`bots exec`、`bots reply`、`bots send`、`bots close`）见内置 `session-rules.md`。任务绑定的 `leader` 按 `board-session-rules.md` 执行，当届运行中可用 `board ask` 征询用户。

## 启动前与派发

- 工作树、过程目录与 brief 均使用绝对路径；每轮取唯一短标识 `ROUND`（小写字母/数字/连字符，给终端名前缀留出 32 字符内空间），检查 `hc ls --label "scope=$ROUND" --json` 确认无并发写者。
- 用 `bots team show "$BOTS_CURRENT_TEAM"` 核对角色与 `BOTS_TEAM_SPAWN`。每次派发先 `bots resolve` 核对角色、`mode`、工作树、启动配置、`cliCommand.trust`、scope 与 `watcher.owner`，再以相同参数执行 `bots run`：

```bash
args=(--role "$ROLE" --bg --async --name "$NAME" --mode "$MODE" --cwd "$WT" --scope "$ROUND" --brief "$BRIEF" --task "$TASK")
bots resolve "${args[@]}" --json
bots run "${args[@]}"
```

- 派发后登记 `target` 与 `watcher` 真实 ID；遇到 `delivery=blocked` 由操作者处理原终端提示，恢复 idle 后自动投递一次（默认 `--blocked-timeout 300`）。派发或投递异常先 `hc get` / `hc read` 核对原目标再决定补投。

## 汇报与回收

- **汇报链路**：`worker` / `standards-reviewer` / `spec-reviewer` → `leader` → 直接上级（`supervisor` / 用户）。`leader` 验收清理完毕后发一次 `[RESULT] scope=<轮次> | head=<完整 SHA> | ref=<交付记录> | <验收结果与限制>`；缺外部决定时按 [blocked.md](blocked.md) 发 `[BLOCKED]`。
- 任务绑定的 `leader` 用 `board reply --result` 或 `board reply --blocked` 向原启动者回报。普通委托用 `bots reply --result` 或 `bots reply --blocked`。
- **审查回执例外**：`standards-reviewer` 与 `spec-reviewer` 按 [review.md](review.md) 返回固定五行头与正文原始文本（不套 `[RESULT]` 信封），通过 `bots send <owner> "<完整报告>"` 回报一次后等待回收。
- **回收**：`leader` 用 `bots close <target...> [--tree]` 回收自己创建的全部 `worker` 与审查子终端，清理全部临时 worktree 与临时分支，保留待合并集成工作树、集成分支与过程记录。
