import {closeSearchCache} from "./search-cache.mjs";
import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { connectDB } from "./database.js";
import { requireSession } from "./session.mjs";
import authRoutes from "./routes/auth.js";
import summaryRoutes from "./routes/Summariser.js";

const searchOnly = process.env.CREW_SEARCH_ONLY === "1";
const app = express();
app.disable("x-powered-by");
app.use(cors({origin:process.env.FRONTEND_ORIGIN || "http://localhost:3000"}));
app.use(express.json({limit:"100kb"}));
app.get("/healthz", (_req,res)=>{
  // The portfolio checks search readiness without access to other routes.
  if (searchOnly) {
    res.vary("Origin");
    const portfolio = "https://vaibhav-patel.sugaryhinny1026.chatgpt.site";
    if (_req.get("Origin") === portfolio) res.set("Access-Control-Allow-Origin", portfolio);
  }
  const ready = searchOnly || mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ready, mode:searchOnly?"search":"accounts"});
});

let closeJobs;
if (!searchOnly) {
  if (!process.env.MONGO_URI || !process.env.JWT_SECRET)
    throw Error("Account mode requires MONGO_URI and JWT_SECRET");
  await connectDB();
  if (process.env.ENABLE_EVIDENCE_JOBS === "1") {
    const { mount } = await import("./jobs/api.mjs");
    closeJobs = await mount(summaryRoutes);
  }
  app.use("/api/auth",authRoutes);
}
app.use("/api/summary",(req,res,next)=>{
  if (req.method==="GET" && req.path==="/research-list") return next();
  if (searchOnly) {
    if (req.method==="POST" && req.path==="/abstract-evidence") return next();
    return res.sendStatus(404);
  }
  return requireSession(req,res,next);
},summaryRoutes);

const server = app.listen(Number(process.env.PORT || 5000),()=>{
  console.log("Compute Crew listening on",server.address().port);
});
process.once("SIGTERM",()=>server.close(async()=>{
  closeSearchCache();
  await closeJobs?.();
  if (!searchOnly) await mongoose.disconnect();
}));
