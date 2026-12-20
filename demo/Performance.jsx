import React,{useState} from "react";
import data from "./benchmarks.json";
import "./performance.css";
const {validation:{reports,reader},batches,timings}=data;
const repo="https://github.com/Vaibhav2040/Compute-Crew/blob/cdc68554e5f148262c1ea81008f5cdae0f2ee18e/backend/";
const queue=["miss","hit"].map(event=>{
  const values=timings.filter(x=>x.event===event).flatMap(x=>x.ms).sort((a,b)=>a-b);
  const seconds=batches.filter(x=>x.event===event).reduce((s,x)=>s+x.seconds,0);
  const pct=p=>values[Math.ceil(values.length*p)-1];
  return [values.length/seconds,pct(.5),pct(.95),pct(.99)];
});
function download(){
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  link.download="compute-crew-benchmarks.json";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
function Switch({items,index,set}){
  return <div className="pf-switch">{items.map((label,i)=><button key={label}
    aria-pressed={index===i} onClick={()=>set(i)}>{label}</button>)}</div>;
}
function Bars({names,values,max=100,unit="%",digits=0}){
  return names.map((name,i)=><div className="pf-row" key={name}>
    <div>{name}</div><div className="pf-track"><div style={{width:100*values[i]/max+"%"}}/></div>
    <strong>{values[i].toFixed(digits)}{unit}</strong></div>);
}
function Costs(){
  const [spend,budget]=useState("0"),[count,volume]=useState("10000");
  const valid=spend!=="" && Number.isFinite(+spend) && +spend>=0 && Number.isSafeInteger(+count) && +count>0;
  return <section>
    <small>03 &nbsp; / &nbsp; COST ESTIMATE</small>
    <h2>Cost per request</h2>
    <p>The local tests used $0 in paid model APIs. Hosting, electricity and hardware costs were unmeasured. Enter your own total monthly cost to estimate a deployment.</p>
    <div className="pf-cost">
      <label>Monthly cost (USD)<input type="number" min="0" step="any" value={spend} onChange={e=>budget(e.target.value)}/></label>
      <label>Monthly requests<input type="number" min="1" value={count} onChange={e=>volume(e.target.value)}/></label>
      <output aria-live="polite">{valid?<><strong>{(+spend/+count).toLocaleString("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:9})}</strong> per request</>:"Enter a nonnegative cost and a positive whole request count."}</output>
    </div>
  </section>;
}
export default function Performance(){
  const [metric,pick]=useState(0),[q,change]=useState(0),[threshold,adjust]=useState(reader.threshold);
  const kept=reader.rows.filter(row=>row[5]>=threshold);
  const count=key=>kept.filter(row=>row[1]===key).length;
  const models=[reports.keyword,reports.semantic,{hit:count("hit"),unsupported:count("unsupported"),abstain:100-count("unsupported")}];
  const field=["hit","unsupported","abstain"][metric];
  const values=queue.map(row=>row[q]);
  return <div className="pf">
    <div className="pf-intro"><p>Recorded local benchmarks · 200 questions and 6,000 queue jobs</p>
      <button className="primary" onClick={download}>↓ Download JSON</button></div>
    <section>
      <small>01 &nbsp; / &nbsp; EVIDENCE QUALITY</small>
      <h2>When should the reader answer?</h2>
      <p>Each method saw the same SQuAD 2.0 paragraphs. Half the questions had an annotated answer. The rest had no supporting answer.</p>
      <Switch items={["Answer hits","Unsupported matches","Correct rejections"]} index={metric} set={pick}/>
      <p>{["Top passage contains an annotated answer · Higher is better","Passage returned for an unanswerable question · Lower is better","No passage returned for an unanswerable question · Higher is better"][metric]}</p>
      <Bars names={["Keyword","MiniLM + Qwen","RoBERTa"]} values={models.map(x=>x[field])}/>
      <div className="pf-slider">
        <div><label htmlFor="margin">RoBERTa cutoff &nbsp; <strong>{threshold}</strong></label>
        <button onClick={()=>adjust(reader.threshold)}>Reset to {reader.threshold}</button></div>
        <input id="margin" type="range" min="-8" max="8" step="1" value={threshold} onChange={e=>adjust(+e.target.value)}/>
        <div aria-live="polite">{threshold===reader.threshold?"Published run":"Simulation on saved scores"} · {count("hit")} hits, {count("wrong")} wrong passages and {100-count("hit")-count("wrong")} misses on 100 answerable questions. {count("unsupported")} unsupported matches on 100 unanswerable questions.</div>
      </div>
      <p>A higher cutoff rejects more candidates. RoBERTa was trained for SQuAD. Research abstracts still need separate testing. The public reader runs MiniLM alone.</p>
      <a href={repo+"eval/VALIDATION.md"}>Validation method and raw scores ↗</a>
    </section>
    <section>
      <small>02 &nbsp; / &nbsp; KAFKA AND REDIS</small>
      <h2>How much did caching help?</h2>
      <p>Eight clients submitted 3,000 fresh and 3,000 repeated keyword jobs. All returned the expected quote and cache status.</p>
      <Switch items={["Throughput","Median","p95","p99"]} index={q} set={change}/>
      <p>{q?"Submission to observed completion · Lower is better":"Completed jobs per second · Higher is better"}</p>
      <Bars names={["Fresh","Cached"]} values={values} max={Math.max(...values)*1.05} digits={q?2:1} unit={q?" ms":" jobs/s"}/>
      <div className="pf-note">{Math.abs((values[1]/values[0]-1)*100).toFixed(1)}% {q?"lower latency":"higher throughput"} with cached results</div>
      <p>Fresh batches ran first. Warm-up may affect the difference. This test excluded model inference and public network traffic.</p>
      <a href={repo+"jobs/monitoring/README.md"}>Queue setup and raw timings ↗</a>
    </section>
    <Costs/>
  </div>;
}
