// The topic tags (owner, 18 Dec: "opus has looked at 1000 headlines, I want it to re-work tags"; then
// "I liked the current tags ... tag maximizing is required"). All 70 of today's tags are kept with their
// names, plus 14 new ones (STAKE SALE, LEGAL, STARTUPS, GLOBAL RATES, PERSONAL FIN, PSU, RENEWABLES, EV,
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
  ["STARTUPS", "corp", "startup funding rounds, unicorns, startup layoffs and shutdowns, new-age tech companies", "big listed tech firms (TECH & AI)"],
  ["RBI", "pol", "RBI policy, MPC, repo rate, RBI circulars, approvals and notices", "other countries' central banks (US FED or GLOBAL RATES)"],
  ["SEBI", "pol", "SEBI rules, board meetings, orders, settlement orders", ""],
  ["US FED", "pol", "US Federal Reserve, FOMC, Fed chair Powell, US rate expectations", "people named Powell outside the Fed"],
  ["INFLATION", "pol", "India CPI and WPI, price pressure in India", ""],
  ["GDP & DATA", "pol", "India GDP, IIP, PMI, core sector, growth forecasts, fiscal deficit, current account, FDI inflows", "a company's growth outlook"],
  ["BONDS", "pol", "G-secs, T-bills, bond yields, SDLs, corporate bonds, US Treasuries", "dividend yield"],
  ["TRADE", "pol", "tariffs, trade deals, export and import duties, trade deficit", "\"US market\" meaning Wall Street"],
  ["BUDGET & TAX", "pol", "Union Budget, GST, tax collections, tax rate changes, customs and excise duty, disinvestment targets", "personal tax how-to explainers"],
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
  ["NBFC & FINTECH", "sec", "NBFCs, microfinance, housing finance, gold-loan companies, fintech, payments, exchanges and brokers", ""],
  ["IT", "sec", "Indian IT services and software companies, Accenture read-through", ""],
  ["TECH & AI", "sec", "AI, semiconductors and chip stocks, data centres, cloud companies, big tech, startups as businesses", "phone launch reviews, AI opinion pieces, lifestyle, \"cloud of uncertainty\""],
  ["AUTO", "sec", "carmakers, EVs, two-wheelers, auto parts, auto sales", "civic rules on cars"],
  ["PHARMA & HEALTH", "sec", "drug makers, drug approvals, USFDA, hospitals and diagnostics as businesses", "crime or personal news at a hospital"],
  ["FMCG & RETAIL", "sec", "FMCG, consumer goods, retail chains, e-commerce, quick commerce, liquor, hotels", "retail loans, retail inflation, retail investors"],
  ["METALS & MINING", "sec", "metal, steel and mining companies and stocks", ""],
  ["ENERGY & POWER", "sec", "oil and gas companies, refiners, OMCs, power utilities, solar, wind, renewables", ""],
  ["REALTY", "sec", "real estate developers, housing sales and prices, REITs", ""],
  ["TELECOM", "sec", "telcos, 5G, spectrum, telecom levies, TRAI", ""],
  ["INFRA & CEMENT", "sec", "roads, railways, metro, ports, construction, cement, capital goods, InvITs, logistics", "airport-slot or airline stories (AVIATION), company names containing \"Infra\""],
  ["DEFENCE", "sec", "defence companies, orders, inductions, exports", "figures of speech"],
  ["AVIATION", "sec", "airlines, airports, aircraft, DGCA", ""],
  ["INSURANCE", "sec", "insurers, insurance stocks, IRDAI rules", "claim how-to explainers"],
  ["PSU", "sec", "government-owned companies and PSU stocks (PSU banks, oil PSUs, defence PSUs, railway PSUs), disinvestment", ""],
  ["RENEWABLES", "sec", "solar, wind, green hydrogen, batteries and storage, renewable energy companies", "oil and gas (ENERGY & POWER)"],
  ["EV", "sec", "electric vehicles, EV makers, EV batteries and charging, EV policy", ""],
  ["RAILWAYS", "sec", "railway projects, rail orders, railway stocks (RVNL, IRFC, IRCTC, wagon makers), Vande Bharat", ""],
  ["CAPITAL GOODS", "sec", "engineering and capital goods companies, machinery, electrical equipment, manufacturing capex, PLI schemes", ""],
  ["CHEMICALS", "sec", "speciality and agro chemicals, fertilisers, paints companies", ""],
  ["TEXTILES", "sec", "textile and apparel companies and exports", "cotton prices alone (COMMODITY - COTTON)"],
  ["HOTELS & TRAVEL", "sec", "hotels, tourism, travel companies, airlines' travel demand", ""],
  ["MEDIA & ENTERTAINMENT", "sec", "media, broadcasting, OTT, film and gaming companies as businesses (box office as a business story)", "celebrity gossip, film reviews"],
];
export const TAG_NAMES = new Set(TAGS.map(t => t[0]));

// Added to the rating instructions.
export const TAG_RULES = `
Also pick topic tags for the headline from this fixed list (name: what goes in; NOT: what does not):
${TAGS.map(([n, , i, o]) => `- ${n}: ${i}${o ? "; NOT: " + o : ""}`).join("\n")}
Tag rules: up to 4 tags, only names from the list, spelled exactly. Give EVERY tag that clearly fits what the headline is about (the event, the sector, the index, the commodity, the country or policy), so readers filtering by any of them find it; but don't tag every company named in passing. Order: company event first, then sector, then macro or global. Roundups ("stocks to watch", "top picks", live blogs of many stocks) get PRE-MARKET or BROKER VIEW plus at most the one or two themes they are mainly about. A story about a commodity's price, supply or trade gets that COMMODITY tag (gold and silver moving together = both); a company story gets its sector tag. INFLATION and GDP & DATA are India only; foreign data goes to US FED, GLOBAL RATES or US MARKETS. Give no tag for news investors don't trade on (sport, films, lifestyle, crime); never guess a tag that doesn't fit: a wrong tag is worse than a missing one.`;

// Claude's tags → only known names, max 4, no repeats; plus the source rule (RBI / SEBI feeds always
// get their own tag, free and certain).
export function cleanTags(list, site = "") {
  const out = [];
  if (/^rbi\b/i.test(site)) out.push("RBI");
  if (/^sebi\b/i.test(site)) out.push("SEBI");
  for (const t of Array.isArray(list) ? list : []) {
    const n = String(t).trim().toUpperCase();
    if (TAG_NAMES.has(n) && !out.includes(n)) out.push(n);
  }
  return out.slice(0, 4);
}
