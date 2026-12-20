import {appendFileSync} from "node:fs";
import express from "express";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {mount} from "./api.mjs";

const app=express(), router=express.Router();
app.use(express.json());
const close=await mount(router);
app.use("/api/summary",router);
const server=app.listen(0,"127.0.0.1");
await once(server,"listening");
const url="http://127.0.0.1:"+server.address().port+"/api/summary/jobs";
const size=1000, concurrency=8;
async function submit(text,cached) {
  const start=performance.now();
  const signal=AbortSignal.timeout(15000);
  const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({text,question:"Median latency?"}),signal});
  assert.equal(response.status,202);
  const {id}=await response.json();
  while (true) {
    const data=await (await fetch(url+"/"+id,{signal})).json();
    if (data.state==="completed") {
      assert.equal(data.cached,cached);
      assert.equal(data.result.passages[0].quote,"Median latency was 42 ms.");
      return performance.now()-start;
    }
    assert.ok(["queued","running"].includes(data.state));
    await wait(10);
  }
}
async function counter(event) {
  const port=process.env.WORKER_METRICS_PORT||9465;
  const raw=await (await fetch("http://127.0.0.1:"+port+"/metrics")).text();
  const line=raw.split("\n").find(s=>s.startsWith('crew_transitions_total{event="'+event+'"} '));
  return line ? Number(line.split(" ")[1]) : 0;
}
try {
  await submit("Median latency was 42 ms. Warmup "+randomUUID(),false);
  await wait(3000);
  for (let round=1;round<=3;round++) {
    const texts=Array.from({length:size},()=>"Median latency was 42 ms. Run "+randomUUID()+".");
    for (const cached of [false,true]) {
      const event=cached?"hit":"miss";
      const before=await counter(event);
      const times=[];
      let next=0;
      const start=performance.now();
      const tasks=Array.from({length:concurrency},async()=>{
        while(next<size) times.push(await submit(texts[next++],cached));
      });
      await Promise.all(tasks);
      const seconds=(performance.now()-start)/1000;
      assert.equal(await counter(event)-before,size);
      if (process.env.TIMINGS_FILE) appendFileSync(process.env.TIMINGS_FILE,
        JSON.stringify({round,event,ms:times.map(t=>+t.toFixed(4))})+"\n");
      times.sort((a,b)=>a-b);
      console.log(JSON.stringify({round,event,concurrency,count:size,seconds,
        jobsPerSecond:size/seconds,p50ms:times[499],p95ms:times[949],p99ms:times[989]}));
    }
  }
  await wait(4000);
} finally {server.close();await close();}
