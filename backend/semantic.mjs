import { supportsScope } from "./evidence.mjs";
import { evidenceModels, usage } from "./providers.mjs";

// Keep the evaluation runner local even on cloud-enabled deployments.
export function localModels(env=process.env, request=fetch) {
  return evidenceModels({...env,EVIDENCE_ALLOW_OPENAI:"0"},request);
}

function unit(v) {
  if (!Array.isArray(v) || !v.every(Number.isFinite)) throw Error("Invalid vector");
  const n = Math.sqrt(v.reduce((s,x) => s + x*x, 0));
  if (!n || !Number.isFinite(n)) throw Error("Invalid norm");
  return v.map(x => x/n);
}

export async function semanticAnswer(text, question, models) {
  const start = models?.calls?.length ?? 0;
  try {
    const result = await retrieve(text, question, models);
    return {...result, usage:usage(models?.calls?.slice(start))};
  } catch (error) {
    throw Object.assign(new Error("Evidence inference failed: "+error.message),
      {usage:usage(models?.calls?.slice(start))});
  }
}

async function retrieve(text, question, models) {
  const empty = { status: "no_match", answer: null, passages: [] };
  if (text.length > 80000) return { status: "too_long" };
  const chunks = [];
  for (const {segment,index} of new Intl.Segmenter("en",{granularity:"sentence"}).segment(text)) {
    for (let i=0; i<segment.length; i+=800) {
      const raw = segment.slice(i,i+800);
      const quote = raw.trim();
      if (!quote) continue;
      const start = index + i + raw.indexOf(quote);
      chunks.push({quote,start,end:start+quote.length});
      if (chunks.length > 256) return { status: "too_long" };
    }
  }
  if (!chunks.length) return empty;
  const signal = AbortSignal.timeout(60000);
  const [query] = await models.vectors([question],signal);
  const q = unit(query);
  const best = [];
  for (let i=0; i<chunks.length; i+=16) {
    const batch = chunks.slice(i,i+16);
    const vectors = await models.vectors(batch.map(c=>c.quote),signal);
    batch.forEach((chunk,j) => {
      const v = unit(vectors[j]);
      if (v.length !== q.length) throw Error("Dimension mismatch");
      const score = v.reduce((s,x,k)=>s+x*q[k],0);
      if (score >= 0.45 && supportsScope(question,chunk.quote)) best.push({...chunk,score});
    });
  }
  const top = best.sort((a,b)=>b.score-a.score).slice(0,5);
  if (!top.length) return empty;
  const ambiguous = top.length > 1 && top[0].score-top[1].score < 0.05;
  const id = await models.select(question,top.map(({quote},i)=>({id:i+1,quote})),signal,ambiguous);
  if (!Number.isInteger(id) || id<1 || id>top.length) return empty;
  const hit = top[id-1];
  return {status:"matches",answer:hit.quote,passages:[hit]};
}
