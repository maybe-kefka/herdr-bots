# 阻塞与补充

当授权、外部访问、业务优先级或目标仓明确要求的用户决定缺失时，`worker` 通过 `bots reply --blocked` 上报 `leader`；`leader` 无法自行查证时，当届运行中的任务绑定 Worker 直接用 `board ask` 向用户确认。需向原启动者上报阻塞时，任务绑定 Worker 用 `board reply --blocked`，普通委托在本轮目录写 `blocked.md` 并用 `bots reply --blocked` 一次列全回报直接上级。审查者只返回文本。

```text
[BLOCKED] scope=<轮次> | ref=<绝对路径>/blocked.md
阻塞原因与现有证据
缺少的事实、无法自行裁决的原因及受影响的验收项
已完成的工作、仍可推进的部分与恢复点
```

工具故障、验证失败和缺少审查结论各自按真实状态记录，保留证据和当前 SHA，未解决时保持未完成。
