import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {findEvidence} from "../evidence.mjs";
import {localModels,semanticAnswer} from "../semantic.mjs";

const digest = data => createHash("sha256").update(data).digest("hex");
const bytes = readFileSync(process.argv[2]);
const sha256 = digest(bytes);
assert.equal(sha256,"80a5225e94905956a6446d296ca1093975c4d3b3260f1d6c8f68bc2ab77182d8");
const pool = JSON.parse(bytes).data.flatMap(article =>
  article.paragraphs.flatMap(({context,qas}) => qas.map(q => ({
    ...q, context, rank:digest("crew-v1:"+q.id)
  }))));
const development = [false,true].flatMap(label => pool.filter(q=>q.is_impossible===label)
  .sort((a,b)=>a.rank.localeCompare(b.rank)).slice(0,60))
  .sort((a,b)=>a.rank.localeCompare(b.rank));
const used = new Set(development.map(q=>q.context));
const validation = process.argv.includes("--validation");
const sample = validation ? [false,true].flatMap(label => pool
  .filter(q=>q.is_impossible===label && !used.has(q.context))
  .sort((a,b)=>a.rank.localeCompare(b.rank)).slice(0,100))
  .sort((a,b)=>a.rank.localeCompare(b.rank)) : development;
assert.equal(new Set(sample.map(q=>q.id)).size,validation?200:120);
if (process.argv.includes("--export")) {
  const segmenter=new Intl.Segmenter("en",{granularity:"sentence"});
  console.log(JSON.stringify(sample.map(({id,question,context})=>({id,question,context,
    sentences:Array.from(segmenter.segment(context),({index,segment})=>[index,index+segment.length])}))));
  process.exit(0);
}

const modes = {keyword:findEvidence};
if (process.argv.includes("--live")) {
  const models = localModels();
  assert.ok(models,"Configure local models");
  modes.semantic = (text,question)=>semanticAnswer(text,question,models);
}
const reports = {};
for (const [mode,search] of Object.entries(modes)) {
  const rows=[];
  for(const {context,question,answers,is_impossible,id} of sample) {
    assert.equal(answers.length===0,is_impossible);
    // SQuAD offsets count Unicode code points. JavaScript slices use UTF-16.
    const spans=answers.map(a=>{
      const start=Array.from(context).slice(0,a.answer_start).join("").length;
      const end=start+a.text.length;
      assert.equal(context.slice(start,end),a.text);
      return [start,end];
    });
    const startTime=performance.now();
    const result=await search(context,question);
    const ms=+(performance.now()-startTime).toFixed(3);
    const top=result.passages[0];
    assert.equal(result.status,top?"matches":"no_match");
    if(top){
      assert.ok(top.start>=0 && top.end<=context.length && top.start<top.end);
      assert.equal(context.slice(top.start,top.end),top.quote);
    }
    const outcome=is_impossible ? (top?"unsupported":"abstain") :
      !top?"miss":spans.some(([a,b])=>top.start<=a && top.end>=b)?"hit":"wrong";
    rows.push([id,outcome,top?.start??null,top?.end??null,ms]);
  }
  const counts=Object.fromEntries(["hit","wrong","miss","unsupported","abstain"]
    .map(key=>[key,rows.filter(r=>r[1]===key).length]));
  const times=rows.map(r=>r[4]).sort((a,b)=>a-b);
  const percentile=p=>times[Math.ceil(times.length*p)-1];
  reports[mode]={...counts,verifiedTopQuotes:rows.filter(r=>r[2]!==null).length,
    p50ms:percentile(.5),p95ms:percentile(.95),rows};
}
console.log(JSON.stringify({sha256,node:process.version,columns:["id","outcome","start","end","ms"],reports}));
