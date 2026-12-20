# Deployment profiles

## Public demo

The [browser demo](https://compute-crew.sugaryhinny1026.chatgpt.site) is a
standalone static deployment. It has no host credentials and requires no job
workers. The GitHub workflow builds a downloadable demo artifact. A live site
release is a separate action.

## Render search staging

[compute-crew-search](https://compute-crew-search.onrender.com/healthz) runs on the free plan in Ohio.
The service was created directly from the development branch. The root render.yaml
documents the intended configuration. Do not apply it as a second service.
Review the Render plan and workspace before applying it. The static demo calls it only when visitors choose live search. Automatic deploys are
off. Only health, arXiv metadata searches and keyword evidence are enabled.
Rate-limit public traffic before using it for a larger audience.

Set BASE_URL=https://compute-crew-search.onrender.com and verify the service.

```sh
curl -fsS "$BASE_URL/healthz"
curl -fsS "$BASE_URL/api/summary/research-list?q=retrieval"
curl -fsS "$BASE_URL/api/summary/abstract-evidence" -H 'Content-Type: application/json' -d '{"text":"Median latency was 42 ms.","question":"Median latency?"}'
```

Expect ready=true and mode=search, a list of papers and the quoted sentence.
POST /api/summary/jobs must return 404. If these checks fail, keep the demo
on its browser-only build and restore the last working service revision.

## Before enabling the full backend

Use an isolated environment. Configure MongoDB and a strong server-only JWT_SECRET,
restrict FRONTEND_ORIGIN and set CREW_SEARCH_ONLY=0. Verify account isolation.
The readiness endpoint checks the MongoDB connection in account mode.
It does not verify queue, model or search provider health.

Enable jobs only after configuring Kafka, Redis and a separate worker. The
included Kafka configuration assumes a trusted development network. Configure
authenticated encrypted transport, ACLs, durable broker and store settings,
quotas and recovery before public rollout. Keep metrics on a private network.
The PDF route accepts arXiv IDs, blocks redirects and limits downloads to 12 MiB
and 100 pages. Isolate parsing and impose per-user work limits before exposing it.

Enable semantic inference only where the model processes are reachable from the
worker on loopback. The search blueprint does not include model hosting.
Cloud selection is optional and may send excerpts to an external provider.
Do not enable it without a data policy, budget and access controls.
