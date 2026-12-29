# /// script
# requires-python = ">=3.11,<3.15"
# dependencies = ["torch==2.10.0", "transformers==4.57.6"]
#
# [tool.uv.sources]
# torch = { index = "pytorch-cpu" }
#
# [[tool.uv.index]]
# name = "pytorch-cpu"
# url = "https://download.pytorch.org/whl/cpu"
# explicit = true
# ///
"""Encode one memory document or search query on the local CPU."""

import json
import os
import sys
from pathlib import Path

MODEL = "Qwen/Qwen3-Embedding-0.6B"
QUERY_PREFIX = "Instruct: Given a search query, retrieve relevant passages that answer the query\nQuery: "
MAX_TOKENS = 2048


def read_request():
    try:
        request = json.load(sys.stdin.buffer)
    except (ValueError, RecursionError):
        sys.exit("Invalid embedding request")
    if not isinstance(request, dict) or request.get("kind") not in ("query", "document"):
        sys.exit("Invalid embedding request")
    text = request.get("text")
    if not isinstance(text, str) or not text.strip():
        sys.exit("Invalid embedding request")
    return request["kind"], text


def encode(model_dir, text):
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
    import torch
    from transformers import AutoModel, AutoTokenizer

    torch.set_num_threads(min(torch.get_num_threads(), 4))
    tokenizer = AutoTokenizer.from_pretrained(model_dir, local_files_only=True)
    model = AutoModel.from_pretrained(model_dir, local_files_only=True, use_safetensors=True).cpu().eval()
    inputs = tokenizer(text, truncation=True, max_length=MAX_TOKENS, return_tensors="pt")
    with torch.inference_mode():
        # Qwen3 embeddings use the last token of each unpadded sequence.
        last = model(**inputs, use_cache=False).last_hidden_state[0, -1].float()
        vector = torch.nn.functional.normalize(last, dim=0)
        if not torch.isclose(vector.norm(), torch.tensor(1.0)):
            sys.exit("Invalid embedding vector")
        return vector.tolist()


def main():
    if os.environ.get("HERDR_MEMORY_NO_EMBED") == "1":
        sys.exit("Embedding disabled")

    kind, text = read_request()
    cache = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    model_dir = cache / "huggingface" / MODEL
    if not model_dir.is_absolute() or not (model_dir / "model.safetensors").is_file():
        sys.exit("Local embedding model unavailable")

    try:
        vector = encode(model_dir, QUERY_PREFIX + text if kind == "query" else text)
    except Exception:
        # Tokenizer errors may contain private input.
        sys.exit("Local embedding failed")
    json.dump({"model": MODEL, "dimension": len(vector), "vector": vector}, sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()
