# Evidence evaluation

See the [120-question external benchmark](SQUAD.md) for independent labels. The following sections describe the synthetic tests.

From the repository root run `node backend/eval/run.mjs --check` on Node 24.
The four synthetic mini-papers have 16 answerable and 8 unanswerable questions.
Labels are zero-based sentence indexes or null. No external paper data is used.

| Historical keyword baseline before scope checks | Result |
|---|---|
| Correct first passage on answerable questions | 11/16 (68.75%) |
| Returned a passage despite missing evidence | 3/8 (37.5%) |
| Top quotes exactly matching their source offsets | 14/14 |

A valid quote can still be the wrong evidence. For example, a global median
latency cannot establish the median in Europe. Review the printed failures
before changing retrieval. CI checks for regressions in both hit and false
answer counts. This small development set cannot establish real-paper quality.

## Compare with a live model

Use a local Ollama server with its OpenAI-compatible endpoints enabled on port
11434. Example setup on a machine with Ollama installed and running

```sh
ollama pull nomic-embed-text
ollama pull qwen2.5:3b
EVIDENCE_EMBED_MODEL=nomic-embed-text EVIDENCE_CHAT_MODEL=qwen2.5:3b node backend/eval/run.mjs --live
```

The live mode runs both methods. Missing models, network errors, malformed
responses and invalid citation offsets fail the run. Only a completed semantic
report counts as a comparison. The separate llama.cpp run below uses different models.
Record model digests, machine configuration and cold versus warm runs.
Timing covers sequential in-memory retrieval including any model calls,
excluding PDF downloads, extraction and HTTP routing. Nearest-rank p50 and
p95 are diagnostic only. This is not a load test or an estimate of production cost.

## Reproduce the two-model run with Docker

From the checkout run `bash backend/eval/live.sh` with Docker, curl, Node 24
and port 11434 free. This downloads both models into a disposable container.
The script prints a temporary output directory with the machine details,
model digests and a JSON array of the two reports. The first question includes
model startup. Image and model tags can change, so compare recorded digests.
The development branch runs this job when the live workflow file changes.
Only completed runs upload the evidence-comparison artifact.

## Recorded local inference run

[Results and individual failures](local-results.json) use llama.cpp b6500
on a Linux CPU (AMD EPYC 9V74, Node 24.24.0). The script starts separate
loopback servers on 8081 and 8082. It uses three embedding threads and four
selection threads. Server startup is excluded. Every question re-embeds the
short synthetic text. This run made 18 chat selection calls for 24 questions.
Six questions had no candidate above the cosine floor. No paid API was used.

Use the [llama.cpp release](https://github.com/ggml-org/llama.cpp/releases/tag/b6500)
and download the following models outside the repository.

| File | SHA-256 |
|---|---|
| [MiniLM Q4_K_M](https://huggingface.co/second-state/All-MiniLM-L6-v2-Embedding-GGUF/blob/main/all-MiniLM-L6-v2-Q4_K_M.gguf) | 2ec4cee28a27a9c973d5f5230930d6ef6e52694bd2bc71be26a9bef5b1d755e6 |
| [Qwen2.5 Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/main/qwen2.5-0.5b-instruct-q4_k_m.gguf) | 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db |

```sh
export LLAMA_SERVER=/path/to/llama-server
export EMBED_GGUF=/path/to/all-MiniLM-L6-v2-Q4_K_M.gguf
export CHAT_GGUF=/path/to/qwen2.5-0.5b-instruct-q4_k_m.gguf
bash backend/eval/llama.sh > results.json
```

The evaluation uses the same 24 development cases as the browser lab. Do not
interpret this as an independent quality estimate. For an existing pair of
servers set EVIDENCE_RUNTIME=llama.cpp and supply both model aliases in the
application environment. The default runtime remains Ollama.

Run bash backend/eval/llama.sh --scope with the same model settings for the targeted synthetic regression set. Compare scope-before.json and scope-after.json. The original 24-question results after filtering are in guarded-results.json.
