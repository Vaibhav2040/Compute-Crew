import test from "node:test";
import assert from "node:assert/strict";
import {evidenceModels} from "./providers.mjs";
import {semanticAnswer,localModels} from "./semantic.mjs";

const env={EVIDENCE_EMBED_MODEL:"embed",EVIDENCE_CHAT_MODEL:"local",
  EVIDENCE_ALLOW_OPENAI:"1",EVIDENCE_OPENAI_MODEL:"remote",OPENAI_API_KEY:"test-only",
  EVIDENCE_INPUT_USD_PER_M:"2",EVIDENCE_OUTPUT_USD_PER_M:"5"};
const paper="Latency fell. Delays decreased. Unrelated detail.";
function fixture(options={}) {
  const requests=[];
  const request=async(url,{body,headers})=>{
    const data=JSON.parse(body);
    requests.push({url,headers,data});
    if (data.input) return Response.json({usage:{prompt_tokens:5},
      data:data.input.map((s,index)=>({index,embedding:
        s.startsWith("Unrelated") || (options.clear && s.startsWith("Delays")) ? [0,1] : [1,0]}))});
    if (options.fail===data.model) return new Response(null,{status:503});
    return Response.json({choices:[{message:{content:JSON.stringify({id:options.id??1})}}],
      usage:options.noUsage?undefined:{prompt_tokens:100,completion_tokens:10}});
  };
  return {request,requests};
}
test("close scores use opt-in remote selection, never remote embeddings",async()=>{
  const {request,requests}=fixture();
  const result=await semanticAnswer(paper,"Latency?",evidenceModels(env,request));
  assert.equal(result.answer,"Latency fell.");
  assert.equal(result.usage.inputTokens,110);
  assert.equal(result.usage.outputTokens,10);
  assert.equal(result.usage.estimatedApiUsd,0.00025);
  assert.equal(requests.length,3);
  for(const r of requests.slice(0,2)) {
    assert.match(r.url,/127\.0\.0\.1/);
    assert.equal(r.headers.Authorization,undefined);
  }
  assert.equal(requests[2].url,"https://api.openai.com/v1/chat/completions");
  assert.doesNotMatch(JSON.stringify(requests[2].data),/Unrelated/);
  assert.doesNotMatch(JSON.stringify(result),/test-only/);
});
test("default and evaluation mode cannot send to cloud",async()=>{
  for (const factory of [req=>localModels(env,req),
    req=>evidenceModels({...env,EVIDENCE_ALLOW_OPENAI:undefined},req)]) {
    const {request,requests}=fixture({fail:"local"});
    await assert.rejects(semanticAnswer(paper,"Latency?",factory(request)));
    assert.ok(requests.every(r=>r.url.startsWith("http://127.0.0.1:")));
  }
});
test("failed remote selection falls back locally with uncertain cost",async()=>{
  const {request}=fixture({fail:"remote"});
  const r=await semanticAnswer(paper,"Latency?",evidenceModels(env,request));
  assert.deepEqual(r.usage.calls.slice(-2).map(c=>c.provider),["openai","ollama"]);
  assert.equal(r.usage.estimatedApiUsd,null);
  assert.equal(r.answer,"Latency fell.");
});
test("clear match prefers local, falls back to cloud on error",async()=>{
  const {request}=fixture({clear:true,fail:"local"});
  const r=await semanticAnswer(paper,"Latency?",evidenceModels(env,request));
  assert.deepEqual(r.usage.calls.slice(-2).map(c=>c.provider),["ollama","openai"]);
  assert.equal(r.usage.estimatedApiUsd,0.00025);
});
test("abstentions stop fallback",async()=>{
  const {request,requests}=fixture({id:0});
  const result=await semanticAnswer(paper,"Latency?",evidenceModels(env,request));
  assert.equal(result.status,"no_match");
  assert.equal(requests.length,3);
});
test("missing prices or tokens keep costs unknown",async()=>{
  for (const missing of [true,false]) {
    const {request}=fixture({noUsage:missing});
    const result=await semanticAnswer(paper,"Latency?",evidenceModels(missing?env:
      {...env,EVIDENCE_INPUT_USD_PER_M:""},request));
    assert.equal(result.usage.estimatedApiUsd,null);
  }
});
