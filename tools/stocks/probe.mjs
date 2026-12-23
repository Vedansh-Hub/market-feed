// What NSE's and BSE's own company lists look like, and whether they answer our honest reader name.
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const L = [
  ["NSE main", "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"],
  ["NSE SME", "https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv"],
  ["BSE list", "https://api.bseindia.com/BseIndiaAPI/api/ListofScripData/w?Group=&Scripcode=&industry=&segment=Equity&status=Active", { referer: "https://www.bseindia.com/" }],
  ["BSE bhavcopy", "https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_20261222_F_0000.CSV"],
];
await Promise.all(L.map(async ([n, u, h]) => {
  try {
    const r = await fetch(u, { headers: { "user-agent": UA, ...h }, signal: AbortSignal.timeout(20000) }), t = await r.text();
    console.log(`\n== ${n}: ${r.status} ${r.headers.get("content-type")} ${t.length} characters, ${t.split("\n").length} lines\n${t.slice(0, 1200)}`);
  } catch (e) { console.log(`\n== ${n}: ${e.message} ${e.cause?.code || ""}`); }
}));
