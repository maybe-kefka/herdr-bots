1. bots resolve 核对 cwd、mode 和 watcher.owner。
2. bots run --bg --async 后记录 target、watcher，pending 表示已排队。
3. 遇 delivery=blocked，由操作者开新终端重新派发。
4. 验收交付物后用 hc get "$HC_TERMINAL_ID" 核实 labels.owner，再用 hc send 发送一次 [RESULT]。
