// The Ministry's monthly format (public notice of 9 September 2021, Appendix I) as a table: complaints.html and the Console.
(() => {
  const L = [["1", "Grievances pending at the beginning of the month", "start"], ["2", "Grievances received during the month", "got"], ["3", "Grievances disposed of out of (1) above", "oldDone"], ["4", "Grievances disposed of out of (2) above", "newDone"], ["5", "Grievances pending at the end of the month (1+2−3−4)", "end"],
    ["6", "Classification of grievances disposed of"], ["6(a)", "Grievances not related to the Code of Ethics", "other"], ["6(b)", "Grievances related to the Code of Ethics"], ["(i)", "Agreed to by the publisher and action taken", "agreed"], ["(ii)", "Not agreed to by the publisher", "not"], ["(iii)", "Any other action taken", "else"],
    ["7", "Orders, directions and advisories received from the Central Government and self-regulatory bodies"], ["7(a)", "Number of orders, directions and advisories received", "orders"], ["7(b)", "Orders, directions and advisories complied with", "obeyed"]];
  const month = m => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(m + "-01T00:00:00Z"));
  const day = t => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(new Date(t));
  // cell(key) = what stands in the number column.
  const table = cell => `<table class="gv"><thead><tr><th>No.</th><th>Grievances and actions taken</th><th>Number</th></tr></thead><tbody>${L.map(([a, b, k]) => k ? `<tr><td>${a}</td><td>${b}</td><td>${cell(k)}</td></tr>` : `<tr class="h"><td>${a}</td><td colspan="2">${b}</td></tr>`).join("")}</tbody></table>`;
  window.MKTGriev = { table, month, day, keys: L.filter(x => x[2] && x[2] !== "start" && x[2] !== "end").map(x => x[2]) };
})();
