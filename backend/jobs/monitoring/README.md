# Local evidence benchmark

Three pairs of 1,000 short keyword jobs completed with the expected quote and
cache status on all 6,000 requests. Each pair used new UUIDs and then the same
inputs in the same order. One initial warm-up job was excluded. We checked
worker transition counters against each batch. The 50% hit ratio was intentional.

| Source | Jobs | Jobs/sec | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|
| Fresh | 3000 | 591.9 | 14.64 | 21.53 | 30.45 |
| Redis cache | 3000 | 790.5 | 7.06 | 19.41 | 27.07 |

Throughput divides completions by summed batch seconds. Percentiles are nearest
rank across 3,000 timings per group. See [batches](results/batches.ndjson)
and [timings in milliseconds](results/timings.ndjson). The clock starts before
HTTP submission and ends when polling observes completion. Polls are 10 ms
apart after the first check. Kafka is used even on cache hits.

This short local test used Node 24.24.0 on Linux, one Express test app and load
generator sharing a process, one worker, Kafka 3.9.0 (three partitions), Redis
6.2.14, and eight concurrent clients. It excludes PDF parsing, MongoDB, remote
networks and LLM inference. Fresh batches always ran first, so warm-up and
ordering can affect the difference. Do not extrapolate to production capacity,
long-term reliability or inference costs. KafkaJS emitted a Node timer warning
at startup. Both Prometheus targets were up and all six provisioned Grafana
panel queries returned data during the run.

## Run from backend/jobs

1. Follow the parent README to install dependencies and start the broker,
   Redis and a single worker. Use a dedicated stack with no other job traffic.
2. Run Prometheus on the host with
   `prometheus --web.listen-address=127.0.0.1:9090 --config.file=monitoring/prometheus.yml`.
3. Start a local Grafana instance with the following environment. Set its home
   directory to your installation. Sign in locally and open the Compute-Crew
   dashboard at /d/crew-jobs. Tested with Prometheus 3.5.0 and Grafana 11.6.0.
4. With the main API stopped, run the benchmark below in another terminal.
   It mounts the real job routes on an ephemeral port. Use a fresh timing file
   because the runner appends rows. Failed assertions abort the run.

```sh
export CREW_DASHBOARDS="$PWD/monitoring/dashboards"
export GF_PATHS_PROVISIONING="$PWD/monitoring/provisioning"
export GF_SERVER_HTTP_ADDR=127.0.0.1
grafana server --homepath="$GRAFANA_HOME"
```

```sh
out=$(mktemp -d)
TIMINGS_FILE="$out/timings.ndjson" node bench.mjs > "$out/batches.ndjson"
cat "$out/batches.ndjson"
```

The API and worker publish /metrics on loopback ports 9464 and 9465.
Set API_METRICS_PORT or WORKER_METRICS_PORT to change them and update the
scrape targets accordingly. Each worker needs its own port. Handler p95 is
a histogram estimate for submit, poll or consume separately. The benchmark
measures the full client wait. Consume ack means the handler returned, even
if it recorded a failed job. Use worker transitions for business outcomes.
