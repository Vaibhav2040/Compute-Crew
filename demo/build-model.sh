#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist weights
root=https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9
for file in vocab.txt onnx/model_quantized.onnx; do
  target="weights/${file##*/}"
  if [[ ! -f "$target" ]]; then
    curl -fsSL --retry 2 --max-time 180 "$root/$file?download=true" -o "$target.tmp"
    mv "$target.tmp" "$target"
  fi
done
node --input-type=module <<'JS'
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
for(const [file,digest] of Object.entries({
 "model_quantized.onnx":"afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
 "vocab.txt":"07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3"
}))if(createHash('sha256').update(readFileSync('weights/'+file)).digest('hex')!==digest)throw Error('Unexpected model file '+file);
JS
cp weights/{model_quantized.onnx,vocab.txt} evidence.mjs semantic-worker.mjs THIRD-PARTY.txt dist/
cp node_modules/onnxruntime-web/dist/{ort.wasm.min.mjs,ort-wasm-simd-threaded.mjs,ort-wasm-simd-threaded.wasm} dist/
