import test from "node:test";
import assert from "node:assert/strict";
import { localModels, semanticAnswer } from "./semantic.mjs";

const question = "How fast was it?";
const text = "We used Linux. Latency averaged 42 ms.";
function mock(id=1) {
  return localModels({EVIDENCE_EMBED_MODEL:"fixture",EVIDENCE_CHAT_MODEL:"fixture"},
    async (url,{body}) => {
      const {input,messages} = JSON.parse(body);
      if (url.endsWith("/embeddings")) {
        const data = input.map((s,index)=>({index,embedding:
          s===question || s.includes("Latency") ? [2,0] : [0,1]})).reverse();
        return Response.json({data});
      }
      assert.equal(JSON.parse(messages[1].content).passages.length,1);
      return Response.json({choices:[{message:{content:JSON.stringify({id})}}]});
    });
}
test("fixture vectors rank paraphrase and preserve source offsets",async()=>{
  const r = await semanticAnswer(text,question,mock());
  assert.equal(r.answer,"Latency averaged 42 ms.");
  const [hit] = r.passages;
  assert.equal(text.slice(hit.start,hit.end),r.answer);
});
for (const id of [0,7,"1",1.2]) test("abstain on selection "+JSON.stringify(id),async()=>{
  assert.equal((await semanticAnswer(text,question,mock(id))).answer,null);
});
test("weak evidence skips generation",async()=>{
  const m=mock();
  m.select=()=>assert.fail();
  assert.equal((await semanticAnswer("Unrelated.",question,m)).status,"no_match");
});
test("reject invalid vectors",async()=>{
  await assert.rejects(semanticAnswer(text,question,{vectors:async()=>[[0,0]]}),/norm/);
});
test("disabled by default and reject oversized papers before inference",async()=>{
  assert.equal(localModels({}),null);
  assert.equal((await semanticAnswer("x".repeat(80001),question,null)).status,"too_long");
});
test("strong vector match without the requested qualifier skips selection",async()=>{
  const models={vectors:async input=>input.map(()=>[1,0]),select:()=>assert.fail()};
  const result=await semanticAnswer("Accuracy was 93%.","Accuracy among infants?",models);
  assert.equal(result.status,"no_match");
});
