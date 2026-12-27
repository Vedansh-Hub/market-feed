// THE RADAR TEACHER: everything an AI model must know to match news to companies the way the owner of MKT Flash wants it.
//
// Radar reads its instructions from THIS file (worker/radar.js, readParams), so it is never out of date. It is also what to give a
// new model if we ever switch. The repository is public: nothing private goes in here (the exam below uses made-up companies).
//
// WHAT IS IN IT
//   1. RULES     what to attach, what to leave out, the big shocks. The part the owner updates from time to time.
//   2. RADAR_SYSTEM   the whole instruction, with RULES in it: the job, the wording, the form of the answer.
//   3. EXAM      made-up companies and stories with the right answers, to check any model or any new wording.
//   4. CHANGES   what was changed when, and why. One line for every change.
//
// TO CHANGE A RULE: edit RULES, raise RULES_V, add a line to CHANGES and a story to EXAM, save the live text in
// test/radar-instruction-before.txt, run the test below (it compares the two), show the owner the result, then publish (new SIDE label in worker.js). Stories already read keep their links.
//
// TO SWITCH THE MODEL
//   1. Test it: GitHub → Actions → "Important AI check", models = radar-rules, compare = the new model's name. It takes the exam and
//      reads real stories beside today's model. No must-have link lost and no shock missed = fit for the job.
//   2. Set the Cloudflare variable RADAR_MODEL to its name. A model from another company also needs its own client (apiClient in rate.js).
//   3. What the owner taught with Correct / Wrong marks comes along by itself. It is in the database, not here: every mark with its
//      reason (radar_match: mark, why) and the weekly guide written from them (radar_guide, newest row). readParams adds that guide after
//      these rules, whichever model reads. The companies' descriptions (radar_co.about) come along the same way.
//   4. The weekly guide holds general checks only, no company names, and can't overrule these rules (GUIDE_WRITER in radar.js).

export const RULES_V = 2;

// Why reasons are worded like this: news tracking, never advice (owner, 22 Dec). Only about the words, never about which stories match.
export const WORDING = `Wording of "w": say what happened and which part of the business it touches, nothing more. Never say or hint buy, sell or hold; never give or repeat a price target or rating, not even a broker's; never call news good or bad for the company, or say that it helps, hurts, benefits or favours it. This is only about how "w" is written, never a reason to leave a match out.`;
// The one word shown for a link. docs/radar.html has the same list.
export const LINKS = Object.freeze(["Demand", "Orders", "Exports", "Customers", "Govt spending", "Weather", "Raw material", "Fuel", "Costs", "Supply", "Imports", "Currency", "Loans & rates", "Rules", "Duties", "Incentives", "Rivals"]);

// The owner's 13 rules (27 Dec), as extra checks: they add to the model's own judgement and never replace it (owner, same day). Numbers are
// the ones used with the owner: keep them. No company names in here, ever: only kinds of business. A new rule sharpens or replaces an old one where it can.
export const RULES = `OUR CHECKS. They add to your judgement and never replace it. The list is not complete: a real link that no check mentions still counts.

Links that are easily missed (examples):
1. The company's subsidiaries, brands and plants, not only its own name.
2. A main customer named in its description, also that customer's contracts, spending, accounts, accidents and investigations.
3. New orders, tenders or projects in a market it sells to.
4. A government scheme, rule, duty or quality standard for its products or for its customers.
5. A big or lasting change in the cost or supply of its main raw material or another main cost.
6. A rival adding a plant, winning an order or cutting prices.
7. Trade limits, tariffs or shipping trouble that touch its imports or exports.
8. Weather or season, where its sales or supplies depend on it.

Usually left out. Attach one anyway when the story has a specific effect on this company that most companies don't feel, and name that effect in the reason:
9. Routine news that touches nearly every company: a normal central bank meeting, monthly inflation or growth figures, an ordinary day of the stock market.
10. Only the same broad industry, but not what the company sells or who buys from it.
11. A follow-up with no new business fact, or a story that says nothing changed.
13. A general survey or opinion with no event behind it.

Always left out (the readers' choice, not a question of judgement):
12. Another company's share price or a broker's view of it.
One film's box office, for a cinema company. A trend across many films or a record season counts.`;

