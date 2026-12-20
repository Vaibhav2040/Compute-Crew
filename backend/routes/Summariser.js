import { evidenceModels } from "../providers.mjs";
import { semanticAnswer } from "../semantic.mjs";
import { findEvidence } from "../evidence.mjs";
import express from "express";
import axios from "axios";
import xml2js from "xml2js";
import { createRequire } from "module";
import crypto from "crypto";
import Summaries from "../models/Summaries.js";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

const summaryCache = new Map(); // In-memory cache

const router = express.Router();

function getRandomQuery() {
    const topics = [
      "machine learning",
      "neural networks",
      "quantum computing",
      "natural language processing",
      "computer vision",
      "reinforcement learning"
    ];
    return topics[Math.floor(Math.random() * topics.length)];
  }
async function arxivBytes(url,limit) {
  const response = await fetch(url,{redirect:"error",signal:AbortSignal.timeout(20000)});
  if (!response.ok || !response.body) throw Error("arXiv returned HTTP "+response.status);
  const chunks=[];
  let bytes=0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > limit) throw Error("arXiv response exceeds limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Route to search for papers
router.get("/research-list", async (req, res) => {
    if (req.query.q !== undefined && (typeof req.query.q !== "string" || req.query.q.length > 300)) return res.sendStatus(400);
    const searchTerm = req.query.q?.trim() || getRandomQuery();
    const apiUrl = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(searchTerm)}&max_results=20`;
  
    try {
      const xml = await arxivBytes(apiUrl,2_000_000);
      
      xml2js.parseString(xml.toString("utf8"), { explicitArray: false }, (err, result) => {
        if (err) {
          console.error("XML Parse Error:", err);
          return res.status(500).json({ error: "Failed to parse response" });
        }
  
        const entries = result?.feed?.entry;
        if (!entries) return res.json([]);
        const papers = Array.isArray(entries) ? entries : [entries];
  
        const formatted = papers.filter(paper => paper?.title && paper.author).map(paper => ({
          title: paper.title.trim(),
          published: paper.published,
          authors: Array.isArray(paper.author)
            ? paper.author.map(a => a.name)
            : [paper.author.name],
          pdfUrl: [paper.link].flat().find(link => link?.$?.type === "application/pdf")?.$.href || paper.id?.replace("/abs/", "/pdf/"),
          summary: paper.summary?.trim()
        }));
  
        res.json(formatted);
      });
    } catch (error) {
      console.error("arXiv API Error:", error.message);
      res.status(500).json({ error: "Failed to fetch research papers" });
    }
  });
  
  function preprocessText(text) {
    return text
      .replace(/\n+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2') // fix merged words
      .replace(/[^a-zA-Z0-9.,;:(){}\[\]\s-]/g, '') // strip weird characters
      .replace(/(page \d+|doi:.*|https?:\/\/\S+)/gi, '')
      .trim();
  }
  
  function getTextHash(text) {
    return crypto.createHash("sha256").update(text).digest("hex");
  }
  
  async function summarizeText(text) {
    const cleanText = preprocessText(text);
    const slicedText = cleanText.slice(0, 10000);
    const hash = getTextHash(slicedText);
  
    if (summaryCache.has(hash)) {
      return summaryCache.get(hash);
    }
  
    const model = slicedText.length < 3000
      ? "google/pegasus-xsum"
      : "pszemraj/led-large-book-summary";
  
    const prompt = `
  You are a helpful research summarization assistant.
  
  Summarize the following academic paper clearly and in formal tone. Focus on the main problem, methods, results, and conclusions. Avoid repetition and ignore names, emails, or footers.
  
  Text:
  """
  ${slicedText}
  """`;
  
    try {
      const response = await axios.post(
        `https://api-inference.huggingface.co/models/${model}`,
        { inputs: prompt },
        {
          headers: {
            Authorization: `Bearer ${process.env.HUGGINGFACE_API_KEY}`,
            "Content-Type": "application/json",
          },
        }
      );
  
      const raw = response.data[0];
      const summary = raw?.generated_text?.trim() || raw?.summary_text?.trim() || "Summary not generated.";
  
      summaryCache.set(hash, summary);
      return summary;
    } catch (err) {
      console.error("❌ Hugging Face model error:", err.response?.data || err.message);
      throw new Error("Failed to generate summary. Model may be busy or unavailable.");
    }
  }
  
  // Hugging Face Pegasus-XSum Summarization
//   async function summarizeText(text) {
//     const CHUNK_SIZE = 3000;
//     const cleanText = preprocessText(text);
//     const chunks = [];
  
