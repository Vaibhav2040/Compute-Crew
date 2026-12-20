import { createHash, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { findEvidence } from "../evidence.mjs";
import { evidenceModels, usage } from "../providers.mjs";
import { semanticAnswer } from "../semantic.mjs";

export const validId = id => /^[a-f0-9-]{36}$/.test(id);
export function inputOf(body) {
  const { text, question, mode = "keyword" } = body ?? {};
  if (typeof text !== "string" || !text.trim() || text.length > 80000 ||
      typeof question !== "string" || !question.trim() || question.length > 500 ||
      !["keyword","semantic"].includes(mode)) return null;
  return { text, question:question.trim(), mode };
}

export function analyze({text, question, mode}) {
  if (mode === "keyword") return findEvidence(text, question);
  const models = evidenceModels();
  if (!models) throw Error("Models unavailable");
  return semanticAnswer(text, question, models);
}

export function jobs(store, publish, run = analyze, sleep = wait) {
  async function submit(input,owner=null) {
    const id = randomUUID();
    const record = { state:"queued", attempts:0, owner, input };
    await store.put(id, record);
    try { await publish(id); }
    catch (error) {
      await store.swap(id, record, {owner,state:"failed", attempts:0, error:"publish_failed"});
      throw error;
    }
    return id;
  }

  async function status(id,requester=null) {
    const record = await store.read(id);
    if (!record || record.owner !== requester) return null;
    const {input, owner, calls, ...publicFields} = record;
    return {id, ...publicFields};
  }

  async function processJob(id) {
    let record = await store.read(id);
    if (!record?.input) return; // expired or terminal message replay
    const {input,owner} = record;
    const policy = input.mode==="semantic" ? [
      process.env.EVIDENCE_RUNTIME, process.env.EVIDENCE_EMBED_MODEL, process.env.EVIDENCE_CHAT_MODEL,
      process.env.EVIDENCE_ALLOW_OPENAI, process.env.EVIDENCE_OPENAI_MODEL,
      Boolean(process.env.OPENAI_API_KEY)
    ] : [];
    const calls = [...(record.calls ?? [])];
    const key = createHash("sha256").update(JSON.stringify(["scope-v1",owner,input,policy])).digest("hex");
    const cached = await store.cached(key);
    if (cached) {
      await store.swap(id,record,{owner,state:"completed",attempts:record.attempts,cached:true,result:{...cached,usage:usage(calls)}});
      return;
    }
    while (record.attempts < 3) {
      const active = {owner,state:"running",attempts:record.attempts+1,input,calls:[...calls]};
      if (!await store.swap(id,record,active)) return;
      record = active;
      let result;
      try { result = await run(input); }
      catch (error) {
        calls.push(...(error.usage?.calls ?? []));
        if (record.attempts === 3) break;
        await sleep(500 * 2 ** (record.attempts-1));
        continue;
      }
      calls.push(...(result.usage?.calls ?? []));
      if (result.status === "too_long") {
        await store.swap(id,record,{owner,state:"failed",attempts:record.attempts,error:"too_long"});
        return;
      }
      const {usage: ignored, ...cacheValue} = result;
      await store.save(key,cacheValue);
      result = {...result,usage:usage(calls)};
      await store.swap(id,record,{owner,state:"completed",attempts:record.attempts,cached:false,result});
      return;
    }
    await store.swap(id,record,{owner,state:"failed",attempts:record.attempts,error:"analysis_failed",...(calls.length?{usage:usage(calls)}:{})});
  }
  return {submit,status,processJob};
}
