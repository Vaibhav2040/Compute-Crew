// backend/index.js
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { connectDB } from "./database.js";
import { requireSession } from "./session.mjs";
import authRoutes from "./routes/auth.js";
import summaryRoutes from "./routes/Summariser.js";
// import * as FormData from "form-data";

dotenv.config();
const app = express();
app.use(express.json());
app.use(cors());
if (process.env.ENABLE_EVIDENCE_JOBS === "1") {
  const { mount } = await import("./jobs/api.mjs");
  await mount(summaryRoutes);
}
// Connect to MongoDB
connectDB();

// Auth API
app.use("/api/auth", authRoutes);
app.use("/api/summary", (req,res,next)=>{
  if (req.method==="GET" && req.path==="/research-list") return next();
  return requireSession(req,res,next);
}, summaryRoutes);


app.listen(process.env.PORT, () => console.log("Server running on port 5000"));
