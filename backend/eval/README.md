# Evidence evaluation

From the repository root run `node backend/eval/run.mjs --check` on Node 24.
The four synthetic mini-papers have 16 answerable and 8 unanswerable questions.
Labels are zero-based sentence indexes or null. No external paper data is used.

| Keyword baseline on Node 24.24.0 | Result |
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
report counts as a comparison. No live model scores have been measured yet.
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
