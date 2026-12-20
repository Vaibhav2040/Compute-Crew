// Re-score predictions without a model or access to labels during inference.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const [source,baseline,reader,cutoff] = process.argv.slice(2);
const bytes = readFileSync(source);
const original = JSON.parse(readFileSync(baseline));
const predictions = JSON.parse(readFileSync(reader));
assert.equal(createHash("sha256").update(bytes).digest("hex"),original.sha256);
const items=new Map();
for(const article of JSON.parse(bytes).data) for(const {context,qas} of article.paragraphs)
  for(const q of qas) items.set(q.id,{...q,context});
const ids=original.reports.keyword.rows.map(row=>row[0]);
assert.deepEqual(Object.keys(predictions).sort(),[...ids].sort());
const split=new Intl.Segmenter("en",{granularity:"sentence"});
const rows=ids.map(id=>{
  const {context,answers,is_impossible}=items.get(id);
  const [start,end,margin,ms]=predictions[id];
  assert.ok([start,end,margin,ms].every(Number.isFinite) && ms>=0);
  const segment=split.segment(context).containing(start);
  assert.equal(segment.index,start);
  assert.equal(segment.segment,context.slice(start,end));
  assert.equal(end,start+segment.segment.length);
  const hit=answers.some(a=>{
    const pos=Array.from(context).slice(0,a.answer_start).join("").length;
    assert.equal(context.slice(pos,pos+a.text.length),a.text);
    return pos>=start && pos+a.text.length<=end;
  });
  return [id,is_impossible?"unsupported":hit?"hit":"wrong",start,end,ms,margin];
});
function score(threshold){
  const counts={hit:0,wrong:0,miss:0,unsupported:0,abstain:0};
  for(const [,outcome,,,,margin] of rows){
    const result=margin>=threshold?outcome:outcome==="unsupported"?"abstain":"miss";
    counts[result]++;
  }
  return {threshold,...counts,verifiedTopQuotes:counts.hit+counts.wrong+counts.unsupported};
}
if(cutoff===undefined){
  assert.equal(rows.length,120);
  console.table(Array.from({length:17},(_,i)=>score(i-8)));
}else{
  const threshold=Number(cutoff);
  assert.ok(Number.isFinite(threshold));
  const times=rows.map(row=>row[4]).sort((a,b)=>a-b);
  const p=q=>times[Math.ceil(q*times.length)-1];
  console.log(JSON.stringify({...original,reader:{
    columns:["id","beforeRejection","start","end","ms","margin"],
    p50ms:p(.5),p95ms:p(.95),...score(threshold),rows}}));
}
