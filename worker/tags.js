// The topic tag list (owner, 18 Dec: "opus has looked at 1000 headlines, I want it to re-work tags";
// Opus's 48-tag proposal, /mnt/project-files/important-ai/tag-proposal.md). Claude picks 0-3 of these in
// the same call that rates importance. [name, colour group, what goes in, what does not].
// The page's colour groups: corp, pol, idx, glb (pink), com, fx, sec.
export const TAGS = [
  ["RESULTS", "corp", "quarterly or annual numbers, guidance, earnings read-through", "revenue targets in interviews, box office"],
  ["IPO", "corp", "new issues, subscription, anchor book, listing day, SME IPOs, grey market", "VC funds eyeing IPOs, index inclusion"],
  ["CORP ACTION", "corp", "dividend, bonus, split, buyback, record dates", "government dividend receipts"],
  ["M&A", "corp", "acquisitions, mergers, demergers, subsidiary sales, takeover talks", "minority stake sales on the market, arbitration"],
  ["STAKE SALE", "corp", "block or bulk deals, promoter, PE or IFC selloffs, OFS, government disinvestment", "fresh capital raising"],
  ["FUNDRAISE", "corp", "QIP, rights, preferential, NCD or bond issues by companies, startup rounds", "government stake sales, MF fund closes"],
  ["ORDER WIN", "corp", "contracts won, L1 bidder, order book additions", "hopes of more orders"],
  ["MGMT CHANGE", "corp", "CEO, CFO, MD or board appointments and exits at companies", "politicians, officials, judges"],
  ["BROKER VIEW", "corp", "brokerage ratings, target prices, stocks-to-buy lists, analyst picks", "fund-manager macro chats"],
  ["LEGAL", "corp", "court cases, regulator penalties, tax demands or relief, promoter disputes, frauds at listed firms", "crime or court news with no company or stock link"],
  ["RBI", "pol", "RBI policy, MPC, minutes, circulars, approvals", "other countries' central banks"],
  ["SEBI", "pol", "SEBI rules, board meetings, orders", ""],
  ["INFLATION", "pol", "India CPI and WPI, price pressure in India", "foreign inflation (GLOBAL RATES)"],
  ["ECONOMY", "pol", "India GDP, IIP, PMI, growth forecasts, FDI inflows", "foreign GDP, a company's growth outlook"],
  ["BONDS", "pol", "G-secs, T-bills, bond yields, SDLs, corporate bonds, US Treasuries", "dividend yield"],
  ["TRADE", "pol", "tariffs, trade deals, export and import duties, trade deficit", "Wall Street"],
  ["BUDGET & TAX", "pol", "Union Budget, GST, tax collections, fiscal deficit, disinvestment targets", "personal tax how-tos (PERSONAL FIN)"],
  ["NIFTY & SENSEX", "idx", "live, intraday and closing index moves, Bank Nifty, index rebalancing and targets", ""],
  ["PRE-MARKET", "idx", "GIFT Nifty, stocks to watch, trade setup, opening cues", ""],
  ["MID / SMALLCAP", "idx", "mid and smallcap indices and specific mid or small stocks", ""],
  ["F&O", "idx", "options and futures, expiry, F&O fees and derivatives rules", ""],
  ["NEW HIGH / LOW", "idx", "stocks or indices at 52-week or record highs and lows", "gold below its record"],
  ["GLOBAL MKTS", "glb", "Wall Street, Asian and European indices, big US stock moves", "India-US trade"],
  ["GLOBAL RATES", "glb", "Fed, ECB, BOJ, BoE, PBoC decisions and signals, foreign inflation and jobs data", ""],
  ["CHINA", "glb", "China's economy, markets, supply chains, curbs on or from China", "restaurants, films"],
  ["GEOPOLITICS", "glb", "war, sanctions, attacks with market impact", "earthquakes, film titles, figures of speech"],
  ["GOLD & SILVER", "com", "gold and silver prices, ETFs, MCX, digital gold", ""],
  ["OIL & GAS", "com", "crude, LNG and gas prices, oil marketing companies, ONGC, refiners", "solar, power utilities"],
  ["AGRI", "com", "rice, wheat, sugar, cotton, edible oil, dairy, spices, maize, ethanol feedstock", ""],
  ["RUPEE & FX", "fx", "rupee moves, forex reserves", ""],
  ["FII / DII", "fx", "foreign and domestic institutional flows, FPI limits, index-inclusion flows", ""],
  ["MUTUAL FUNDS", "fx", "MF industry, SIP flows, new funds, AMC products", ""],
  ["CRYPTO", "fx", "Bitcoin, crypto exchanges, crypto tax", ""],
  ["PERSONAL FIN", "fx", "FD rates, insurance claims, personal tax queries, credit card rules, how-to explainers", "anything that moves a stock"],
  ["BANKS", "sec", "bank stocks, PSU bank reforms, bank FDI limit, banking liquidity", "central banks, personal banking how-tos"],
  ["FIN SERVICES", "sec", "NBFCs, MFIs, fintech, insurers, IRDAI, exchanges (BSE, NSE, MCX), AMC and broker stocks", ""],
  ["IT", "sec", "Indian IT services and software stocks, Accenture read-through", ""],
  ["AI & CHIPS", "sec", "semiconductors, chip stocks, AI capex, data centres", "phone launches, AI opinion, lifestyle"],
  ["AUTO", "sec", "carmakers, EVs, two-wheelers, auto parts", "civic rules on cars"],
  ["PHARMA & HEALTH", "sec", "drug approvals, USFDA inspections, hospitals as businesses", "hospital crime or personal news"],
  ["CONSUMER", "sec", "FMCG, retail, quick commerce, liquor, hotels, durables", "retail loans"],
  ["METALS & MINING", "sec", "metal and mining stocks, base-metal prices (copper, aluminium, zinc, nickel, iron ore), coal", ""],
  ["POWER", "sec", "power utilities, solar, wind, green energy, discoms", "oil companies"],
  ["REALTY", "sec", "developers, housing projects, REITs", ""],
  ["TELECOM", "sec", "telcos, telecom levies, spectrum", ""],
  ["INFRA", "sec", "roads, rail, metro, ports, cement, capital goods, InvITs", "airports (AVIATION), company names containing Infra"],
  ["DEFENCE", "sec", "defence stocks, orders, inductions, exports", "'going on defense'"],
  ["AVIATION", "sec", "airlines, airports, aircraft, SAF", ""],
];
export const TAG_NAMES = new Set(TAGS.map(t => t[0]));

