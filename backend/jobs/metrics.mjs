import {createServer} from "node:http";
import {once} from "node:events";
import {Registry,Counter,Histogram} from "prom-client";

export async function metrics(role) {
  const registry = new Registry();
  const registers = [registry];
  const buckets = [.001,.005,.01,.025,.05,.1,.25,.5,1,2,5,10,30,60,120];
  const timing = new Histogram({name:"crew_duration_seconds",
    help:"Handler duration by operation and outcome",labelNames:["operation","outcome"],buckets,registers});
  const transitions = new Counter({name:"crew_transitions_total",
    help:"Successful Redis state transitions",labelNames:["event"],registers});
  const server = createServer(async (req,res)=>{
    if (req.url !== "/metrics" || req.method !== "GET") return res.writeHead(404).end();
    res.setHeader("Content-Type",registry.contentType);
    res.end(await registry.metrics());
  });
  const port = Number(process.env[role+"_METRICS_PORT"] || (role==="API"?9464:9465));
  server.listen(port,"127.0.0.1");
  await once(server,"listening");
  return {
    port:server.address().port,
    close:()=>server.close(),
    time:operation=>timing.startTimer({operation}),
    http:operation=>(_req,res,next)=>{
      const stop=timing.startTimer({operation});
      res.once("finish",()=>stop({outcome:String(res.statusCode)}));
      next();
    },
    instrument(store) {
      return {...store,async swap(id,before,after) {
        const changed=await store.swap(id,before,after);
        if (changed) {
          const event=after.state==="completed" ? (after.cached?"hit":"miss") :
            after.state==="running" && after.attempts>1 ? "retry" : after.state;
          transitions.inc({event});
        }
        return changed;
      }};
    }
  };
}
