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
