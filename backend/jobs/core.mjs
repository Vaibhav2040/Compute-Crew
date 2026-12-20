import { createHash, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { findEvidence } from "../evidence.mjs";
import { semanticAnswer, localModels } from "../semantic.mjs";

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
  const models = localModels();
  if (!models) throw Error("Models unavailable");
  return semanticAnswer(text, question, models);
}

export function jobs(store, publish, run = analyze, sleep = wait) {
  async function submit(input) {
    const id = randomUUID();
    const record = { state:"queued", attempts:0, input };
    await store.put(id, record);
    try { await publish(id); }
    catch (error) {
      await store.swap(id, record, {state:"failed", attempts:0, error:"publish_failed"});
      throw error;
    }
    return id;
  }

  async function status(id) {
    const record = await store.read(id);
    if (!record) return null;
    const {input, ...publicFields} = record;
    return {id, ...publicFields};
  }

  async function processJob(id) {
    let record = await store.read(id);
    if (!record?.input) return; // expired or terminal message replay
    const {input} = record;
    const key = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const cached = await store.cached(key);
    if (cached) {
      await store.swap(id,record,{state:"completed",attempts:record.attempts,cached:true,result:cached});
      return;
    }
    while (record.attempts < 3) {
      const active = {state:"running",attempts:record.attempts+1,input};
      if (!await store.swap(id,record,active)) return;
      record = active;
      let result;
      try { result = await run(input); }
      catch {
        if (record.attempts === 3) break;
        await sleep(500 * 2 ** (record.attempts-1));
        continue;
      }
      if (result.status === "too_long") {
        await store.swap(id,record,{state:"failed",attempts:record.attempts,error:"too_long"});
        return;
      }
      await store.save(key,result);
      await store.swap(id,record,{state:"completed",attempts:record.attempts,cached:false,result});
      return;
    }
    await store.swap(id,record,{state:"failed",attempts:record.attempts,error:"analysis_failed"});
  }
  return {submit,status,processJob};
}