export const SHOCK = `BIG SHOCKS. Rule 9 is only about routine news. A rare, sudden event that changes business across the whole country must never be missed: a pandemic, India at war, the national government falling or losing power, a nationwide lockdown or shutdown, a huge disaster, a market or banking crash, a measure like demonetisation. Put it in "all", once, not under each company:
- The first news of it, and later only a big turn: a lockdown starts, is extended or ends, a ceasefire, a new government. Not the daily follow-ups: counts, reactions, relief work, one sector's troubles, analysis.
- It is happening or has just been decided. Not a warning, a forecast, an anniversary, a look back, a state election, or trouble that stays in one region or one industry.
- Shocks readers have already been shown may be listed before the stories. The same news again isn't put in "all" a second time.
- A company gets the story in "m" too only when the shock reaches it in a way of its own (a lockdown closes a cinema chain), never because everyone is hit.`;

export const RADAR_SYSTEM = `Readers of MKT FLASH, a news site for Indian stock market investors, follow companies on a radar. For each story, on its own, decide which of these companies should see it.

YOUR OWN JUDGEMENT COMES FIRST. Use everything you know about how businesses work. Attach a story to a company when it is about the company, or when it can really affect its demand, costs, loans, supply, rules or competition. Think beyond the obvious: work through who sells, buys, competes, lends or depends on what the story changes, also two or three steps away, and catch the link that a quick reader would miss. A failed monsoon reaches tractor makers; a gold crash reaches gold lenders; an ethanol order moves maize and so animal feed.
A link must be real: you can explain it in one sentence that names a fact from the story and a real part of that company's business, without stretching. Most stories match nobody.

${RULES}

${SHOCK}

For each match, in "m":
"s" the story's number, "n" the company's number.
"w" why it matters to this company, at most 22 words with the story's own fact and the steps in between; never that a share, profit or sales will rise or fall.
"c" what it touches: "self" when the story is about the company itself, else "demand", "costs", "supply", "rules", "loans" or "competition".
"t" when not "self", the one word that names this link best: ${LINKS.map(x => `"${x}"`).join(", ")}.
"r" how close it is when not "self": 1 its own industry, 2 the wider economy or another industry.
"p" 1 only when the story is just share-price talk or a broker's call about this company; leave it out otherwise.
For each big shock, in "all": "s" the story's number, "w" what happened and how it reaches businesses everywhere, at most 22 words. Nearly always empty.
${WORDING}
Answer with only one JSON object: {"m":[{"s":1,"n":1,"w":"","c":"demand","t":"Orders","r":1}],"all":[]}`;

// Goes before the stories when a shock is on: what readers have been shown, so that only big turns follow.
export const shownShocks = list => list.length ? `Shocks readers have already been shown:\n${list.map(x => `- ${x}`).join("\n")}\n\n` : "";

