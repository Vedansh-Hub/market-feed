// The topic tags (owner, 18 Dec: "opus has looked at 1000 headlines, I want it to re-work tags"; then
// "I liked the current tags ... tag maximizing is required"). All 70 of today's tags are kept with their
// names, plus new specific ones (STAKE SALE, LEGAL, STARTUPS, GLOBAL RATES, PERSONAL FIN, PSU, RENEWABLES, EV,
// RAILWAYS, CAPITAL GOODS, CHEMICALS, TEXTILES, HOTELS & TRAVEL, MEDIA & ENTERTAINMENT); owner: "add more tags". Claude Opus picks up to 4 of
// them in the same call that rates importance; the page shows its keyword chips first and swaps in
// Opus's tags about a second later. SAME LIST as TAG_LIST in docs/index.html: change both together.
// [name, colour group, what goes in, what does not]. Colour groups: corp, pol, idx, glb (pink), com, fx, sec.
export const TAGS = [
  ["RESULTS", "corp", "quarterly or annual results, profit, revenue, guidance, earnings read-through", "revenue targets in interviews, box office collections"],
  ["IPO", "corp", "new issues, subscription, anchor book, listing day, SME IPOs, grey market premium", "VC funds eyeing IPOs one day"],
  ["DIVIDEND", "corp", "dividends declared by companies, record dates", "government dividend receipts, dividend yield explainers"],
  ["BONUS / SPLIT", "corp", "bonus issues, stock splits", ""],
  ["BUYBACK", "corp", "share buybacks", ""],
  ["M&A", "corp", "acquisitions, mergers, demergers, subsidiary sales, stake buys, takeover talks, open offers", "denials of deal talks, arbitration"],
  ["FUNDRAISE", "corp", "QIP, rights issue, preferential issue, NCD or bond issues by companies, startup funding rounds", "government stake sales"],
  ["BLOCK DEAL", "corp", "block and bulk deals", ""],
  ["STAKE SALE", "corp", "promoter, PE or VC stake sales, OFS, government disinvestment of a company", "fresh capital raising (FUNDRAISE)"],
  ["ORDER WIN", "corp", "contracts won, L1 bidder, order book additions", "hopes of more orders"],
  ["MGMT CHANGE", "corp", "CEO, CFO, MD, chairman or board appointments and exits at companies", "politicians, officials, judges, protests demanding resignations"],
  ["BROKER VIEW", "corp", "brokerage ratings, target prices, upgrades and downgrades, stocks-to-buy lists, analyst picks", "fund-manager macro chats"],
  ["CREDIT RATING", "corp", "credit rating upgrades, downgrades and outlook changes by CRISIL, ICRA, Moody's, Fitch, S&P", "bond adverts"],
  ["LEGAL", "corp", "court cases, regulator penalties, tax demands or relief, promoter disputes, frauds and probes involving companies", "crime or court news with no company or market link"],
  ["FRAUD", "corp", "frauds, scams, accounting irregularities, ED/CBI/SFIO probes into companies or promoters", ""],
  ["DEBT & DEFAULT", "corp", "defaults, insolvency and NCLT cases, debt restructuring, debt reduction", ""],
  ["LAYOFFS", "corp", "job cuts, layoffs, hiring freezes at companies", ""],
  ["STARTUPS", "corp", "startup funding rounds, unicorns, startup layoffs and shutdowns, new-age tech companies", "big listed tech firms (TECH & AI)"],
  ["RBI", "pol", "RBI policy, MPC, repo rate, RBI circulars, approvals and notices", "other countries' central banks (US FED or GLOBAL RATES)"],
  ["SEBI", "pol", "SEBI rules, board meetings, orders, settlement orders", ""],
  ["US FED", "pol", "US Federal Reserve, FOMC, Fed chair Powell, US rate expectations", "people named Powell outside the Fed"],
  ["INFLATION", "pol", "India CPI and WPI, price pressure in India", ""],
  ["GDP & DATA", "pol", "India GDP, IIP, PMI, core sector, growth forecasts, fiscal deficit, current account, FDI inflows", "a company's growth outlook"],
  ["BONDS", "pol", "G-secs, T-bills, bond yields, SDLs, corporate bonds, US Treasuries", "dividend yield"],
  ["TRADE", "pol", "tariffs, trade deals, export and import duties, trade deficit", "\"US market\" meaning Wall Street"],
  ["BUDGET & TAX", "pol", "Union Budget, GST, tax collections, tax rate changes, customs and excise duty, disinvestment targets", "personal tax how-to explainers"],
  ["GST", "pol", "GST rates, GST council, GST collections and notices", ""],
  ["PLI", "pol", "production-linked incentive schemes and other manufacturing subsidies", ""],
  ["MONSOON", "pol", "monsoon, rainfall, El Nino / La Nina, crop weather", ""],
  ["DISASTER", "pol", "cyclones, floods, earthquakes, fires, plane and train crashes, pandemics with market or business impact", ""],
  ["NIFTY", "idx", "Nifty 50 index moves, levels and targets", "sector indices like Nifty IT"],
  ["BANK NIFTY", "idx", "Bank Nifty index moves", ""],
  ["SENSEX", "idx", "Sensex moves, levels and targets", ""],
  ["MID / SMALLCAP", "idx", "midcap and smallcap indices and specific mid or small stocks", ""],
  ["GIFT NIFTY", "idx", "GIFT Nifty signals", ""],
  ["PRE-MARKET", "idx", "stocks to watch, trade setup, opening cues, market outlook for the day", ""],
  ["MARKET WRAP", "idx", "closing reports: how the market ended the day", ""],
  ["F&O", "idx", "futures and options, expiry, open interest, F&O fees and derivatives rules", ""],
  ["NEW HIGH / LOW", "idx", "stocks or indices at 52-week, record or all-time highs and lows", "gold \"below its record\""],
  ["US MARKETS", "glb", "Wall Street, Dow, Nasdaq, S&P 500, big US stock moves; also big Asian or European index moves", "India's exports to the US market"],
  ["GLOBAL RATES", "glb", "other central banks: ECB, Bank of Japan, Bank of England, PBoC and others; foreign inflation and jobs data", "the US Fed (US FED), RBI"],
  ["CHINA", "glb", "China's economy, markets, policy, supply chains, curbs on or from China", "restaurants, films, box office"],
  ["JAPAN", "glb", "Japan's economy, markets, BOJ, yen, Japanese companies' India deals", ""],
  ["EUROPE", "glb", "Europe and the EU: economy, markets, ECB, EU trade rules", "the UK (UK)"],
  ["UK", "glb", "the UK: economy, markets, Bank of England, India-UK trade", ""],
  ["RUSSIA", "glb", "Russia: war, sanctions, Russian oil, India-Russia trade", ""],
  ["MIDDLE EAST", "glb", "Israel, Iran, Gulf states, Red Sea, Hormuz, Saudi Arabia, UAE", ""],
  ["GEOPOLITICS", "glb", "war, sanctions, attacks, conflicts with market impact", "earthquakes and natural disasters, film titles, figures of speech (\"price war\", \"going on defense\")"],
  ["COMMODITY - GOLD", "com", "gold prices, gold ETFs, MCX gold, digital gold, gold imports", "gold loans, company names like Sky Gold"],
  ["COMMODITY - SILVER", "com", "silver prices, silver ETFs, MCX silver", "\"silver lining\", medals"],
  ["COMMODITY - OIL", "com", "crude oil prices, Brent, WTI, OPEC, oil supply and demand", ""],
  ["COMMODITY - GAS", "com", "natural gas and LNG prices, supply and imports", ""],
  ["COMMODITY - COPPER", "com", "copper prices, supply, duties", ""],
  ["COMMODITY - ALUMINIUM", "com", "aluminium prices, supply, duties", ""],
  ["COMMODITY - ZINC", "com", "zinc prices and supply", ""],
  ["COMMODITY - NICKEL", "com", "nickel prices and supply", ""],
  ["COMMODITY - IRON ORE", "com", "iron ore prices, exports, supply", ""],
  ["COMMODITY - COAL", "com", "coal prices, output, imports, supply", ""],
  ["COMMODITY - SUGAR", "com", "sugar output, prices, exports, cane, sugar-based ethanol", "low-sugar food products"],
  ["COMMODITY - COTTON", "com", "cotton prices, crop, trade", ""],
  ["COMMODITY - EDIBLE OIL", "com", "palm, soybean, sunflower, mustard oil prices and imports", ""],
  ["COMMODITY - WHEAT", "com", "wheat crop, prices, procurement, exports", ""],
  ["COMMODITY - RICE", "com", "rice and basmati prices, exports, stocks", ""],
  ["COMMODITY - DAIRY", "com", "milk, butter, ghee prices and supply", "dairy company brand news"],
  ["COMMODITY - AGRI", "com", "other farm commodities (pulses, spices, maize, soybean), kharif/rabi crops, NCDEX, broad commodity outlooks", ""],
  ["RUPEE", "fx", "rupee moves against the dollar", ""],
  ["FOREX", "fx", "forex reserves, dollar index, currency markets", ""],
  ["FII / FPI", "fx", "foreign institutional or portfolio investor flows, FPI limits", ""],
  ["DII", "fx", "domestic institutional investor flows", ""],
  ["MUTUAL FUNDS", "fx", "mutual fund industry, SIP flows, NFOs, AMC products, ETFs", ""],
  ["CRYPTO", "fx", "Bitcoin, crypto exchanges, crypto tax and rules", ""],
  ["PERSONAL FIN", "fx", "personal finance: FD rates, savings schemes, insurance claims, personal tax queries, loans and credit cards, how-to explainers", "news that moves a stock"],
  ["BANKS", "sec", "bank stocks and banking sector news, PSU bank reforms", "central banks (Bank of Japan, ECB...), personal FD or account how-tos (PERSONAL FIN)"],
  ["PSU BANKS", "sec", "government-owned banks (SBI, PNB, Bank of Baroda, Canara...)", ""],
  ["NBFC & FINTECH", "sec", "NBFCs, microfinance, housing finance, gold-loan companies, fintech, payments, exchanges and brokers", ""],
  ["IT", "sec", "Indian IT services and software companies, Accenture read-through", ""],
  ["TECH & AI", "sec", "AI, semiconductors and chip stocks, data centres, cloud companies, big tech, startups as businesses", "phone launch reviews, AI opinion pieces, lifestyle, \"cloud of uncertainty\""],
  ["SEMICONDUCTORS", "sec", "chip makers and chip stocks, fabs, Semicon India", ""],
  ["DATA CENTRES", "sec", "data centres and AI infrastructure capex", ""],
  ["AUTO", "sec", "carmakers, EVs, two-wheelers, auto parts, auto sales", "civic rules on cars"],
  ["PHARMA & HEALTH", "sec", "drug makers, drug approvals, USFDA, hospitals and diagnostics as businesses", "crime or personal news at a hospital"],
  ["HOSPITALS", "sec", "hospital chains and diagnostics as businesses", "hospital crime or personal news"],
  ["FMCG & RETAIL", "sec", "FMCG, consumer goods, retail chains, e-commerce, quick commerce, liquor, hotels", "retail loans, retail inflation, retail investors"],
  ["QUICK COMMERCE", "sec", "Blinkit, Zepto, Instamart, quick-commerce and e-commerce delivery", ""],
  ["LIQUOR", "sec", "alcohol and liquor companies, excise on liquor, whisky and wine trade", ""],
  ["METALS & MINING", "sec", "metal, steel and mining companies and stocks", ""],
  ["STEEL", "sec", "steel companies, steel prices, steel duties", ""],
  ["ENERGY & POWER", "sec", "oil and gas companies, refiners, OMCs, power utilities, solar, wind, renewables", ""],
  ["REALTY", "sec", "real estate developers, housing sales and prices, REITs", ""],
  ["TELECOM", "sec", "telcos, 5G, spectrum, telecom levies, TRAI", ""],
  ["INFRA & CEMENT", "sec", "roads, railways, metro, ports, construction, cement, capital goods, InvITs, logistics", "airport-slot or airline stories (AVIATION), company names containing \"Infra\""],
  ["SHIPPING & PORTS", "sec", "shipping lines, freight rates, ports, shipbuilding", ""],
  ["CEMENT", "sec", "cement companies, cement prices and demand", ""],
  ["DEFENCE", "sec", "defence companies, orders, inductions, exports", "figures of speech"],
  ["AVIATION", "sec", "airlines, airports, aircraft, DGCA", ""],
  ["INSURANCE", "sec", "insurers, insurance stocks, IRDAI rules", "claim how-to explainers"],
  ["PSU", "sec", "government-owned companies and PSU stocks (PSU banks, oil PSUs, defence PSUs, railway PSUs), disinvestment", ""],
  ["RENEWABLES", "sec", "solar, wind, green hydrogen, batteries and storage, renewable energy companies", "oil and gas (ENERGY & POWER)"],
  ["SOLAR", "sec", "solar companies, solar modules and cells, solar projects", ""],
  ["EV", "sec", "electric vehicles, EV makers, EV batteries and charging, EV policy", ""],
  ["RAILWAYS", "sec", "railway projects, rail orders, railway stocks (RVNL, IRFC, IRCTC, wagon makers), Vande Bharat", ""],
  ["CAPITAL GOODS", "sec", "engineering and capital goods companies, machinery, electrical equipment, manufacturing capex, PLI schemes", ""],
  ["CHEMICALS", "sec", "speciality and agro chemicals, fertilisers, paints companies", ""],
  ["FERTILISERS", "sec", "fertiliser companies, subsidies, urea and DAP supply", ""],
  ["PAINTS", "sec", "paint companies (Asian Paints, Berger, Birla Opus...)", ""],
  ["TEXTILES", "sec", "textile and apparel companies and exports", "cotton prices alone (COMMODITY - COTTON)"],
  ["HOTELS & TRAVEL", "sec", "hotels, tourism, travel companies, airlines' travel demand", ""],
  ["MEDIA & ENTERTAINMENT", "sec", "media, broadcasting, OTT, film and gaming companies as businesses (box office as a business story)", "celebrity gossip, film reviews"],
];
export const TAG_NAMES = new Set(TAGS.map(t => t[0]));
// Any other commodity gets its own tag (owner, 18 Dec: "uranium or gold is more helpful" than "metals"):
// "COMMODITY - URANIUM", "COMMODITY - LITHIUM", "COMMODITY - RARE EARTHS"… Letters and spaces only, short.
export const OPEN_COMMODITY = /^COMMODITY - [A-Z][A-Z ]{1,19}$/;

