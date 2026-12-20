#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export EVIDENCE_EMBED_MODEL=nomic-embed-text
export EVIDENCE_CHAT_MODEL=qwen2.5:3b
out=$(mktemp -d "${TMPDIR:-/tmp}/compute-crew.XXXXXXXX")
echo "Run directory: $out"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then echo "directory=$out" >> "$GITHUB_OUTPUT"; fi
name="compute-crew-eval-$$"
docker run -d --name "$name" -p 127.0.0.1:11434:11434 -e OLLAMA_MAX_LOADED_MODELS=2 ollama/ollama:latest
trap 'docker rm -fv "$name" >/dev/null || true' EXIT
for attempt in {1..30}; do
  if docker exec "$name" ollama list >/dev/null 2>&1; then break; fi
  sleep 1
done
for model in "$EVIDENCE_EMBED_MODEL" "$EVIDENCE_CHAT_MODEL"; do
  docker exec "$name" ollama pull "$model" 2>"$out/pull.log" || { tail -c 800 "$out/pull.log"; exit 1; }
done
rm -f "$out/pull.log"
{
  git rev-parse HEAD
  node -v
  node -e 'const os=require("node:os");console.log(os.cpus()[0].model,os.cpus().length,os.totalmem())'
  docker inspect -f '{{.Image}}' "$name"
  docker exec "$name" ollama --version
} > "$out/environment.txt"
curl -fsS http://127.0.0.1:11434/api/tags > "$out/models.json"
node backend/eval/run.mjs --live --check > "$out/results.tmp"
mv "$out/results.tmp" "$out/results.json"
cat "$out/results.json"
