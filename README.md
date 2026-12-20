# Compute Crew

**Find the passage behind a research claim.** Search an abstract, inspect the matching sentence in context, and compare it with another paper. The evaluation lab shows where a correctly quoted sentence can still be the wrong answer.

[Try the public demo](https://compute-crew.sugaryhinny1026.chatgpt.site) · [Watch the 38-second walkthrough](https://compute-crew.sugaryhinny1026.chatgpt.site/walkthrough.mp4) · [Inspect the model results](backend/eval/guarded-results.json)

## Try it in a minute

1. Open **Discover**, select the AR-RAG paper and search for `benchmarks`.
2. Select **Show context** to highlight the quote within the original abstract.
3. Open **Lab**, run the 24 questions and inspect the example about European latency. A study-wide median does not establish a regional result.

**Search local** filters a starter collection of 20 arXiv abstracts and any papers you add. **Search live arXiv** sends the search query to the [Render search API](https://compute-crew-search.onrender.com/healthz) and retrieves up to 20 papers. The first query may take a minute after inactivity. Saved items, pasted abstracts and keyword matching stay in your browser. For semantic search, open a paper and choose **Semantic · MiniLM**. The browser downloads about 33 MB on first use and runs MiniLM locally via ONNX Runtime Web. The server-side Qwen evaluation, accounts and Kafka workers run separately. The walkthrough predates this update.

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

```mermaid
flowchart TD
  UI[React workspace] --> API[Express API]
  API --> Papers[arXiv search and PDFs]
  API --> DB[(MongoDB accounts and summaries)]
  API --> Direct[Direct retrieval]
  API -->|Job ID| Queue[Kafka]
  API <-->|Input and status| Store[(Redis)]
  Queue --> Worker[Evidence worker]
  Worker <-->|Input and cache| Store
  Worker --> Engine[Evidence engine]
  Direct --> Engine
  Engine --> Terms[Keyword matching]
  Engine --> Vectors[Local embeddings]
  Vectors --> Select[Passage selection]
  Select --> Local[Local model]
  Select -. Optional .-> Remote[OpenAI]
  API --> Metrics[Prometheus]
  Worker --> Metrics
  Metrics --> Charts[Grafana]
```

- **Quote integrity.** The model selects a passage ID. The server copies the text from the source and verifies offsets in evaluation. A missing match is an allowed outcome.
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
