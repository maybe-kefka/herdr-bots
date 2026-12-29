# 本机 Qwen 嵌入

助手用 CPU 执行 `Qwen/Qwen3-Embedding-0.6B`。在仓根运行以下命令。准备和检索使用同一用户及同一缓存目录。

## 一次性联网准备

以下示例适用于 Linux、Python 3.11–3.14、uv 和 GNU coreutils。`uv sync` 将脚本声明的依赖安装到 uv 的脚本缓存。模型从 Qwen 在 ModelScope 的公开仓库下载，权重约 1.19 GB。先校验再放入缓存。

```bash
(
  set -eu
  uv sync --no-config --no-python-downloads --script .herdr-bots/bots/curator/scripts/embed.py
  dir="${XDG_CACHE_HOME:-$HOME/.cache}/huggingface/Qwen/Qwen3-Embedding-0.6B"
  mkdir -p "$dir"
  cd "$dir"
  fetch_model_file() {
    curl -fsSL --retry 2 "https://modelscope.cn/models/Qwen/Qwen3-Embedding-0.6B/resolve/master/$1" -o "$1.part"
    printf '%s  %s\n' "$2" "$1.part" | sha256sum -c -
    mv "$1.part" "$1"
  }
  fetch_model_file config.json b5bf1f51fc45be473a54718cef92448d90a1be001bf9b9a44b8c7f10a19feaa9
  fetch_model_file tokenizer.json def76fb086971c7867b829c23a26261e38d9d74e02139253b38aeb9df8b4b50a
  fetch_model_file tokenizer_config.json 253153d0738ceb4c668d2eff957714dd2bea0b56de772a9fdccd96cbf517e6a0
  fetch_model_file model.safetensors 0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd
)
```

## 离线调用

```bash
printf '%s' '{"kind":"query","text":"如何恢复删除的文件？"}' |
  uv run --offline --no-config --no-project --no-python-downloads --script .herdr-bots/bots/curator/scripts/embed.py
```

标准输入为单个 UTF-8 JSON 对象。`kind` 取 `query` 或 `document`，`text` 为非空文本。查询自动添加检索指令，文档直接编码。序列截断到 2048 个 token。成功时标准输出为一个 JSON 对象，含 `model`、`dimension`（1024）和 `vector`（L2 归一化浮点数组）。只把 `vector` 写入 `memvid put --embedding-vec` 使用的临时 JSON 文件。

调用方在 `HERDR_MEMORY_NO_EMBED=1` 时跳过助手。始终给 uv 传入以上离线参数，使用标准输入传递文本。uv 或缓存不可用、退出非零、超时或输出无效时，检索继续使用 `memvid find --mode lex`。更新正文时同步标记向量是否有效，避免旧向量参与新正文的排名。
