# When an exact quote gives the wrong answer

**Compute Crew · Engineering case study · Vaibhav Patel**

[Try the research workspace](https://compute-crew.sugaryhinny1026.chatgpt.site) · [Replay the benchmark](https://compute-crew.sugaryhinny1026.chatgpt.site/#performance) · [Explore the architecture](README.md#architecture)

> **Question** — What was the median latency in Europe?<br>
> **Retrieved passage** — “Median latency was 42 milliseconds.”

The sentence appears word for word in a [synthetic test document](backend/eval/cases.json). The document never mentions Europe. Both early retrieval methods [returned the passage](backend/eval/local-results.json), and both passed the check that the quote matched its source.

That failure changed how I evaluated Compute Crew. I kept the source check and added a second question to every experiment. **How often does the system offer evidence when the document cannot answer the question?**

## From summarization to evidence retrieval

I worked on backend services and API integration for the [original team project](README.md#project-history), a distributed research article summarizer. My work on this fork extends the project with passage retrieval, source highlighting, a local job pipeline and a dashboard where readers can inspect the results.

I split the system into two paths so someone opening the demo can try it without running a cluster.

| Where it runs | What happens | Why |
|---|---|---|
| Public browser | Keyword search runs by default. Optional MiniLM ranks passages on the device. Selecting a citation highlights its source. | Readers can inspect pasted abstracts locally. The roughly 33 MB model and runtime download happens only when needed. |
| Public Render service | Express searches arXiv. A Redis-compatible Valkey cache holds public paper metadata for ten minutes. | Repeat searches can avoid another upstream request. If the cache fails, the service can still query arXiv. |
| Local environment | Kafka workers process jobs using Redis for state and result caching. Separate evaluation scripts compare retrieval models. | I can measure queue behavior and model quality separately without paying for an always-on broker or model server. |

## The small test gave me too much confidence

I added a [qualifier check](backend/evidence.mjs) that looks for restrictions such as location or time in the candidate passage. In the 24-question development set, unsupported MiniLM + Qwen matches fell from four to zero on eight unanswerable questions. The system still found 14 of 16 correct passages.

On [120 questions from Stanford SQuAD 2.0](backend/eval/SQUAD.md), that same pipeline returned passages for **35 of 60 unanswerable questions**. A rule that catches a missing place name can still accept a sentence about the right subject that never answers the question.

I used those 120 questions to choose a cutoff for a separate, local RoBERTa reader. It scores potential answer spans against the option of returning no answer. I fixed the cutoff at 3, excluded every paragraph from the first sample and evaluated all three methods on 200 additional questions.

### Results on the same 200 questions

| Method | Correct passage out of 100 answerable | Unsupported passage out of 100 unanswerable |
|---|---:|---:|
| Keyword | 53 | 41 |
| MiniLM + Qwen | 64 | 69 |
| RoBERTa with cutoff 3 | **84** | **8** |

A correct passage had to contain a complete annotated answer at its original position. The reader declined 16 answerable questions. All 92 passages it returned matched the source exactly, including the eight unsupported ones.

**What did rejection alone contribute?** Without a cutoff, the same reader ranked a sentence first for every question. Applying the cutoff removed 92 unsupported passages, three incorrect passages on answerable questions and 13 correct passages. Switching from MiniLM + Qwen also changed the model, so that comparison alone cannot isolate the effect of rejection.

Try this in the [dashboard](https://compute-crew.sugaryhinny1026.chatgpt.site/#performance). Move the cutoff from 3 to 5. Correct hits drop from 84 to 77 while unsupported matches stay at eight. This is a replay of stored scores. The validation run used 3 throughout.

**Release decision.** RoBERTa remains experimental. It was trained for SQuAD, which uses Wikipedia passages. Before changing the public default, I would test the reader on research abstracts with independently labeled questions about populations, methods and study limitations.

[Reproduce the experiment](backend/eval/VALIDATION.md) · [Inspect individual scores](backend/eval/validation-results.json)

## What caching changed

A second experiment asked how quickly a client could retrieve a result through the distributed path. The [API stores the input in Redis](backend/jobs/core.mjs) and sends a job ID through Kafka. The worker checks a cache scoped to the owner, input and model settings. Even a cache hit travels through Kafka and waits for the client to poll.

Eight concurrent clients submitted 6,000 short keyword jobs to one local worker. All returned the expected quote and cache status. Timings cover HTTP submission through observed completion.

| Local workload | Jobs per second | Median | 95th percentile |
|---|---:|---:|---:|
| 3,000 fresh inputs | 591.9 | 14.64 ms | 21.53 ms |
| 3,000 cached results | 790.5 | 7.06 ms | 19.41 ms |

The median fell **51.8%**, while the 95th percentile fell only **9.9%**. The slowest requests still paid queue and polling costs. The experiment did not isolate the time spent in each stage.

There is also an ordering effect worth investigating. Fresh throughput rose from 493 jobs per second in round one to 708 in round three. Fresh batches always ran first. For a follow-up, I would warm both paths, randomize batch order and time queue wait, worker execution and polling separately.

This benchmark predates session enforcement and excludes model inference and public network traffic. It cannot predict the capacity of the live search service. The local tests used no paid model API calls. Hardware and electricity costs were unmeasured.

[Queue setup and Grafana dashboard](backend/jobs/monitoring/README.md) · [Batch records](backend/jobs/monitoring/results/batches.ndjson) · [Raw timings](backend/jobs/monitoring/results/timings.ndjson)
