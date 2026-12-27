// Our own words, never the publisher's (owner, 27 Dec, after his lawyer's first view: no exact wording of articles; summaries are fine).
// OWN_WORDS = one rule for every AI job that writes text for readers from a publisher's article: Highlights (rate.js),
// Insights' one-line note and Key points (mustread.js). sharedRun = the check: the longest row of words two texts share.

export const OWN_WORDS = `Never copy the source's wording: write every sentence fresh, with its own sentence structure, as if telling the facts to a colleague. Swapping a few words in one of its sentences is still copying. Never take more than 5 words in a row from the source text, its description or anything quoted in it; report what people said in your own words, without quotation marks. Names, numbers, dates and official titles stay exactly as they are, and facts must not change.`;

const wordsOf = t => String(t || "").toLowerCase().replace(/[’']/g, "").replace(/(\d),(?=\d)/g, "$1").match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) || [];
// → { n: words in the longest row found in both texts, text: that row }
export function sharedRun(ours, source) {
  const a = wordsOf(ours), b = wordsOf(source);
  let best = 0, end = 0, prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const row = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1] && (row[j] = prev[j - 1] + 1) > best) { best = row[j]; end = i; }
    prev = row;
  }
  return { n: best, text: a.slice(end - best, end).join(" ") };
}
