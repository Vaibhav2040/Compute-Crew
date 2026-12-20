# Compute Crew public demo

[Open the live demo](https://compute-crew.sugaryhinny1026.chatgpt.site)

This static React build runs keyword retrieval in the visitor's browser. It
ships a 20-paper metadata snapshot from the arXiv API for the query
[Retrieval augmented generation](https://export.arxiv.org/api/query?search_query=all:Retrieval%20augmented%20generation&max_results=20).
Authors and source links are included with each abstract. Local additions,
saved papers and question history use browser storage. Use public text only.

From demo run `npm ci` followed by `npm run build`. Serve the dist directory
with any static host. No database, tokens or backend are required.
The Lab runs the same 24 synthetic questions as the backend keyword evaluation.
Keep evidence.mjs and cases.json synchronized with the backend copies.
The workflow builds the demo artifact. Publishing to the live site is separate.

Live arXiv searches send the query to the Render search API. The rest of the demo works without that API.

The full application remains on the development branch. It needs a JWT secret,
MongoDB and optional worker services. Do not deploy the full backend with the
demo. See the deployment checklist for remaining production controls.

## Performance dashboard

[Open Performance](https://compute-crew.sugaryhinny1026.chatgpt.site/#performance) to compare the recorded validation and queue runs. Move the cutoff to reclassify saved reader candidates without running inference. Reset restores the published threshold. Cost estimates use only the two inputs on the page.

The build runs `benchmarks.mjs` to combine the validation JSON and queue NDJSON from the backend directory. Download JSON exports those same records. Model outcomes describe the original 200-question run. RoBERTa rows include pre-rejection scores for replay. The download excludes calculator inputs, personal queries and browser history.
