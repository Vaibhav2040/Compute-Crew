# Compute Crew

**Find the passage behind a research claim.** Search an abstract, inspect the matching sentence in context, and compare it with another paper. The evaluation lab shows where a correctly quoted sentence can still be the wrong answer.

[Try the public demo](https://compute-crew.sugaryhinny1026.chatgpt.site) · [Explore performance](https://compute-crew.sugaryhinny1026.chatgpt.site/#performance) · [Read the engineering case study](CASE_STUDY.md) · [Watch the 38-second walkthrough](https://compute-crew.sugaryhinny1026.chatgpt.site/walkthrough.mp4) · [Inspect the model results](backend/eval/guarded-results.json)

## Try it in a minute

1. Open **Discover**, select the AR-RAG paper and search for `benchmarks`.
2. Select **Show context** to highlight the quote within the original abstract.
3. Open **Lab**, run the 24 questions and inspect the example about European latency. A study-wide median does not establish a regional result.

**Search local** filters a starter collection of 20 arXiv abstracts and any papers you add. **Search live arXiv** sends the search query to the [Render search API](https://compute-crew-search.onrender.com/healthz) and retrieves up to 20 papers. The first query may take a minute after inactivity. Saved items, pasted abstracts and keyword matching stay in your browser. For semantic search, open a paper and choose **Semantic · MiniLM**. The browser downloads about 33 MB on first use and runs MiniLM locally via ONNX Runtime Web. The server-side Qwen evaluation, accounts and Kafka workers run separately. The walkthrough predates this update.

## When should the system return no evidence?

We tested three local methods on 200 additional SQuAD 2.0 questions from paragraphs excluded from the original experiment. Each method saw the same source text. A hit requires the top sentence to contain an annotated answer at its original position.

| Method | Hits on 100 answerable questions | Matches on 100 unanswerable questions ↓ |
|---|---:|---:|
| Keyword | 53 | 41 |
| MiniLM + Qwen | 64 | 69 |
| RoBERTa reader with rejection | **84** | **8** |

The experimental reader declined 16 answerable questions. Its model was trained for SQuAD. Test it on research abstracts before considering a change to the public demo.

[Run the local reader and reproduce validation](backend/eval/VALIDATION.md) · [All 200 results per method](backend/eval/validation-results.json)

## Retrieval benchmark · 120 questions

On a fixed sample from Stanford SQuAD 2.0, the local AI pipeline found more annotated answers but also returned more unsupported passages. **Keyword search remains the default.** The browser offers MiniLM for exploring candidates. Review the surrounding text before citing a passage.

| Local method | Top passage contains answer ↑ | Unsupported match ↓ | Exact source quotes | Median | p95 |
|---|---:|---:|---:|---:|---:|
| Keyword | 27/60 (45%) | 21/60 (35%) | 49/49 | 0.098 ms | 0.248 ms |
| MiniLM + Qwen 0.5B | 39/60 (65%) | 35/60 (58.3%) | 85/85 | 424 ms | 920 ms |

Each system received a Wikipedia paragraph and a question. These figures measure backend retrieval on that sample. They do not estimate live browser performance or accuracy on scientific papers.

[Scoring and reproduction](backend/eval/SQUAD.md) · [Per-question results](backend/eval/squad-results.json)

## Evidence checks

The retrieval filter now checks for matching qualifiers such as location and time before returning a passage. In the [updated test](backend/eval/guarded-results.json), unsupported matches fell from 4 to 0 on eight unanswerable questions for MiniLM + Qwen and from 3 to 0 for keyword search. Correct answers held at 14/16 and 11/16 respectively. In a separate targeted synthetic regression set, semantic misses on unanswerable questions fell from 7/8 to 0/8 with 8/8 correct on answerable questions. These small development sets measure the backend only. The browser uses MiniLM alone. Literal checks may reject paraphrases and cannot prove a claim.

Set SEARCH_REDIS_URL on the search service to cache public arXiv metadata for ten minutes. X-Crew-Cache reports MISS, HIT or BYPASS. Kafka remains local.

## Initial baseline before qualifier checks

On four synthetic documents, MiniLM and Qwen retrieved three more correct answers while also returning one more unsupported match. Keyword search remains the default. A broader evaluation on unseen papers is needed before changing that decision.

| Local experiment | Correct first passage | Matches without supporting evidence | Median | p95 |
|---|---:|---:|---:|---:|
| Keyword | 11/16 | 3/8 | 0.016 ms | 0.059 ms |
| MiniLM + Qwen 0.5B | 14/16 | 4/8 | 235 ms | 329 ms |

All 18 semantic quotes matched their source offsets. Four lacked evidence for a requested qualifier such as country, age or season. We count those as unsupported. Timing covers retrieval from parsed text, including loopback model calls. [Reproduce the comparison](backend/eval/README.md).

## Architecture

### 1. Public demo and live paper search

The browser searches saved papers and ranks evidence locally. Only **Search live arXiv** sends a paper search query to Render. The API caches public paper metadata for ten minutes and can fetch it directly if the cache is unavailable.

```mermaid
flowchart TD
  subgraph Browser["Visitor's browser"]
    UI["React workspace"] -->|Search collection| Local["Starter and saved abstracts"]
    Local --> Paper["Selected abstract"]
    UI -->|Paste text| Paper
    Paper --> Evidence["Keyword search or MiniLM"]
    Evidence --> View["Quotes with source context"]
  end
  UI -->|Live search query| API["Express API on Render"]
  API <-->|Public metadata| Cache[("Valkey on Render")]
  API <-->|Cache miss or bypass| Archive["arXiv"]
  API -->|Up to 20 papers| Results["Search results"]
  Results -->|Open paper| Paper
```

[Browser workspace](demo/main.jsx) · [Search cache](backend/search-cache.mjs)

### 2. Distributed evidence jobs · local deployment

Kafka carries only a job ID. Redis stores the input, job state and owner-specific results. The worker checks the result cache before running retrieval, so a repeat job can finish without another model call.

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Express API
  participant R as Redis
  participant K as Kafka
  participant W as Worker
  C->>A: Submit job with bearer token
  A->>R: Store queued job and owner
  A->>K: Publish job ID
  A-->>C: Return job ID
  K->>W: Deliver job ID
  W->>R: Read job and check cache
  alt Cache hit
    W->>R: Mark complete with cached result
  else Cache miss
    W->>W: Run retrieval with up to two retries
    W->>R: Cache success and complete, or record failure
  end
  C->>A: Poll with job ID
  A->>R: Read job
  A-->>C: Return status after owner check
```

[Job lifecycle](backend/jobs/core.mjs) · [Local setup](backend/jobs/README.md) · [Prometheus and Grafana](backend/jobs/monitoring/README.md)

### 3. Semantic retrieval and citation checks

The demo ranks passages with MiniLM. The local evaluation adds a Qwen selection step. Both paths keep source offsets so the reader can check each quote against the original text.

```mermaid
flowchart TD
  A["Abstract"] --> B["Split into passages and keep offsets"]
  B --> C["Embed passages and question"]
  Q["Question"] --> C
  C --> D["Rank by cosine similarity and filter by scope"]
  D --> E{"Score ≥ 0.45?"}
  E -->|None| N["No match"]

  E -->|Browser| G["Keep up to 3 passages"]
  E -->|Local evaluation| H["Qwen selects from up to 5 passages"]
  H --> I{"Valid passage ID?"}
  I -->|No| N
  I -->|Yes| J["Return exact source text and offsets"]
  G --> J
```

For example, a paper can report overall latency without reporting latency in Europe. An exact quote proves where the text came from. The qualifier check helps catch this mismatch, but it cannot establish that every claim follows from the quote.

[Browser worker](demo/semantic-worker.mjs) · [Backend retrieval](backend/semantic.mjs) · [Evaluation cases](backend/eval/cases.json)

### Engineering decisions

- **Quote integrity.** The backend model selects a passage ID. The server copies the text from the source and verifies offsets in evaluation. A missing match is an allowed outcome.
- **Data handling.** Kafka carries a UUID. Redis holds the input and results with limited lifetimes. The API uses signed sessions and scopes jobs and cached results to the owner.
- **Failure recovery.** Workers retry twice with backoff. Conditional state updates prevent completed jobs from being overwritten on replay. A crash can still repeat inference. Redis and Kafka writes are separate.
- **Costs.** Optional cloud calls report token usage and estimated fees using configured rates. Missing prices remain unknown. Local inference avoids paid API calls but still uses compute. No hosting cost estimate has been verified.

## Queue benchmark

| 3,000 jobs per group | Jobs/sec | Median | p95 | p99 |
|---|---:|---:|---:|---:|
| Fresh text | 592 | 14.64 ms | 21.53 ms | 30.45 ms |
| Cached result | 790 | 7.06 ms | 19.41 ms | 27.07 ms |

The local test used eight concurrent clients, one Kafka broker, one worker and Redis. All 6,000 short keyword jobs returned the expected quote and cache status. The client measured HTTP submission through polling. Results exclude PDF parsing, MongoDB, model inference and wide-area networking. The test predates session enforcement and always ran the fresh batch first. [Method, raw timings and Grafana dashboard](backend/jobs/monitoring/README.md).

## Run locally

Use Node 24 on Linux or macOS. Run commands from the repository root.

**Browser demo**

```sh
npm ci --prefix demo
npm run build --prefix demo
python3 -m http.server 4173 --bind 127.0.0.1 --directory demo/dist
```

**Search-only API** with no database credentials

```sh
npm ci --prefix backend --ignore-scripts
CREW_SEARCH_ONLY=1 PORT=5000 node backend/index.js
```

Check `GET /healthz`, search `GET /api/summary/research-list?q=retrieval`, or post a JSON object with text and question to `POST /api/summary/abstract-evidence`. Account routes and PDF downloads are disabled in this profile.

**Account workspace** requires MongoDB. Configure MONGO_URI, JWT_SECRET, PORT and FRONTEND_ORIGIN in the backend environment. Unset CREW_SEARCH_ONLY. Set REACT_APP_API_URL to the backend origin in the frontend environment. Start each service in its own terminal.

```sh
npm start --prefix backend
# Separate terminal
npm install --prefix frontend --legacy-peer-deps
npm start --prefix frontend
```

[Model configuration](backend/EVIDENCE.md) · [Kafka and Redis setup](backend/jobs/README.md) · [Deployment checklist](DEPLOYMENT.md)

**Tests**

```sh
npm ci --prefix backend/jobs --ignore-scripts
node --test backend/*.test.mjs backend/jobs/*.test.mjs backend/integration/staging.mjs
node backend/eval/run.mjs --check
```

## Project history

The original Compute-Crew team built an AI-powered distributed research article summarizer. Vaibhav Patel worked on the backend and API integration, Dheepankumar on the frontend and integration, and Ali Hassan on database management, Hugging Face integration and deployment. [Original project walkthrough](https://www.loom.com/share/886fa511850d482a87eafb54615e110a).

The v2 development branch extends that project with evidence retrieval, a browser lab, asynchronous processing, monitoring and reproducible benchmarks. [MIT license](LICENSE.md)