//     for (let i = 0; i < cleanText.length; i += CHUNK_SIZE) {
//       chunks.push(cleanText.slice(i, i + CHUNK_SIZE));
//     }
//     for (const chunk of chunks) {
//       try {
//         const response = await axios.post(
//           "https://api-inference.huggingface.co/models/pszemraj/led-large-book-summary",
//           { inputs: chunk },
//           {
//             headers: {
//               Authorization: `Bearer ${process.env.HUGGINGFACE_API_KEY}`,
//               "Content-Type": "application/json",
//             },
//           }
//         );
//         console.log("response.data[0]: ", response.data[0])
//         const summary = response.data[0]?.summary_text?.trim();
//         return summary || "Summary not generated.";
//       } catch (err) {
//         console.error("Hugging Face model error:", err.response?.data || err.message);
//         throw new Error("Model is unavailable or busy. Try again later.");
//       }
//     }
  
//     const formatted = summary
//   .split(/(?<=\\.)\\s+/)
//   .map(s => `<li>${s.trim()}</li>`)
//   .join('\n');
// return `<ul>${formatted}</ul>`;
//   }
  
router.post("/abstract-evidence", (req,res) => {
  const {text,question} = req.body ?? {};
  if (typeof text !== "string" || !text.trim() || text.length > 20000 ||
      typeof question !== "string" || !question.trim() || question.length > 500)
    return res.status(400).json({error:"Invalid abstract or question"});
  return res.json(findEvidence(text,question));
});

function withContext(result,text) {
  return {...result,passages:(result.passages || []).map(hit=>({
    ...hit, before:text.slice(Math.max(0,hit.start-160),hit.start),
    after:text.slice(hit.end,hit.end+160)
  }))};
}

  // Step 1: Extract PDF Text and pass to summarizer
  router.post("/extract-pdf-text", async (req, res) => {
    const { pdfUrl } = req.body;
    const { question } = req.body;
    if (question !== undefined && (typeof question !== "string" || !question.trim() || question.length > 500)) {
      return res.status(400).json({ error: "Expected a question of 1–500 characters." });
    }
  
    const match = typeof pdfUrl === "string" && /^https?:\/\/(?:www\.)?arxiv\.org\/pdf\/((?:[0-9]{4}\.[0-9]{4,5}|[a-zA-Z.-]+\/[0-9]{7})(?:v[0-9]+)?)(?:\.pdf)?$/.exec(pdfUrl);
    if (!match) return res.status(400).json({error:"Select an arXiv PDF"});
    const sourceUrl = "https://arxiv.org/pdf/" + match[1];

    const semantic = req.body.mode === "semantic";
    if (semantic && !question) return res.status(400).json({ error: "Question required" });
    const models = semantic && evidenceModels();
    if (semantic && !models) return res.status(503).json({ error: "Local models disabled" });

    try {
      const data = await arxivBytes(sourceUrl,12*1024*1024);
      if (data.subarray(0,5).toString() !== "%PDF-") return res.sendStatus(415);
      const pdfData = await pdfParse(data, {max:100});
      if (pdfData.numpages > 100) return res.status(413).json({error:"Paper exceeds 100 pages"});

      if (semantic) {
        try {
          const result = await semanticAnswer(pdfData.text, question, models);
          return res.status(result.status === "too_long" ? 413 : 200).json({ pdfUrl, ...withContext(result,pdfData.text) });
        } catch (error) {
          return res.status(502).json({ error: "Evidence inference failed", usage:error.usage });
        }
      }
      if (question !== undefined) {
        return res.json({ pdfUrl, ...withContext(findEvidence(pdfData.text, question),pdfData.text) });
      }
      const summary = await summarizeText(pdfData.text);

      res.json({ summary });
  
    } catch (error) {
      console.error("PDF Processing Error:", error.response?.data || error.message);
      res.status(500).json({ error: "Failed to extract and summarize PDF." });
    }
  });

//   save summaries in DB

router.post('/save-summary', async (req, res) => {
    try {
      const { pdfUrl, summary } = req.body ?? {};
      const userId = req.ownerId;
      if (req.body?.userId && req.body.userId !== userId) return res.sendStatus(403);
      if (typeof pdfUrl !== "string" || typeof summary !== "string") return res.sendStatus(400);
  
      if (!userId || !pdfUrl || !summary) {
        return res.status(400).json({ message: 'Missing fields' });
      }
  
      // 🔍 Check if already exists for same user and PDF
      const existing = await Summaries.findOne({ userId, pdfUrl });
  
      if (existing) {
        return res.status(409).json({ message: 'Summary already exists for this PDF and user.' });
      }
  
      const newSummary = new Summaries({ userId, pdfUrl, summary });
      await newSummary.save();
  
      res.status(201).json({ message: 'Summary saved successfully' });
    } catch (err) {
      res.status(500).json({ message: 'Error saving summary', error: err.message });
    }
  });
  
//   Get summaries of login user

router.get('/user-summaries/:userId', async (req, res) => {
    try {
      const userId = req.ownerId;
      if (req.params.userId !== userId) return res.sendStatus(403);
  
      if (!userId) {
        return res.status(400).json({ message: 'User ID is required' });
      }
  
      const summaries = await Summaries.find({ userId }).sort({ createdAt: -1 });
  
      res.status(200).json(summaries);
    } catch (err) {
      res.status(500).json({ message: 'Error fetching summaries', error: err.message });
    }
  });

  export default router;