// Added to the rating instructions.
export const TAG_RULES = `
Also pick topic tags for the headline from this fixed list (name: what goes in; NOT: what does not):
${TAGS.map(([n, , i, o]) => `- ${n}: ${i}${o ? "; NOT: " + o : ""}`).join("\n")}
Tag rules: up to 4 tags, spelled exactly as in the list. Readers skim by tags, so SPECIFIC beats broad: put the most specific tag that fits first (SOLAR before RENEWABLES; PSU BANKS before BANKS; SEMICONDUCTORS before TECH & AI; STEEL before METALS & MINING; COMMODITY - GOLD, never just a metals tag, for a gold story; MIDDLE EAST or RUSSIA next to GEOPOLITICS), then fill the other places with broader tags that also clearly fit (the company event, the sector, the index, the country or policy), so readers filtering by any of them find it. Commodities: a story about a commodity's price, supply, trade or a ban on it gets "COMMODITY - NAME"; for a commodity not in the list, write its common English name in capitals the same way (COMMODITY - URANIUM, COMMODITY - LITHIUM, COMMODITY - RARE EARTHS, COMMODITY - TUNGSTEN, COMMODITY - COCOA); gold and silver together = both. Don't tag every company named in passing. Roundups ("stocks to watch", "top picks", live blogs of many stocks) get PRE-MARKET or BROKER VIEW plus at most the one or two themes they are mainly about. INFLATION and GDP & DATA are India only; foreign data goes to US FED, GLOBAL RATES, the country tag or US MARKETS. Give no tag for news investors don't trade on (sport, films, lifestyle, crime); never guess a tag that doesn't fit: a wrong tag is worse than a missing one.`;

