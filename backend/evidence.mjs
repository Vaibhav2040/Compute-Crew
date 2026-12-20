const ignore = new Set("a an the is are was were how what which who where why when did does do in of on to for by with and or this that paper study report reported".split(" "));
function terms(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => !ignore.has(word)));
}

// Offsets refer to pdf-parse text in JS UTF-16 units, before any normalization.
export function findEvidence(text, question) {
  const query = terms(question);
  const passages = [];
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  if (query.size) {
    for (const { segment, index } of segmenter.segment(text)) {
      const quote = segment.trim();
      if (!quote || quote.length > 1500) continue;
      if (!supportsScope(question,quote)) continue;
      const words = terms(quote);
      const matches = [...query].filter(word => words.has(word)).length;
      if (matches < Math.ceil(query.size * 0.6)) continue;
      const start = index + segment.indexOf(quote);
      passages.push({ quote, start, end: start + quote.length, matches });
    }
  }
  passages.sort((a,b) => b.matches - a.matches || a.start - b.start);
  return { status: passages.length ? "matches" : "no_match", passages: passages.slice(0,3) };
}

// A topical match does not establish a population, place or time period.
// Require the explicit restriction in the same sentence, including its relation.
export function supportsScope(question, quote) {
  const words = s => s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const q = words(question), source = words(quote);
  const cues = new Set(["in","among","during","before","after","for","on","within","between","under","over"]);
  const skip = new Set(["a","an","the"]);
  const stop = new Set(["what","which","how","where","when","who","did","was","is","were","does","do","and","or"]);
  for(let i=0;i<q.length;i++) {
    if (!cues.has(q[i])) continue;
    const scope=[];
    for(let j=i+1;j<q.length && !stop.has(q[j]) && !cues.has(q[j]);j++)
      if (!skip.has(q[j])) scope.push(q[j]);
    if (!scope.length) continue;
    if (!scope.every(term=>source.includes(term))) return false;
    if (["before","after","under","over"].includes(q[i]) && !source.includes(q[i])) return false;
  }
  return true;
}
