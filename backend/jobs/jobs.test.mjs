import test from "node:test";
import assert from "node:assert/strict";
import {jobs,inputOf} from "./core.mjs";
const input = inputOf({text:"Latency reached 30 ms.",question:"Latency?"});
function fixture(run, publish=async()=>{}) {
  const records = new Map(), cache = new Map();
  const store = {
    put:(id,r)=>records.set(id,r),read:id=>records.get(id),
    swap:(id,b,a)=>records.get(id)===b && records.set(id,a),
    cached:key=>cache.get(key),save:(k,v)=>cache.set(k,v)
  };
  return jobs(store,publish,run,async()=>{});
}
test("invalid inputs",()=>{
  for (const obj of [null,{}, {...input,text:" "},{...input,mode:"unknown"},{...input,question:"a".repeat(501)}])
    assert.equal(inputOf(obj),null);
});
test("two retries then success and replay skipped",async()=>{
  let count=0;
  const service=fixture(()=>{ if (++count < 3) throw Error(); return {status:"matches"}; });
  const id=await service.submit(input);
  assert.equal((await service.status(id)).input,undefined);
  await service.processJob(id);
  await service.processJob(id);
  assert.equal(count,3);
  assert.equal((await service.status(id)).state,"completed");
});
test("terminal failure after three attempts",async()=>{
  const service=fixture(()=>{throw Error("secret");});
  const id=await service.submit(input);
  await service.processJob(id);
  assert.deepEqual(await service.status(id),{id,state:"failed",error:"analysis_failed",attempts:3});
});
test("publish failure",async()=>{
  let id;
  const service=fixture(undefined,async key=>{id=key;throw Error();});
  await assert.rejects(service.submit(input));
  assert.equal((await service.status(id)).error,"publish_failed");
});
test("cache uses full question and text",async()=>{
  const service=fixture();
  for (const [question,cached] of [["Latency?",false],["Latency?",true],["Speed?",false]]) {
    const id=await service.submit({...input,question});
    await service.processJob(id);
    assert.equal((await service.status(id)).cached,cached);
  }
});
