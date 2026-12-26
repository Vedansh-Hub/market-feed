// Run by hand (workflow "Limits probe"): which of Cloudflare's usage numbers our key can read, and their exact field names.
// Prints names and yes/no only, except totals, never keys.
const K = process.env.CLOUDFLARE_API_TOKEN, A = process.env.CLOUDFLARE_ACCOUNT_ID, H = { Authorization: "Bearer " + K, "Content-Type": "application/json" };
const j = async (u, x) => { const r = await fetch(u, { ...x, headers: H }); return [r.status, await r.json().catch(() => ({}))]; };
const v = await j("https://api.cloudflare.com/client/v4/user/tokens/verify"); console.log("verify", v[0], v[1].result?.status, "expires", v[1].result?.expires_on ?? "never", JSON.stringify(v[1].errors));
const va = await j(`https://api.cloudflare.com/client/v4/accounts/${A}/tokens/verify`); console.log("account verify", va[0], va[1].result?.status, va[1].result?.expires_on ?? "never");
const s = await j(`https://api.cloudflare.com/client/v4/accounts/${A}/subscriptions`); console.log("subscriptions", s[0], JSON.stringify(s[1].errors), (s[1].result || []).map(x => [x.rate_plan?.public_name, x.state, x.current_period_end]));
const g = async (query, variables = {}) => (await j("https://api.cloudflare.com/client/v4/graphql", { method: "POST", body: JSON.stringify({ query, variables }) }))[1];
for (const n of ["AccountWorkersInvocationsAdaptiveSum", "AccountDurableObjectsInvocationsAdaptiveGroupsSum", "AccountDurableObjectsPeriodicGroupsSum", "AccountD1AnalyticsAdaptiveGroupsSum", "AccountR2OperationsAdaptiveGroupsSum", "AccountR2StorageAdaptiveGroupsMax", "AccountDurableObjectsSqlStorageGroupsMax", "AccountDurableObjectsStorageGroupsMax", "AccountD1StorageAdaptiveGroupsMax"]) {
  const r = await g(`{__type(name:"${n}"){fields{name}}}`); console.log(n, r.data?.__type?.fields?.map(f => f.name).join(" ") ?? JSON.stringify(r.errors ?? "no such type")); }
const t = await g(`{__type(name:"account"){fields{name}}}`); console.log("account:", t.data?.__type?.fields?.map(f => f.name).filter(x => /^(workers|durable|d1|r2|kv|turnstile)/.test(x)).join(" ") ?? JSON.stringify(t.errors));
const from = new Date(); from.setUTCDate(1); const d = from.toISOString().slice(0, 10), e = new Date().toISOString().slice(0, 10);
const one = async (name, q) => { const r = await g(`{viewer{accounts(filter:{accountTag:"${A}"}){${q}}}}`); console.log(name, JSON.stringify(r.errors ?? r.data?.viewer?.accounts?.[0]).replaceAll(A, "…").slice(0, 700)); };
await one("workers", `x:workersInvocationsAdaptive(limit:100,filter:{date_geq:"${d}",date_leq:"${e}"}){sum{requests cpuTimeUs}}`);
await one("do inv", `x:durableObjectsInvocationsAdaptiveGroups(limit:100,filter:{date_geq:"${d}",date_leq:"${e}"}){sum{requests}}`);
await one("do per", `x:durableObjectsPeriodicGroups(limit:100,filter:{date_geq:"${d}",date_leq:"${e}"}){sum{activeTime inboundWebsocketMsgCount rowsRead rowsWritten duration}}`);
await one("d1", `x:d1AnalyticsAdaptiveGroups(limit:100,filter:{date_geq:"${d}",date_leq:"${e}"}){sum{rowsRead rowsWritten}}`);
await one("r2", `x:r2OperationsAdaptiveGroups(limit:100,filter:{date_geq:"${d}",date_leq:"${e}"}){sum{requests} dimensions{actionType}}`);
for (const u of ["https://rdap.nixiregistry.in/rdap/domain/mktflash.in", "https://rdap.verisign.com/com/v1/domain/mktflash.com"]) try { const r = await fetch(u); const b = await r.json(); console.log(u, r.status, JSON.stringify(b.events), JSON.stringify(b.status)); } catch (e) { console.log(u, e.message, e.cause?.code); }
