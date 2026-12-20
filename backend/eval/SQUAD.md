# Can the retriever tell when evidence is missing?

This experiment uses the [Stanford SQuAD 2.0 development set](https://rajpurkar.github.io/SQuAD-explorer/) (Rajpurkar, Jia and Liang, 2018). The annotations were collected independently of Compute Crew. Each system receives the same question and its assigned Wikipedia paragraph. This tests passage selection within a document. It does not measure paper discovery, generated answers, browser MiniLM alone or scientific accuracy.

## What changed on the same questions?

The [comparison table](../../README.md#retrieval-benchmark--120-questions) covers 115 paragraphs across 35 articles. Both methods located the answer on 21 questions. MiniLM plus Qwen added 18 hits and lost six keyword hits, a net gain of 12. On unanswerable questions the AI pipeline introduced 17 unsupported matches and avoided three keyword errors, a net increase of 14.

| Method | Hit | Wrong passage | Miss | Unsupported | Correct abstention |
|---|---:|---:|---:|---:|---:|
| Keyword | 27 | 1 | 32 | 21 | 39 |
| MiniLM + Qwen | 39 | 11 | 10 | 35 | 25 |

For an example of an exact quote that fails the evidence test, inspect semantic row `5a1c8e0bb4fb5d00187146c6`. The passage is present at the recorded offsets, yet the dataset labels the question unanswerable. Before promoting semantic retrieval to the default, evaluate a stricter abstention rule on a separate sample.

## Reproduce the comparison

From the repository root, use Node 24 and the [llama.cpp b6500 model paths and checksums](README.md). The runner checks the dataset digest before inference. It disables the cloud fallback.

```sh
curl -fL https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json -o /tmp/dev-v2.0.json
node backend/eval/squad.mjs /tmp/dev-v2.0.json > keyword.json
bash backend/eval/llama.sh --squad /tmp/dev-v2.0.json > comparison.json
```

The [runner](squad.mjs) sorts question IDs by SHA-256 of `crew-v1:` followed by the ID. It takes the first 60 from each answerability class and interleaves them by hash. The fixed sample avoids picking examples based on model outputs. The class balance is artificial and the development data may have appeared in model training.

## How to read the raw rows

[Results](squad-results.json) include the dataset hash, runtime and a row per question per method. Look up the ID in the downloaded dataset. Offsets are zero-based UTF-16 code units with an exclusive end. The runner converts annotated code point offsets and verifies each source span before scoring.

| Outcome | Interpretation |
|---|---|
| hit | Top passage contains at least one complete annotated answer at its original position |
| wrong | Top passage misses every annotated span on an answerable question |
| miss | No passage returned for an answerable question |
| unsupported | Passage returned on an unanswerable question |
| abstain | No passage returned on an unanswerable question |

A quote passes the integrity check only if slicing the original paragraph reproduces it exactly. A matching span can still lack context. This metric favors longer passages and differs from SQuAD exact match and token F1.

Latency is elapsed time per sequential retrieval on an AMD EPYC 9V74 CPU, including local model requests and fresh embeddings. Percentiles use nearest ranks over all 120 requests, including abstentions. Model startup, dataset loading and validation are excluded. This is one local run and timings will vary.
