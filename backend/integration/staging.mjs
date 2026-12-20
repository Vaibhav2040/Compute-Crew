import {spawn} from "node:child_process";
import {once} from "node:events";
import {createInterface} from "node:readline";
import assert from "node:assert/strict";
import test from "node:test";
import {fileURLToPath} from "node:url";

test("search staging serves evidence without exposing account or worker routes",async t=>{
  const server=spawn(process.execPath,["index.js"],{
    cwd:fileURLToPath(new URL("../", import.meta.url)),
    env:{...process.env,PORT:"0",CREW_SEARCH_ONLY:"1",ENABLE_EVIDENCE_JOBS:"1"},
    stdio:["ignore","pipe","inherit"]
  });
  t.after(()=>server.kill());
  const lines=createInterface({input:server.stdout});
  const ready=await Promise.race([
    (async()=>{for await(const line of lines) if(line.startsWith("Compute Crew listening on ")) return line.split(" ").at(-1);})(),
    once(server,"exit").then(()=>null),
  ]);
  assert.ok(Number(ready)>0);
  const origin="http://127.0.0.1:"+ready;
  const post=(path,obj={})=>fetch(origin+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(obj)});
  assert.deepEqual(await (await fetch(origin+"/healthz")).json(),{ready:true,mode:"search"});
  for(const path of ["/api/auth/login","/api/summary/jobs","/api/summary/save-summary","/api/summary/extract-pdf-text"])
    assert.equal((await post(path)).status,404);
  assert.equal((await post("/api/summary/abstract-evidence")).status,400);
  const text="Median latency was 42 ms.";
  const data=await (await post("/api/summary/abstract-evidence",{text,question:"latency"})).json();
  assert.equal(data.passages[0].quote,text);
});
