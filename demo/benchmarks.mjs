import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
const source = new URL("../backend/",import.meta.url);
const read = p=>readFileSync(new URL(p,source),"utf8").trim();
const lines = name=>read("jobs/monitoring/results/"+name+".ndjson").split("\n").map(s=>JSON.parse(s));
const validation=JSON.parse(read("eval/validation-results.json"));
const batches=lines("batches"),timings=lines("timings");
for(const group of [...Object.values(validation.reports),validation.reader]){
  assert.equal(group.rows.length,200);
  assert.equal(group.hit+group.wrong+group.miss,100);
  assert.equal(group.abstain+group.unsupported,100);
}
for(const event of ["hit","miss"]){
  assert.equal(timings.filter(x=>x.event===event).flatMap(x=>x.ms).length,3000);
  assert.equal(batches.filter(x=>x.event===event).reduce((s,x)=>s+x.count,0),3000);
}
writeFileSync(new URL("benchmarks.json",import.meta.url),JSON.stringify({validation,batches,timings}));
