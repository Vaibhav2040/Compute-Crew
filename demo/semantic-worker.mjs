import * as ort from "./ort.wasm.min.mjs";
import { supportsScope } from "./evidence.mjs";
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL("./",import.meta.url).href;
let vocab,session;
async function init(){
vocab=new Map((await (await fetch("./vocab.txt")).text()).split(/\r?\n/).map((v,i)=>[v,i]));
session=await ort.InferenceSession.create("./model_quantized.onnx",{executionProviders:["wasm"]});
}

// English uncased WordPiece with the model's own vocabulary.
function tokenize(text) {
 const out=[vocab.get("[CLS]")];
 for (const word of text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").match(/[\p{L}\p{N}]+|[^\s]/gu)||[]) {
   let start=0;
   const pieces=[];
   while(start<word.length){
     let end=word.length, token;
     while(end>start){
       token=vocab.get((start?"##":"")+word.slice(start,end));
       if(token!==undefined)break;
       end--;
     }
     if(end===start || word.length>100){pieces.length=0;pieces.push(vocab.get("[UNK]"));break;}
     pieces.push(token);start=end;
   }
   out.push(...pieces);
   if(out.length>=127)break;
 }
 return [...out.slice(0,127),vocab.get("[SEP]")];
}
async function vector(text){
 const ids=tokenize(text);
 const feeds={};
 for(const name of session.inputNames){
   const values=name==="input_ids"?ids:ids.map(()=>name==="attention_mask"?1:0);
   feeds[name]=new ort.Tensor("int64",BigInt64Array.from(values,BigInt),[1,ids.length]);
 }
 const output=await session.run(feeds);
 const t=output.last_hidden_state||output[session.outputNames[0]];
 const v=new Float32Array(t.dims.at(-1));
 for(let i=0;i<t.data.length;i++) v[i%v.length]+=t.data[i];
 const norm=Math.hypot(...v);
 if(!norm)throw Error("Empty embedding");
 return v.map(n=>n/norm);
}
let previous,segments;
self.onmessage=async({data:{text,question}})=>{
 try{
   if(!session)await init();
   const q=await vector(question);
   if(previous!==text){
     previous=text;segments=[];
     for(const {segment,index} of new Intl.Segmenter("en",{granularity:"sentence"}).segment(text)){
       for(let i=0;i<segment.length;i+=440){
         const raw=segment.slice(i,i+440), quote=raw.trim();
         if(!quote)continue;
         const start=index+i+raw.indexOf(quote);
         segments.push({quote,start,end:start+quote.length});
       }
     }
   }
   if(segments.length>150)throw Error("Too many segments");
   const passages=[];
   for(const item of segments){
     if(!supportsScope(question,item.quote))continue;
     item.v??=await vector(item.quote);
     const score=q.reduce((sum,n,i)=>sum+n*item.v[i],0);
     if(score>=0.45)passages.push({start:item.start,end:item.end,quote:item.quote,score});
   }
   passages.sort((a,b)=>b.score-a.score);
   self.postMessage({passages:passages.slice(0,3),status:passages.length?"matches":"no_match"});
 }catch{self.postMessage({error:true})}
};