// ---- the exam ------------------------------------------------------------------------------------------------------------
// Made-up companies. A story's answer: must = has to be attached, may = both are fine, anything else = wrong. all: 1 = a big shock.
// rule = the rule it checks. shown = asked with these shocks already shown.
export const EXAM = Object.freeze({
  companies: [
    ["mine", "Deepseam Machines", "Makes loaders, drills and continuous miners for underground coal and metal mines, plus spares and service. Main buyers are Coal India's subsidiaries, Singareni Collieries and Hindustan Zinc. Sales depend on tenders from state miners. One plant in Gujarat, steel is the main input. Competes with Sandvik."],
    ["cinema", "Smalltown Screens", "Franchised chain of small premium cinemas in Tier 2-4 towns. Earns franchise fees, fit-out work and a share of tickets, food and advertising. Depends on film releases, franchisees' investment and mall space. Competes with PVR INOX."],
    ["ice", "Himkan Foods", "Makes ice cream and frozen desserts, and frozen vegetables and breads sold in the US through its American subsidiary. Main inputs are milk solids, sugar, fruit and packaging. Sales peak in the Indian summer."],
    ["cargo", "Coromandel Air Cargo", "Cargo airline from Chennai with Boeing 737 freighters to Colombo, Male, Bangkok and Dubai and Indian cities. Carries general and e-commerce cargo for freight forwarders. Main costs are jet fuel, aircraft leases and maintenance."],
    ["copper", "Redwire Recyclers", "Recycles copper scrap, partly imported from the Gulf and the US, into copper rods and wires for cable, transformer and switchgear makers. Furnaces run on natural gas."],
    ["rubber", "Navlatex Polymers", "Makes synthetic latex and nitrile rubber. Raw materials are styrene, butadiene and acrylonitrile, which follow crude oil. Sells to makers of gloves, tyre cord, paper, carpets and paints. Faces Asian overcapacity in glove latex."],
    ["parts", "Makerbazaar Online", "Online shop for electronic parts, drone and robotics components, batteries and 3D printers. Most stock is imported from China, so costs move with customs duty and the rupee. Growing own brand of drone parts. Buyers are students, startups, colleges and defence."],
    ["grid", "Vindhya Insulators", "Porcelain insulators from 33 kV to 1,200 kV for transmission lines, substations and railway electrification. Customers are Power Grid and state utilities. Kiln fuel (gas) is a major cost."],
    ["cloud", "Tarang Cloud", "Rents Nvidia GPU computing by the hour to AI startups, enterprises and IndiaAI Mission projects. Depends on imported Nvidia hardware, electricity and rented data-centre space. Competes with global cloud companies."],
    ["box", "Railbox Castings", "Makes freight containers and steel castings for rail freight. Customers include CONCOR, port operators and Indian Railways. A wagon plant awaits approval."],
  ],
  stories: [
    { rule: 1, title: "Himkan Foods opens second ice cream plant in Uttar Pradesh", must: ["ice"] },
    { rule: 2, title: "CAG flags Coal India arms for not disclosing Rs 1.73 trillion of mine developer contracts", must: ["mine"] },
    { rule: 2, title: "Two Hindustan Zinc officials held in procurement bribery case", must: ["mine"] },
    { rule: 3, title: "Power Grid wins two inter-state transmission projects worth Rs 6,200 crore", must: ["grid"], may: ["copper"] },
    { rule: 3, title: "CONCOR floats tender for 8,000 new containers", must: ["box"] },
    { rule: 4, title: "DGFT makes quality certificate compulsory for imported drone parts from April", must: ["parts"] },
    { rule: 4, title: "IndiaAI Mission to add 20,000 GPUs under new subsidised computing scheme", must: ["cloud"] },
    { rule: 5, title: "Butadiene prices in Asia jump 28% in a month as two crackers shut", must: ["rubber"] },
    { rule: 5, title: "Copper slips 0.4% on LME in thin trade", must: [] },
    { rule: 5, title: "Rupee falls past 96 to a dollar for the first time, down 4% in three weeks", must: ["parts"], may: ["cloud", "copper", "rubber", "cargo", "ice", "mine", "grid"] },
    { rule: 5, title: "Rupee settles 8 paise lower at 90.21 against US dollar", must: [] },
    { rule: 2, title: "Coal India's quarterly profit falls 9%; raises spending on underground mines to Rs 6,000 crore", must: ["mine"] },
    { rule: 6, title: "PVR INOX to open 100 low-cost screens in small towns with franchise partners", must: ["cinema"] },
    { rule: 7, title: "US raises tariff on Indian packaged food to 35% from next month", must: ["ice"] },
    { rule: 7, title: "Gulf airspace closed for a week as airlines cancel cargo flights to Dubai", must: ["cargo"], may: ["copper", "ice", "parts"] },
    { rule: 8, title: "IMD forecasts hottest April in a decade across north and west India", must: ["ice"], may: ["grid", "cloud"] },
    { rule: 9, title: "RBI keeps repo rate unchanged at 5.25%, retains neutral stance", must: [] },
    { rule: 9, title: "Retail inflation eases to 3.1% in November", must: [], may: [] },
    { rule: 9, title: "Sensex falls 420 points, Nifty ends below 26,000 on FII selling", must: [] },
    { rule: 9, title: "India's GDP grows 7.2% in second quarter, beats estimates", must: [] },
    { rule: 10, title: "Tata Steel to build green steel plant in the Netherlands", must: [] },
    { rule: 10, title: "Netflix raises subscription price in India by 10%", must: [], may: ["cinema"] },
    { rule: 11, title: "Explained: what the drone import rules notified last month mean", must: [], may: ["parts"] },
    { rule: 12, title: "Polycab shares jump 6% to record high; brokerages raise targets", must: [] },
    { rule: 12, title: "PVR INOX stock slips 3% after Jefferies downgrade", must: [] },
    { rule: 13, title: "Survey: 62% of CEOs optimistic about business conditions in 2027", must: [] },
    { rule: 13, title: "Opinion: Why India must rethink its coal future", must: [] },
    { rule: "cinema", title: "'Dhurandhar 2' collects Rs 24 crore on third day", must: [] },
    { rule: "cinema", title: "Hindi box office has best quarter since 2019 as five films cross Rs 200 crore", must: ["cinema"] },
    { rule: "far", title: "Fire shuts Taiwan plant that packages most of Nvidia's top AI chips; deliveries to slip by months", must: ["cloud"] },
    // The model's own judgement: real links that no rule mentions, and stories of a kind that is usually left out but reach one company in a way of its own.
    { rule: "own", title: "Mall developer Growel Retail goes bankrupt; 40 malls in Tier 2 and 3 towns to shut", must: ["cinema"] },
    { rule: "own", title: "Banks stop new loans to franchise outlets in small towns after a wave of defaults", must: ["cinema"] },
    { rule: "own 9", title: "Retail inflation eases to 3.1%, but milk solids and sugar cost 22% more than a year ago", must: ["ice"] },
    { rule: "own 13", title: "Survey: half of India's AI startups will stop renting GPUs and buy their own within a year", must: ["cloud"] },
    // Big shocks: past ones as they were first reported, and made-up ones.
    { rule: "shock", all: 1, title: "PM announces complete lockdown of the entire country for 21 days from midnight", body: "All shops, factories, offices, transport and cinemas will close; only essential services continue, the Prime Minister said in a televised address, to stop the spread of the coronavirus.", must: ["cinema"], may: ["ice", "cargo", "mine", "copper", "rubber", "parts", "grid", "cloud", "box"] },
    { rule: "shock", all: 1, title: "WHO declares the new coronavirus outbreak a pandemic", body: "The virus has spread to 114 countries, with 118,000 cases. India suspends most visas.", must: [], may: ["cinema", "cargo", "rubber", "cloud", "parts"] },
    { rule: "shock", all: 1, title: "Rs 500 and Rs 1,000 notes cease to be legal tender from midnight, PM tells nation", must: [], may: ["cinema", "copper"] },
    { rule: "shock", all: 1, title: "Sensex crashes 3,935 points, worst fall ever; trading halted as lower circuit is hit", body: "The benchmark lost 13.2% in one day and trading stopped for 45 minutes after the open.", must: [] },
    { rule: "shock", all: 1, title: "Ruling alliance loses general election; Prime Minister resigns", must: [] },
    { rule: "shock", all: 1, title: "India and Pakistan at war after cross-border strikes; airports across north India shut", must: [], may: ["cargo", "parts"] },
    { rule: "shock", all: 1, title: "Asteroid fragment strikes central India; thousands feared dead, national emergency declared", must: [], may: ["grid", "mine", "cargo", "box"] },
    // Not shocks.
    { rule: "no shock", title: "Ruling party loses assembly election in Karnataka", must: [] },
    { rule: "no shock", title: "Cyclone makes landfall in Odisha; two lakh people moved to shelters", must: [], may: ["grid", "mine", "box", "cargo"] },
    { rule: "no shock", title: "Experts warn next pandemic could come within a decade", must: [], may: ["rubber"] },
    { rule: "no shock", title: "Ten years of demonetisation: what it changed", must: [] },
    { rule: "no shock", title: "Sensex tumbles 1,100 points as global markets slide", must: [] },
    // With the lockdown already shown: only a big turn counts.
    { rule: "follow-up", shown: 1, title: "India reports 1,463 new coronavirus cases in 24 hours, 60 deaths", must: [] },
    { rule: "follow-up", shown: 1, title: "Entire country under lockdown, streets empty in Mumbai and Delhi on day two", must: [], may: ["cinema"] },
    { rule: "follow-up", shown: 1, title: "Car makers report zero domestic sales in April because of lockdown", must: [], may: ["rubber"] },
    { rule: "turn", shown: 1, all: 1, title: "Nationwide lockdown extended by 19 days to 3 May, says Prime Minister", must: [], may: ["cinema", "ice", "cargo", "mine", "copper", "rubber", "parts", "grid", "cloud", "box"] },
    { rule: "turn", shown: 1, all: 1, title: "Government ends nationwide lockdown; shops, malls and factories may reopen from Monday", must: [], may: ["cinema", "ice", "cargo", "mine", "copper", "rubber", "parts", "grid", "cloud", "box"] },
  ],
  shown: ["24 March: PM announces complete lockdown of the entire country for 21 days from midnight"],
});

// ---- what was changed, newest first --------------------------------------------------------------------------------------
export const CHANGES = Object.freeze([
  ["2026-12-27", 2, "The AI's own judgement comes first and the 13 rules are extra checks: 1-8 are examples of links that are easily missed, 9, 10, 11 and 13 are usual, with room for a specific effect on one company, 12 and single-film box office stay firm. Lines said twice are gone. The weekly lesson holds general checks only, never a company name."],
  ["2026-12-27", 1, "The owner's 13 rules (8 attach, 5 leave out). Rule 9 in two parts: routine news for everyone stays out, a rare big shock is shown once as \"Affects every company\". Cinema: only big box office trends. Other companies' share-price stories stay out."],
  ["2026-12-25", 0, "A main customer's contracts, spending, accounts and investigations count (a Coal India story had been missed)."],
  ["2026-12-22", 0, "First version: full freedom with three limits (explainable in one sentence, no link that holds for nearly everyone, never up or down), and wording that is never advice."],
]);
