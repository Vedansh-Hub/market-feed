// The short line under a headline, in our own words (27 Dec, owner: "yes build this publish"; his lawyer's first view: no exact
// wording of articles). It takes the place of the publisher's description, which readers never see and we no longer store.
// Haiku writes it → our own check (a row of copied words, a number that isn't in the text) → a second Haiku compares it with the
// original, claim by claim → one more try with the reason. Refused twice, or nothing beyond the headline = no line: the headline
// stands alone. Tested on 201 headlines (workflow "Important AI check", models = line-check): 180 lines, 3 small slips.
// Run that test after any change to WRITE or CHECK.
import { OWN_WORDS, sharedRun } from "./ownwords.js";

export const LINE_MODEL = "claude-haiku-5-5";
const clean = t => String(t || "").replace(/\s+/g, " ").trim();
const numbers = t => (String(t).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []);
const letters = t => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export const WRITE = `You write the one short line under a headline on MKT FLASH, a live news feed read by Indian stock market investors. You get the headline and the news site's own description. Say what the description says, in our own words.
- One sentence, about 20 words, never more than 28 and never longer than the description. Plain, natural English.
- ${OWN_WORDS}
- ONLY RESTATE. Every single thing in your line must be written in the description or headline. Never explain a term, never say what something means, leads to or is meant for, never make a vague word precise ("affected" stays "affected", not "stopped"). If the text is vague, stay just as vague.
- Keep who claims or reports something, and keep doubt as doubt ("may", "plans to", "proposed", "alleged"). Keep business and legal terms exact (letter of intent, show-cause notice, term sheet, warrants, EBITDA margin). Keep each number with the thing it belongs to.
- Give what the description adds to the headline, most useful first. Leave out the rest. Never talk about the article, report or coverage itself.
- If the description breaks off in the middle, use only the part that is complete.
Answer with only JSON: {"line": "..."}. Use {"line": ""} only when the description tells nothing beyond the headline: a teaser, an advert, an author's or broker's name alone, page text, or the headline again. If it holds any number, name, date, place, reason or plan that the headline lacks, write a line.`;

export const CHECK = `You check one line before it is shown to investors. You get a headline, the original description, and a new line written from them by someone else. Go through the new line claim by claim and compare each with the headline and description.
A claim is WRONG when it:
- says something neither of them says: an explanation, a meaning, a cause, a purpose, a result, a judgement, background knowledge (even if it is true);
- is more certain or more exact than the original (the original says rules are "affected", the line says they "stop"; the original says "may", the line says "will");
- changes who did or said it, or puts a number, date or name with the wrong thing;
- turns a claim or forecast of somebody into a plain fact.
Fine, not wrong: other words with the same meaning, another order, shorter, leaving things out, a rounded unit that is equal, a fact that is in the headline only.
Answer with only JSON: {"wrong": "the wrong words of the line, then why in a few words"} or {"wrong": ""} when every claim is supported.`;

// Is there anything to write from? Not when the description is empty, a few words, or the headline again.
export const worthLine = (title, d) => clean(d).length >= 25 && !letters(title).includes(letters(d));
// An empty answer is asked again when the description clearly holds more than the headline.
const holdsMore = it => { const h = it.title.toLowerCase(), d = it.summary.replace(/(\d),(?=\d)/g, "$1"); return numbers(d).some(n => !numbers(it.title).includes(n)) || (d.toLowerCase().match(/\p{L}{4,}/gu) || []).filter(w => !h.includes(w)).length >= 7; };
const read = r => { try { return JSON.parse(r.content.filter(b => b.type === "text").map(b => b.text).join("").match(/\{[\s\S]*\}/)[0]); } catch { return null; } };
const ask = (model, system, messages) => ({ model, max_tokens: 1500, output_config: { effort: "low" }, system, messages });

// The second Haiku: what is wrong with the line ("" = nothing). No readable answer counts as wrong.
export async function checkLine(client, it, line, model = LINE_MODEL) {
  const j = read(await client.messages.create(ask(model, CHECK, [{ role: "user", content: `Headline: ${it.title}\nDescription: ${it.summary}\n\nNew line: ${line}` }]), { job: "linecheck", timeout: 15e3 }));
  return j ? clean(j.wrong) : "no answer";
}
// it = {title, site, summary: the publisher's description} → { line, w: "" | "empty" | "hidden", log: [[refused line, why]] }
export async function ownLine(client, it, model = LINE_MODEL) {
  const src = it.title + " " + it.summary, messages = [{ role: "user", content: `Headline: ${it.title}\nSource: ${it.site}\nDescription: ${it.summary}` }], log = [];
  for (let k = 0; k < 2; k++) {
    const line = clean(read(await client.messages.create(ask(model, WRITE, messages), { job: "line", timeout: 15e3 }))?.line);
    let why = "";
    if (!line) { if (k || !holdsMore(it)) return { line: "", w: "empty", log }; why = "you left it empty, but the description holds facts the headline lacks"; }
    else {
      const r = sharedRun(line, it.summary), stray = numbers(line).filter(n => !numbers(src).includes(n));
      why = r.n > 6 ? `these words are copied: "${r.text}"` : stray.length ? `the number ${stray.join(", ")} is not in the text` : await checkLine(client, it, line, model);
      if (!why) return { line, w: "", log };
    }
    log.push([line, why]);
    messages.push({ role: "assistant", content: JSON.stringify({ line }) }, { role: "user", content: `Not good enough: ${why}. Write it again without that. Only the JSON.` });
  }
  return { line: "", w: "hidden", log };
}
