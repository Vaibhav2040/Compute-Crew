"""Local extractive reader. Accepts unlabeled JSON from squad.mjs --export."""
import hashlib
import json
from pathlib import Path
import sys
from time import perf_counter

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


def checked(root, name, expected):
    path = Path(root) / name
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != expected:
            raise ValueError(f"Unexpected file: {name}")
    return str(path)


def rank(item, tokenizer, session):
    context = item["context"]
    # Convert character offsets to JavaScript UTF-16 units.
    units = [0]
    for char in context:
        units.append(units[-1] + 1 + (ord(char) > 65535))
    scores = {}
    first = tokenizer.encode(item["question"], context)
    for window in [first, *first.overflowing]:
        feeds = {"input_ids": np.array([window.ids], dtype=np.int64),
                 "attention_mask": np.array([window.attention_mask], dtype=np.int64)}
        starts, ends = [a[0] for a in session.run(["start_logits", "end_logits"], feeds)]
        null = float(starts[0] + ends[0])
        offsets = window.offsets
        tokens = [i for i, seq in enumerate(window.sequence_ids)
                  if seq == 1 and offsets[i][1] > offsets[i][0]]
        for left, right in item["sentences"]:
            inside = [i for i in tokens if left <= units[offsets[i][0]]
                      and units[offsets[i][1]] <= right]
            for i in inside:
                j = min(inside[-1], i + 29)
                margin = float(starts[i] + max(ends[i:j + 1])) - null
                scores[left, right] = max(scores.get((left, right), -np.inf), margin)
    if not scores:
        raise ValueError("No source tokens")
    span = max(scores, key=scores.get)
    return [*span, round(scores[span], 5)]


if __name__ == "__main__":
    root = sys.argv[1]
    tokenizer = Tokenizer.from_file(checked(root, "tokenizer.json",
        "fb35154b5c214e4235de078bfd0890777e06bce973689112c1d06a9157ed0288"))
    tokenizer.enable_truncation(512, stride=96, strategy="only_second")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 3
    session = ort.InferenceSession(checked(root, "model.onnx",
        "204a84036a76ec7dafad3a4613f9425316b0308d77ad88326795fef6eb64b718"),
        opts, providers=["CPUExecutionProvider"])
    rows = {}
    for item in json.load(sys.stdin):
        start = perf_counter()
        result = rank(item, tokenizer, session)
        rows[item["id"]] = [*result, round((perf_counter() - start)*1000, 3)]
    json.dump(rows, sys.stdout, allow_nan=False)
