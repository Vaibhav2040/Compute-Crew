#!/usr/bin/env bash
set -euo pipefail
: "${EMBED_GGUF:?Set the MiniLM model path}" "${CHAT_GGUF:?Set the Qwen model path}"
server=${LLAMA_SERVER:-llama-server}
export EVIDENCE_RUNTIME=llama.cpp EVIDENCE_EMBED_MODEL=all-MiniLM-L6-v2 EVIDENCE_CHAT_MODEL=Qwen2.5-0.5B-Instruct
logs=$(mktemp -d)
echo "Model logs in $logs" >&2
"$server" --host 127.0.0.1 --port 8081 -m "$EMBED_GGUF" --embedding --pooling mean -a "$EVIDENCE_EMBED_MODEL" -t 3 -c 512 >"$logs/embeddings.log" 2>&1 &
embed=$!
"$server" --host 127.0.0.1 --port 8082 -m "$CHAT_GGUF" -a "$EVIDENCE_CHAT_MODEL" -t 4 -c 4096 >"$logs/chat.log" 2>&1 &
chat=$!
trap 'kill "$chat" "$embed" 2>/dev/null || true' EXIT
for port in 8081 8082; do
  for i in {1..60}; do
    kill -0 "$embed" "$chat"
    if curl -sf "http://127.0.0.1:$port/health" >/dev/null; then break; fi
    sleep 1
  done
  curl -fsS "http://127.0.0.1:$port/health" >/dev/null
done
if [[ ${1:-} == --squad ]]; then
  node "$(dirname "$0")/squad.mjs" "${2:?Provide dev-v2.0.json}" --live "${@:3}"
  exit
fi
node "$(dirname "$0")/run.mjs" --live --check "$@"
