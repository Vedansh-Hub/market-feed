// Our own words, never the publisher's (owner, 27 Dec, after his lawyer's first view: no exact wording of articles; summaries are fine).
// OWN_WORDS = one rule for every AI job that writes text for readers from a publisher's article: Highlights (rate.js),
// Insights' one-line note and Key points (mustread.js). sharedRun = the check: the longest row of words two texts share.

export const OWN_WORDS = `OUR OWN WORDS (strict, for copyright): the text must never repeat the source's wording. Take in the facts first, then say them the way you would tell a colleague who has not seen the source: another order of facts, another sentence structure, other verbs and connecting words. Swapping a few words in one of its sentences is still copying. At most 5 words in a row may match the source or anyone quoted in it; report what people said in your own words, without quotation marks. Names, numbers with their units, dates and official titles stay exact, and no fact may change or be added. Example: source "The company has bagged an order worth Rs 206 crore from HAL to supply training simulators over the next two years" -> "HAL will pay Rs 206 crore for training simulators, due within two years". An opinion, forecast or claim stays clearly somebody's (name the person, firm or publication); never state it as fact. Give only the finished text, never notes about the rewording.`;

const wordsOf = t => String(t || "").toLowerCase().replace(/[’']/g, "").replace(/(\d),(?=\d)/g, "$1").match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) || [];
// The longest row of words found in both texts → { n: its ordinary words, all: all its words, text }. Names (capital letter)
// and numbers can't be said differently, so they don't count in n.
export function sharedRun(ours, source) {
  const plain = String(ours || "").replace(/[’']/g, "").replace(/(\d),(?=\d)/g, "$1").match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) || [];
  const a = plain.map(w => w.toLowerCase()), b = wordsOf(source);
  let best = { n: 0, all: 0, text: "" }, prev = new Array(b.length + 1).fill(0);
  const rows = new Map(); // where a row ends in our text → its length
  for (let i = 1; i <= a.length; i++) {
    const row = new Array(b.length + 1).fill(0);
    let top = 0;
    for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { row[j] = prev[j - 1] + 1; if (row[j] > top) top = row[j]; }
    if (top) rows.set(i, top);
    prev = row;
  }
  for (const [end, len] of rows) {
    const part = plain.slice(end - len, end), n = part.filter(w => /^\p{Ll}/u.test(w)).length;
    if (n > best.n || (n === best.n && len > best.all)) best = { n, all: len, text: part.join(" ") };
  }
  return best;
}
