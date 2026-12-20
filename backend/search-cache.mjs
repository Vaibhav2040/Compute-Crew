import {createHash} from "node:crypto";
import Redis from "ioredis";

const url=process.env.SEARCH_REDIS_URL;
const cache=url?new Redis(url,{connectTimeout:1200,commandTimeout:1500,maxRetriesPerRequest:1,enableOfflineQueue:false}):null;
cache?.on("error",()=>{}); // Redis is optional. Serve fresh results on outages.
export function closeSearchCache(){cache?.disconnect();}
const pending=new Map();
export async function searchCached(query,load){
  const key="crew:arxiv:v1:"+createHash("sha256").update(query).digest("hex");
  if(cache?.status==="ready"){
    try{
      const data=await cache.get(key);
      if(data) return {rows:JSON.parse(data),state:"HIT"};
    }catch{/* Continue without a cache. */}
  }
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{
    const rows=await load();
    if(cache?.status==="ready"){
      try{
        await cache.set(key,JSON.stringify(rows),"EX",600);
        return {rows,state:"MISS"};
      }catch{/* Return the source data. */}
    }
    return {rows,state:"BYPASS"};
  })();
  pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
}
