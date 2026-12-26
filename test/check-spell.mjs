// "Did you mean…?" (docs/spell.js): the closest word is offered, right words are left alone, nothing far off is guessed.
//   node test/check-spell.mjs
import fs from "node:fs"; import vm from "node:vm";
const win = {}, el = () => ({ append() {} });
vm.runInNewContext(fs.readFileSync(new URL("../docs/spell.js", import.meta.url), "utf8"), { window: win, document: { createElement: el, head: el() } });
const { dist, vocab, fix } = win.MKTSpell;
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };
check(dist("relaince", "reliance", 2) === 1 && dist("tarrif", "tariff", 2) === 2 && dist("coal", "coal", 1) === 0 && dist("coal", "steel", 2) > 2, "edit distance: swap = 1, two changes = 2, far apart = over the limit");
const texts = ["Reliance to invest in semiconductor plant", "Reliance Jio adds users", "Adani Ports wins semiconductor park land", "Adani Green tariff order", "US tariff on steel", "Steel ministry on coal imports",
  "Coal India output", "Infosys wins deal", "Infosys, TCS lead", "Government clears railway line", "Government on railway wagons", "Vedanta demerger", "A lone mispeling here"];
const words = vocab(texts, ["Eimco Elecon", "Vedanta"]), first = q => fix(q, words)[0];
for (const [typed, want] of [["relaince", "reliance"], ["adanni", "adani"], ["infosis", "infosys"], ["semiconducter", "semiconductor"], ["tarrif", "tariff"], ["goverment", "government"],
  ["railwy", "railway"], ["vednta", "vedanta"], ["elecom", "elecon"], ["Relaince  semiconducter", "reliance semiconductor"], ["railwy PLI", "railway pli"], ["stel", "steel"]])
  check(first(typed) === want, `${typed} → ${first(typed)}`);
for (const q of ["reliance", "relian", "coal india", "zzzzqqq", "pli", "rbi", "9:15", "", "mispelling"]) check(!fix(q, words).length, `"${q}": nothing offered`);
check(!words.has("mispeling"), "a word seen once isn't trusted (it may be a typo itself); a company name is");
const big = vocab(Array.from({ length: 1500 }, (_, i) => [..."abcdefg"].map((c, j) => c + (i * 7919 + j * 104729).toString(26).replace(/\d/g, x => "klmnopqrst"[x])).join(" ")).flatMap(t => [t, t]));
const t0 = performance.now(); fix("semiconducter", big); const ms = performance.now() - t0;
check(ms < 500, `${big.size} known words: ${ms.toFixed(0)} ms`);
console.log(bad ? `${bad} spelling checks wrong` : "All spelling checks passed");
process.exit(bad ? 1 : 0);
