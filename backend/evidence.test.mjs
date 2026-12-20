import test from "node:test";
import assert from "node:assert/strict";
import { findEvidence } from "./evidence.mjs";
const text = "🔬 Experiment one.   Accuracy reached 92.5% on held-out data. Recall was lower.";
test("exact quote and offsets", () => {
  const [hit] = findEvidence(text, "What accuracy was reported?").passages;
  assert.equal(hit.quote, "Accuracy reached 92.5% on held-out data.");
  assert.equal(text.slice(hit.start, hit.end), hit.quote);
});
for (const q of ["What was the latency?", "What was the?", "Accuracy cost latency"]) {
  test(q, () => assert.equal(findEvidence(text,q).status, "no_match"));
}
test("preserves negation", () => {
  assert.equal(findEvidence("It did not improve accuracy.", "Improve accuracy").passages[0].quote,
    "It did not improve accuracy.");
});
test("rank then cap", () => {
  const hits = findEvidence("Model accuracy rose. ".repeat(5)+"Model accuracy fell.", "Model accuracy fell").passages;
  assert.equal(hits.length,3);
  assert.equal(hits[0].quote,"Model accuracy fell.");
});
test("withhold missing subgroup and time constraints",()=>{
  const text="Precision improved after training in France.";
  for(const q of ["Precision in Spain?", "Precision before training?", "Precision for beginners?"])
    assert.equal(findEvidence(text,q).status,"no_match");
  assert.equal(findEvidence(text,"Precision in France?").status,"matches");
});
