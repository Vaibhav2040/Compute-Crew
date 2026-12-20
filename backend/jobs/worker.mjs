import {metrics} from "./metrics.mjs";
import {jobs, validId} from "./core.mjs";
import {storage,kafka,topic,ensureTopic} from "./transport.mjs";
await ensureTopic();
const monitor = await metrics("WORKER");
const store = monitor.instrument(storage());
const consumer = kafka.consumer({groupId:"crew-evidence-v1",sessionTimeout:30000});
const {processJob} = jobs(store);
await consumer.connect();
await consumer.subscribe({topic,fromBeginning:true});
await consumer.run({
  eachMessage:async ({message,heartbeat})=>{
    const id = message.value?.toString();
    if (!validId(id)) return;
    const timer = setInterval(()=>heartbeat().catch(()=>{}),3000);
    const stop=monitor.time("consume");
    try { await processJob(id); stop({outcome:"ack"}); }
    catch (error) { stop({outcome:"error"}); throw error; }
    finally { clearInterval(timer); }
  }
});
for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,async()=>{
  await consumer.disconnect();
  monitor.close();
  store.close();
});
