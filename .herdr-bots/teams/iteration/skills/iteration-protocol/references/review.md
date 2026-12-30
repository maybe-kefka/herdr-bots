# 单轴审查契约

`leader` 向两个新上下文各交一份独立 brief。每份包含 round、axis（`Standards` 或 `Spec`）、worktree、branch、base、head、owner、提交列表和精确比较命令。两个 SHA 使用完整提交号。Standards 一份附适用规范与 ADR，Spec 一份附需求、spec 和 issues 的绝对路径。两人审查同一版本，各自独立得出结论。

## 回报

前五行按以下固定格式，运行时替换尖括号。reviewer 是自己的真实 hc 终端 ID。由 `leader` 原样保存到本轮目录的 `review-std.md` 或 `review-spec.md`。每次复审前归档旧结论，保留轮次和修复证据。

```text
axis: <Standards 或 Spec>
reviewer: <终端 ID>
base: <完整 SHA>
head: <完整 SHA>
verdict: <pass 或 needs-fix>

<逐条列出文件与行号、依据、观察到的偏差、影响和期望行为，或给出覆盖范围和通过依据>
```

结论中区分硬性规范、行为缺陷与可选建议。存在未解决的实质问题时为 `needs-fix`。缺少证据、版本漂移或无法完成检查时返回 `[BLOCKED]` 并说明缺口。独立单轴咨询只向请求者回复，不计入其他迭代的验收。