// Claude's tags → only known names, max 4, no repeats; plus the source rule (RBI / SEBI feeds always
// get their own tag, free and certain).
export function cleanTags(list, site = "") {
  const out = [];
  if (/^rbi\b/i.test(site)) out.push("RBI");
  if (/^sebi\b/i.test(site)) out.push("SEBI");
  for (const t of Array.isArray(list) ? list : []) {
    const n = String(t).trim().toUpperCase();
    const c = n.replace(/\s+/g, " ").replace(/^COMMODITY ?[-–:] ?/, "COMMODITY - ");
    if ((TAG_NAMES.has(c) || OPEN_COMMODITY.test(c)) && !out.includes(c)) out.push(c);
  }
  return out.slice(0, 4);
}

// US FED = the US central bank only (26 Dec, owner). Haiku now and then gave it to US FDA, Trump and Congress stories; a
// new wording of the list couldn't be shown to help, so the headline itself decides: no word about the Fed, rates, the
// dollar or US data = no US FED tag. Checked on 47 real ones: the 5 wrong ones go, the 42 right ones stay.
const FED_WORDS = /\bfed(?! (up|into|by)\b)|\b(fomc|powell|federal reserve|rates?|yields?|inflation|cpi|pce|jobs?|jobless|payrolls?|unemployment|dollar|greenback|hikes?|hawkish|dovish|bonds?|treasur(y|ies)|central banks?|monetary|economy|gdp|consumer spending|labou?r market)\b/i;
export const fixTags = (tags, title = "") => FED_WORDS.test(title) ? tags : tags.filter(t => t !== "US FED");

// Tags on their own, for a separate cheaper model (owner, 18 Dec: "tagging can be done by Haiku"). Answer = {"tags":[…]}.
export const TAG_SYSTEM = `You tag headlines for MKT FLASH, a live news feed read by Indian stock market investors. Readers skim by these tags. Judge only the headline.
${TAG_RULES}

Answer with only JSON: {"tags":["0 to 4 names from the tag list"]}`;
export function readTags(text, site = "") {
  try { const o = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); return Array.isArray(o.tags) ? cleanTags(o.tags, site) : null; }
  catch { return null; }
}
