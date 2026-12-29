# 本机 Qwen 嵌入

助手用 CPU 执行 `Qwen/Qwen3-Embedding-0.6B`。在仓根运行以下命令。准备和检索使用同一用户及同一缓存目录。

## 离线自检

在仓根运行 `node --test .herdr-bots/bots/curator/scripts/check-embed.ts`。这项独立检查使用系统 Python 标准库，核对助手与 JS 适配器的模型约定，并验证禁用嵌入、空缓存和无效输入的处理。Ubuntu CI 的 `verify` 任务会单独运行这项检查，`npm test` 仍可在没有 Python 的环境中运行。实际 CPU 推理按下文准备缓存后验证。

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

## 工作区检索与回填

部署 Bot 或 Team 的 `memory-search.mjs` 单行转出入口时，同步复制完整的 `.herdr-bots/bots/curator/` 并保留相对目录结构。工具发现和执行都从该目录加载共享实现。

`memory-write` 和 `memory-search` 使用 PATH 中的 memvid 2.0.140。助手只在实际检索或需要为正文生成向量时启动。工具为每个 memvid 子进程设置 `MEMVID_OFFLINE=1` 和 `MEMVID_TELEMETRY=0`，所有 `memvid find` 调用固定 `--mode lex`。日常操作在已选定工作区的会话执行。

```bash
bots tools run memory-search --arg query="如何恢复删除的文件？" --json
bots tools run memory-search --input '{"query":"restore","scope":"mv2://case/","layer":"repo","topK":5}' --json
HERDR_MEMORY_NO_EMBED=1 bots tools run memory-search --arg query=backup --json
```

本地 Bot 默认查询共享库和自己的私库。借用或跨仓会话仅查调用工作区共享库，`layer=all` 自动收窄，指定 `layer=bot` 或 `bot` 会报错。只有本地 curator 和未设置 `BOTS_CURRENT_BOT` 的直接操作者可以指定其他 Bot、采集工作区记录或审计 L1。写入要求本地 rw curator 会话。空字符串、空白和格式错误的身份会被拒绝。

`scope` 按 URI 前缀过滤。`engine=hybrid` 表示工具按余弦相似度排列原生 `vec-search` 结果，和 BM25 分别取前 `topK` 条。每条记录的 `score` 是两个列表中 `1 / (60 + 名次)` 的和，名次从 1 开始，缺席计 0。同一库中的同址片段计一次，跨库同址分别计分。`elapsedMs` 是各库返回的词法检索时间之和，端到端耗时还包括本地模型加载和推理。

`HERDR_MEMORY_NO_EMBED=1` 跳过助手。uv 或缓存不可用、超时、输出无效时保留词法路径。向量索引按库独立降级。没有可用的语义命中时返回 `engine=tantivy` 和原 BM25 分数。

写入时向量随正文经 `put --embedding-vec` 存入对应的 `.mv2` 文件。`correct` 先生成 URI，再按原址写入向量并保留来源与权重。用 `action=view` 核对 `extraMetadata` 中的 `curator.model` 和 `memvid.embedding.dimension`。新正文缺少向量时，`put` 标记 `curator.model=missing`，读取端跳过可能继承的旧向量。缓存恢复后，rw curator 可原样重放该 `put` 补齐索引。重复 `correct` 会生成新的订正 URI，重试前应先核对已生成的记录。
