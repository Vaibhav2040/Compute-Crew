import express from "express";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";
import {mount} from "./api.mjs";
const app = express(), router = express.Router();
app.use(express.json());
const close = await mount(router);
app.use("/api/summary",router);
const server = app.listen(0,"127.0.0.1");
await once(server,"listening");
const url = "http://127.0.0.1:"+server.address().port+"/api/summary/jobs";
const text = "Median latency was 42 ms. Run "+randomUUID()+".";
try {
  for (const cached of [false,true]) {
    const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({text,question:"Median latency?"})});
    assert.equal(response.status,202);
    const {id}=await response.json();
    let data;
    for(let i=0;i<150;i++){
      data=await (await fetch(url+"/"+id)).json();
      assert.ok(!("input" in data));
      if (!["queued","running"].includes(data.state)) break;
      await wait(200);
    }
    assert.equal(data.state,"completed");
    assert.equal(data.cached,cached);
    assert.equal(data.result.usage.estimatedApiUsd,0);
    assert.equal(data.result.usage.calls.length,0);
    assert.equal(data.result.passages[0].quote,"Median latency was 42 ms.");
    console.log(data.state,{cached,attempts:data.attempts});
  }
} finally {server.close();await close();}
