# Ask a paper for evidence

POST /api/summary/extract-pdf-text with a trusted PDF URL in pdfUrl, a question
(up to 500 characters), and mode set to semantic. Omit mode for keyword search.
Omit both question and mode for the original summary.

For local development, run a compatible model server on 127.0.0.1 port 11434
with /v1/embeddings and /v1/chat/completions. Set EVIDENCE_EMBED_MODEL and
EVIDENCE_CHAT_MODEL to the installed model names before starting the backend.
The embedding endpoint must support arrays and return indexed vectors.
Both settings are required. No automatic external fallback.

The server embeds sentences in batches of 16 on each request. It splits long
sentences at 800 UTF-16 units. It sends up to five candidates above a provisional
0.45 cosine similarity floor to the chat model. The model selects a passage ID.
The API copies the quote from parsed text to prevent fabricated wording.
start is inclusive and end exclusive in UTF-16 units, not PDF page coordinates.
No selection yields no_match and a null answer. A real quote can still be
irrelevant or misleading. Check the context before relying on it.

Limits are 80,000 UTF-16 units and 256 chunks (413). Disabled models return
503 and inference failures return 502. The inference deadline is 60 seconds.
Keep this route local until PDF downloads have URL controls, size limits,
authentication and rate limits. The inference limits apply after PDF parsing.

Run from the repository root with Node 24

    node --test backend/evidence.test.mjs backend/semantic.test.mjs

Semantic tests simulate embeddings and model responses. For live evaluation,
label answerable and unanswerable questions on held-out papers. Compare
keyword and semantic retrieval on matching top passages, false answers on
unanswerable questions and median/p95 latency. Record model versions and
hardware. Tune the threshold on a separate development set.
