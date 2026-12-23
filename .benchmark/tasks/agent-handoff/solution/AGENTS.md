1. 先用 bots resolve 预览，核对 cwd、mode 和 watcher.owner。
2. 用 bots run --bg --async 启动，记录 target 和 watcher，pending 仅表示已排队。
3. 遇 delivery=blocked，由操作者在原终端处理，等待原 watcher 恢复。
4. 验收交付物后用 hc get "$HC_TERMINAL_ID" 核实 labels.owner，再用 hc send 向该终端发送一次 [RESULT]。
