# Session adapters

Review workspace code before registration. Board loads it with Node privileges. For [Event Flow](board.md#execution-steps) and drawer summaries, pair `session-observability` with `observability`.

1. Bind `input.launchId` (UUID v4) at launch. Custom `matchTerminal` should synchronously check `argv`, `status?.app`, `cwd`, `createdMs` and labels (`kind=agent`, `bots.cli`, `bots.home`, `bots.launch_id`).
2. `locateSession` returns `{root,path,identity}` from `readHead(root,path)` for one proven file or `null`. Bound custom searches to the registered workspace.
3. `parseSession` rechecks `file.head` (128 KiB), reads `file.body` (8 MiB tail) and returns `CanonicalTranscript` with actual `cli` and last `limit` entries. Preserve user boundaries and truncation. Reset tool pairing on input or compaction. Mark orphan results. Both file methods may be async.

Built-ins verify argv, labels and reported app. Pi checks cwd, `--session-id`, `--session-dir` and the first `[TASK]` for dedicated runs (`task-runs/<UUID>` or Team role dirs). Continuations retain native selection. Codex checks cwd and creation time for nearby rollouts with the developer `<launch_id>`. AGY checks creation time and binds through `SessionStart` or `PreToolUse` in `runtime/agy-sessions/`.