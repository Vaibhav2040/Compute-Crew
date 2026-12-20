import test from "node:test";
import assert from "node:assert/strict";
import {metrics} from "./metrics.mjs";

test("only accepted transitions count and labels omit job data",async()=>{
  process.env.TEST_METRICS_PORT="0";
  const monitor=await metrics("TEST");
  try {
    const store=monitor.instrument({swap:async id=>Number(id==="private-id")});
    for (const id of ["stale","private-id"]) {
      await store.swap(id,{}, {state:"completed",cached:true});
      await store.swap(id,{}, {state:"running",attempts:2});
    }
    const base="http://127.0.0.1:"+monitor.port;
    const raw=await (await fetch(base+"/metrics")).text();
    assert.match(raw,/crew_transitions_total\{event="hit"\} 1\n/);
    assert.match(raw,/crew_transitions_total\{event="retry"\} 1\n/);
    assert.doesNotMatch(raw,/private-id|stale/);
    assert.equal((await fetch(base+"/jobs")).status,404);
  } finally {monitor.close();}
});
