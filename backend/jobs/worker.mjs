import {jobs, validId} from "./core.mjs";
import {storage,kafka,topic,ensureTopic} from "./transport.mjs";
await ensureTopic();
const store = storage();
const consumer = kafka.consumer({groupId:"crew-evidence-v1",sessionTimeout:30000});
const {processJob} = jobs(store);
await consumer.connect();
await consumer.subscribe({topic,fromBeginning:true});
await consumer.run({
  eachMessage:async ({message,heartbeat})=>{
    const id = message.value?.toString();
    if (!validId(id)) return;
    const timer = setInterval(()=>heartbeat().catch(()=>{}),3000);
    try { await processJob(id); }
    finally { clearInterval(timer); }
  }
});
for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,async()=>{
  await consumer.disconnect();
  store.close();
});
