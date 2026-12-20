// Single-query CLI. The benchmark keeps the same model loaded across queries.
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {inputOf} from "../jobs/core.mjs";

const input=inputOf(JSON.parse(readFileSync(0,"utf8")));
if (!input || !process.argv[2]) throw Error("Provide a model directory and JSON with text and question");
const {text:context,question}=input;
const ranges=Array.from(new Intl.Segmenter("en",{granularity:"sentence"}).segment(context),
  ({index,segment})=>[index,index+segment.length]);
const child=spawnSync("python3",[fileURLToPath(new URL("reader.py",import.meta.url)),process.argv[2]],{
  input:JSON.stringify([{id:"query",question,context,sentences:ranges}]),
  encoding:"utf8",timeout:60000
});
if(child.error || child.status!==0) throw child.error || Error(child.stderr);
const [start,end,margin]=JSON.parse(child.stdout).query;
const threshold=Number(readFileSync(new URL("reader-threshold.txt",import.meta.url),"utf8"));
if(!Number.isFinite(margin) || !Number.isFinite(threshold) ||
   !ranges.some(([a,b])=>a===start && b===end)) throw Error("Invalid reader output");
const passages=margin>=threshold?[{start,end,quote:context.slice(start,end)}]:[];
console.log(JSON.stringify({status:passages.length?"matches":"no_match",passages,margin}));
