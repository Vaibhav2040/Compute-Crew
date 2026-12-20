# Ask a paper for evidence

POST /api/summary/extract-pdf-text with a trusted PDF URL in pdfUrl, a question
(up to 500 characters), and mode set to semantic. Omit mode for keyword search.
Omit both question and mode for the original summary.

For local development, run a compatible model server on 127.0.0.1 port 11434
with /v1/embeddings and /v1/chat/completions. Set EVIDENCE_EMBED_MODEL and
EVIDENCE_CHAT_MODEL to the installed model names before starting the backend.
The embedding endpoint must support arrays and return indexed vectors.
Both settings are required. No external fallback by default.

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

## Optional selection providers and request costs

Embeddings always use the local server. Both the synchronous semantic route
and the async worker use local selection by default. The evaluation runner
stays local even when the following settings are present.

Only enable cloud selection in a trusted environment with permission to share
paper excerpts and pay for calls. Configure EVIDENCE_ALLOW_OPENAI=1,
EVIDENCE_OPENAI_MODEL and OPENAI_API_KEY in the server or worker environment.
Keep credentials out of source control. Choose a chat model that accepts JSON
object output, temperature zero and max_tokens. The API sends the question and
up to five candidate passages to OpenAI when the top two cosine scores differ
by less than 0.05 or local selection fails. Close scores use OpenAI first,
otherwise Ollama goes first. A selection request or JSON parsing error tries
the other provider once within the overall deadline. An explicit abstention
or out-of-range ID stops selection. A queued job may retry the entire operation
up to three attempts. Embedding errors never trigger a cloud upload.

Set EVIDENCE_INPUT_USD_PER_M and EVIDENCE_OUTPUT_USD_PER_M to the chosen
model's USD rates per million tokens. Each semantic result includes usage.calls
with provider, operation, model, status, input and output tokens and estimated
API dollars. Job results aggregate recorded attempts and exclude charges from
the original cache fill. Unknown token counts or cloud prices produce null
for the affected totals. Local API fees are recorded as zero. The estimate
excludes hosting, electricity, discounts, cached-input pricing and any calls
lost during worker crashes. Reconcile against provider billing before using
these values for accounting.

The 0.05 routing margin is a heuristic. Provider tests use synthetic responses
and illustrative prices. No improvement in answer quality or cost is assumed.
