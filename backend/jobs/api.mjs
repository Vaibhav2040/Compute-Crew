import {metrics} from "./metrics.mjs";
import {jobs,inputOf,validId} from "./core.mjs";
import {publisher,storage} from "./transport.mjs";
export async function mount(router) {
  const producer = await publisher();
  const store = storage();
  const monitor = await metrics("API");
  const service = jobs(store,producer.send);
  router.post("/jobs", monitor.http("submit"), async (req,res)=>{
    const input = inputOf(req.body);
    if (!input) return res.status(400).json({error:"Invalid text, question or mode"});
    try {
      const id = await service.submit(input,req.ownerId);
      res.status(202).json({id});
    } catch { res.status(503).json({error:"Queue unavailable"}); }
  });
  router.get("/jobs/:id", monitor.http("poll"), async (req,res)=>{
    res.set("Cache-Control","no-store");
    try {
      const data = validId(req.params.id) && await service.status(req.params.id,req.ownerId);
      if (!data) return res.status(404).json({error:"Unknown or expired job"});
      res.json(data);
    } catch { res.status(503).json({error:"Status unavailable"}); }
  });
  return async () => { monitor.close(); store.close(); await producer.close(); };
}