// Added to the rating instructions.
export const TAG_RULES = `
Also pick topic tags for the headline from this fixed list (name: what goes in; NOT: what does not):
${TAGS.map(([n, , i, o]) => `- ${n}: ${i}${o ? "; NOT: " + o : ""}`).join("\n")}
Tag rules: at most 3 tags, only names from the list, spelled exactly. Tag what the headline is mainly about, not every company named in it. Order: company event first, then sector, then macro or global. Roundups ("stocks to watch", "top picks", live blogs of many stocks) get only PRE-MARKET or BROKER VIEW. INFLATION and ECONOMY are India only; foreign data goes to GLOBAL RATES or GLOBAL MKTS. When unsure, or for news investors don't trade on (sport, films, lifestyle, crime), give no tag: a wrong tag is worse than none.`;

// Claude's tags → only known names, max 3, no repeats; plus the source rule (RBI / SEBI feeds always
// get their own tag, free and certain).
export function cleanTags(list, site = "") {
  const out = [];
  if (/^rbi\b/i.test(site)) out.push("RBI");
  if (/^sebi\b/i.test(site)) out.push("SEBI");
  for (const t of Array.isArray(list) ? list : []) {
    const n = String(t).trim().toUpperCase();
    if (TAG_NAMES.has(n) && !out.includes(n)) out.push(n);
  }
  return out.slice(0, 3);
}
