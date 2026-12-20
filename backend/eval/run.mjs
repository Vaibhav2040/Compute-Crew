import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { findEvidence } from "../evidence.mjs";
import { localModels, semanticAnswer } from "../semantic.mjs";

const cases = JSON.parse(readFileSync(new URL(process.argv.includes("--scope") ? "./scope.json" : "./cases.json", import.meta.url)));
const modes = { keyword: findEvidence };
const live = process.argv.includes("--live");
if (live) {
  const models = localModels();
  if (!models) throw Error("Set EVIDENCE_EMBED_MODEL and EVIDENCE_CHAT_MODEL first.");
  modes.semantic = (text, question) => semanticAnswer(text, question, models);
}

const reports = [];
for (const [mode, retrieve] of Object.entries(modes)) {
  const rows = [];
  for (const {id, sentences, questions} of cases) {
    const text = sentences.join(" ");
    for (const [question, gold] of questions) {
      assert.ok(gold === null || (Number.isInteger(gold) && sentences[gold]));
      const start = performance.now();
      const result = await retrieve(text, question);
      const ms = performance.now() - start;
      const hit = result.passages[0];
      assert.equal(result.status, hit ? "matches" : "no_match");
      if (hit) {
        assert.ok(hit.start >= 0 && hit.end <= text.length && hit.end > hit.start);
        assert.equal(text.slice(hit.start, hit.end), hit.quote);
      }
      if (mode === "semantic") assert.equal(result.answer, hit?.quote ?? null);
      rows.push({id, question, gold, quote:hit?.quote ?? null, ms,
        correct:gold === null ? !hit : hit?.quote === sentences[gold]});
    }
  }
  const positives = rows.filter(r => r.gold !== null);
  const negatives = rows.filter(r => r.gold === null);
  const times = rows.map(r => r.ms).sort((a,b)=>a-b);
  const percentile = p => +times[Math.ceil(p*times.length)-1].toFixed(3);
  const hits = positives.filter(r=>r.correct).length;
  const falseAnswers = negatives.filter(r=>!r.correct).length;
  reports.push({
    mode, node:process.version, cases:rows.length,
    models:mode === "semantic" ? [process.env.EVIDENCE_EMBED_MODEL,process.env.EVIDENCE_CHAT_MODEL] : undefined,
    hits, answerable:positives.length, falseAnswers, unanswerable:negatives.length,
    verifiedTopQuotes:rows.filter(r=>r.quote).length,
    p50ms:percentile(0.5), p95ms:percentile(0.95),
    failures:rows.filter(r=>!r.correct).map(({ms,...row})=>row)
  });
  if (!process.argv.includes("--scope") && process.argv.includes("--check") && mode === "keyword") {
    assert.equal(rows.length,24);
    assert.equal(negatives.length,8);
    assert.ok(hits >= 11 && falseAnswers === 0, "Keyword baseline regression");
  }
}
console.log(JSON.stringify(reports, null, 2));
