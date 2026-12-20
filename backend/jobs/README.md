# Asynchronous evidence jobs

This opt-in development service accepts extracted text. It uses the same keyword
and optional semantic evidence functions as the PDF route. It does not download
PDFs, process saved summaries or require MongoDB for the standalone smoke test.

## Local run
Use Node 24. From backend/jobs run the following commands.

```sh
npm ci
docker compose up -d
npm test
npm start
```

Wait for the broker to start before starting the worker. In another terminal in
backend/jobs run `npm run smoke`. This starts a temporary Express app on loopback,
submits two identical requests with a fresh source identifier, polls for both
results, and checks the exact citation and cache hit. Stop the worker with Ctrl+C
and use `docker compose down` after testing.

For the existing Express app, install its dependencies separately, configure
MongoDB as usual and start with `ENABLE_EVIDENCE_JOBS=1 npm start` from backend.
The default summary and PDF endpoints are unchanged. The API and worker need
the same KAFKA_BROKERS (comma-separated, default 127.0.0.1:9092) and REDIS_URL
(default redis://127.0.0.1:6379). For semantic jobs export EVIDENCE_EMBED_MODEL
and EVIDENCE_CHAT_MODEL in the worker shell and run the local model server.
Change CACHE_VERSION on all workers when changing models or scoring.

## HTTP contract
POST /api/summary/jobs accepts JSON within the app's default 100 KB body limit.

```json
{"text":"Median latency was 42 ms.","question":"Median latency?","mode":"keyword"}
```

HTTP 202 returns an id. Poll GET /api/summary/jobs/{id} for queued, running,
completed or failed. Completed jobs include result, cached and attempts.
Unknown and expired IDs return 404. The text limit is 80,000 JS string units
and questions are limited to 500. Use keyword or semantic mode.

## Limits
Kafka carries UUIDs on a three-partition topic. Workers in the same group share
partitions. Redis holds input until terminal status and expires records one hour
after the last state change. Successful results are cached for ten minutes.
Processing retries twice after 500 and 1000 ms. Redis compare-and-set protects
updates and completed records ignore replays. A rebalance may repeat inference.
A Redis outage or backlog longer than the TTL can lose jobs. There is no
transaction across Redis and Kafka. Concurrent identical submissions can both
run before the cache fills.

Keep this single-broker setup local. Jobs have no user ownership enforcement.
Anyone with the ID can read the result. Add authentication, per-user quotas,
tenant-scoped caching, durable recovery and encrypted transport before exposing it.

## Observability and local benchmark

See [monitoring instructions and measured results](monitoring/README.md).
