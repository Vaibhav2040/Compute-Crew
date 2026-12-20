# Rejecting weak evidence

The experimental [local reader](read-local.mjs) uses [Optimum's RoBERTa SQuAD 2.0 checkpoint](https://huggingface.co/optimum/roberta-base-squad2) (CC BY 4.0). It replaces the embedding and Qwen selection stages for this comparison. The public MiniLM demo and the Kafka worker keep their existing behavior.

## Results on 200 additional questions

| Method | Correct sentence | Wrong sentence | Miss | Unsupported | Correct abstention |
|---|---:|---:|---:|---:|---:|
| Keyword | 53 | 1 | 46 | 41 | 59 |
| MiniLM + Qwen | 64 | 12 | 24 | 69 | 31 |
| RoBERTa before rejection | 97 | 3 | 0 | 100 | 0 |
| RoBERTa at margin 3 | 84 | 0 | 16 | 8 | 92 |

The [raw data](validation-results.json) shows the cost of applying the threshold to the same reader. It discarded 13 correct candidates, three wrong sentences and 92 unsupported matches. All 92 returned sentences matched the source at their recorded offsets. Eight came from unanswerable questions, so quote integrity alone would have missed those errors.

## Decision rule

For each sentence the reader scores candidate answer spans up to 30 tokens long. It subtracts the model's no-answer score from the sum of the start and end logits. The highest margin wins across sentences and overlapping windows of up to 512 tokens. The CLI returns the exact source sentence if the margin reaches 3. Otherwise it returns no match. This margin is not a probability.

We tried integer cutoffs from −8 to 8 on the [original 120 questions](SQUAD.md). At 0 the reader found 52/60 answer spans and returned 9/60 unsupported passages. At 3 it found 46/60 and returned 5/60 unsupported passages. We chose 3 before scoring validation to favor fewer unsupported results.

Validation uses the next 100 questions per class in the same hash order after excluding every original paragraph by exact text. No question IDs or paragraphs overlap. Topics can recur. The reader was fine-tuned for SQuAD, and the public development data may have influenced model selection. This comparison cannot establish generalization to research abstracts. The model and the rejection policy both changed, so attributing any gain solely to rejection would be misleading.

## Reproduce locally

Start at the repository root with Node 24, Python 3.12 and the [baseline model environment](README.md). Keep the dataset and weights outside Git.

```sh
work=$(mktemp -d)
python3 -m venv "$work/env"
source "$work/env/bin/activate"
pip install -r backend/eval/reader-requirements.txt
url=https://huggingface.co/optimum/roberta-base-squad2/resolve/db07770d7fa024df076e60947b445b0b3290f8eb
for f in model.onnx tokenizer.json; do
  curl -fL "$url/$f" -o "$work/$f"
done
data=$work/dev-v2.0.json
curl -fL https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json -o "$data"
cd backend/eval
echo '{"text":"The search system was tested in Boston.","question":"Where was it tested?"}' | node read-local.mjs "$work"
node squad.mjs "$data" --export | python3 reader.py "$work" > "$work/dev.json"
node verify.mjs "$data" squad-results.json "$work/dev.json"
bash llama.sh --squad "$data" --validation > "$work/base.json"
node squad.mjs "$data" --validation --export | python3 reader.py "$work" > "$work/predictions.json"
node verify.mjs "$data" "$work/base.json" "$work/predictions.json" "$(cat reader-threshold.txt)" > "$work/results.json"
```

The reader verifies both downloaded files against fixed SHA-256 digests. Only question text, source text, sentence ranges and IDs go into inference. The scorer separately loads annotations and checks every proposed range against the original sentence. In the reader rows, the outcome and offsets describe the candidate **before** rejection. For margins below 3, count an unsupported candidate as a correct abstention and an answerable candidate as a miss. Timings exclude model loading. The runs shared CPU resources, so the recorded times should not be used for a speed comparison.
