import Redis from "ioredis";
import kafkaJS from "kafkajs";
export const topic = "compute-crew.evidence.v1";
export const kafka = new kafkaJS.Kafka({
  clientId:"compute-crew", brokers:(process.env.KAFKA_BROKERS || "127.0.0.1:9092").split(",")
});
export function storage() {
  const redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {maxRetriesPerRequest:1});
  const job = id => "crew:job:" + id;
  const cache = key => "crew:result:v1:" + (process.env.CACHE_VERSION || "default") + ":" + key;
  return {
    put:(id,data)=>redis.set(job(id),JSON.stringify(data),"EX",3600),
    read:async id=>JSON.parse(await redis.get(job(id))),
    swap:(id,before,after)=>redis.eval(
      "if redis.call('get',KEYS[1]) ~= ARGV[1] then return 0 end " +
      "redis.call('set',KEYS[1],ARGV[2],'EX',3600) return 1",
      1,job(id),JSON.stringify(before),JSON.stringify(after)),
    cached:async key=>JSON.parse(await redis.get(cache(key))),
    save:(key,data)=>redis.set(cache(key),JSON.stringify(data),"EX",600),
    close:()=>redis.disconnect()
  };
}
export async function publisher() {
  await ensureTopic();
  const producer = kafka.producer();
  await producer.connect();
  return {send:id=>producer.send({topic,messages:[{key:id,value:id}]}),
    close:()=>producer.disconnect()};
}

// Local deployments bootstrap the topic before either client uses it.
export async function ensureTopic() {
  const admin = kafka.admin();
  await admin.connect();
  try {
    if ((await admin.listTopics()).includes(topic)) return;
    await admin.createTopics({waitForLeaders:true,topics:[
      {topic,numPartitions:3,replicationFactor:1}
    ]});
  } finally { await admin.disconnect(); }
}
