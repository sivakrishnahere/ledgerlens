import { adapt } from "./adaptive.js";
import { parseMarket, marketplace, supplement } from "./layouts.js";
import { parseGST } from "./gst.js";
export const labels = {
  vendor: "Vendor",
  number: "Invoice number",
  issued: "Issue date",
  due: "Due date",
  currency: "Currency",
  subtotal: "Subtotal",
  tax: "Tax",
  total: "Total",
};
export const columns = ["Description", "Qty", "Unit price", "Amount"];
import { hasMerchantTable, parseMerchant } from "./merchant.js";
export function extract(text) {
  if (hasMerchantTable(text)) return parseMerchant(text);
  if (marketplace(text)) return parseMarket(text);
  if (
    /^(Tax Invoice|Bill of Supply)$/im.test(text) &&
    (/₹/.test(text) || /\b(?:IGST|SGST|CGST|GSTIN)\b/i.test(text)) &&
    /Taxable/i.test(text)
  )
    return parseGST(text);
  const rows = text
    .split(/\n/)
    .map((x) => x.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const data = { items: [] },
    sources = {},
    warnings = [];
  function pick(key, pattern) {
    const hits = rows.filter((x) => pattern.test(x));
    if (hits.length > 1) warnings.push("Multiple values for " + labels[key]);
    sources[key] = hits[0] || "";
    return hits[0]?.match(pattern)[1].trim() || "";
  }
  data.vendor = pick(
    "vendor",
    /^(?:vendor|supplier|from|seller|sold by|billed by|vendor name)\s*[:\-]?\s+(.+)$/i,
  );
  if (
    !data.vendor &&
    rows[0] &&
    /^[a-z].*(?:llc|inc\.?|ltd|company|services|supply|corp\.?)$/i.test(rows[0])
  ) {
    data.vendor = sources.vendor = rows[0];
    warnings.push("Vendor inferred from heading.");
  }
  data.number = pick(
    "number",
    /^(?:invoice|inv\.?)\s*(?:no\.?|number|id|#|:)\s*[:#]?\s*([a-z0-9][\w./-]*)$/i,
  );
  data.issued = pick(
    "issued",
    /^(?:invoice date|issued on|issue date|date issued|date(?! of ))\s*:?\s+(.+)$/i,
  );
  data.due = pick(
    "due",
    /^(?:due date|pay by|date due|payment due|due)\s*:?\s+(.+)$/i,
  );
  data.currency =
    pick("currency", /^currency\s*:?\s+([a-z]{3})$/i).toUpperCase() ||
    (/\bUSD\b/i.test(text) ? "USD" : "");
  for (const k of ["issued", "due"]) {
    data[k] = data[k].replace(/^(\d{4})\/(\d{2})\/(\d{2})$/, "$1-$2-$3");
  }
  const money =
    "(?:USD\\s*)?\\$?\\s*(-?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)";
  for (const [key, label] of Object.entries({
    subtotal: "sub ?total",
    tax: "(?:sales )?tax|tax amount|vat|total tax",
    total:
      "(?:grand )?total|amount due|balance due|total due|invoice total|amount payable",
  })) {
    data[key] = pick(
      key,
      new RegExp("^(?:" + label + ")\\s*:?\\s*" + money + "$", "i"),
    ).replaceAll(",", "");
  }
  const item = new RegExp(
    "^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s+" + money + "\\s+" + money + "$",
    "i",
  );
  sources.items = [];
  for (const row of rows) {
    if (
      /^(?:grand\s+total|sub\s*total|total|amount due|balance due)\b/i.test(row)
    )
      continue;
    const m = row.match(item);
    if (m) {
      data.items.push([
        m[1],
        m[2],
        m[3].replaceAll(",", ""),
        m[4].replaceAll(",", ""),
      ]);
      sources.items.push(row);
    }
  }
  if (
    /\b(?:discount|shipping|freight|credit|adjustment|deposit|withholding)\b/i.test(
      text,
    )
  )
    warnings.push("Possible adjustment. Reconcile separately.");
  if (/[€£]|\b(?:EUR|CAD|GBP|AUD)\b/i.test(text))
    warnings.push("Possible non-USD invoice.");
  return adapt(text, supplement(text, { data, sources, warnings }));
}
export function cents(s) {
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}
function date(s) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const t = new Date(s);
  return Number.isFinite(+t) && t.toISOString().startsWith(s);
}
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export function key(d) {
  return norm(d.vendor) + "|" + norm(d.number);
}
export function check(d, records = []) {
  const issues = [];
  for (const k of ["vendor", "number"])
    if (!norm(d[k])) issues.push([k, "Missing " + labels[k].toLowerCase()]);
  if (!date(d.issued))
    issues.push(["issued", "Verify issue date (YYYY-MM-DD)"]);
  if ((!d.gst || d.due) && !date(d.due))
    issues.push(["due", "Verify due date (YYYY-MM-DD)"]);
  if (date(d.due) && date(d.issued) && d.due < d.issued)
    issues.push(["due", "Due date precedes issue date"]);
  if (d.currency !== (d.gst ? "INR" : d.detectedCurrency || "USD"))
    issues.push([
      "currency",
      d.gst
        ? "Confirm INR"
        : "Confirm " +
          (d.detectedCurrency || "USD") +
          " or review unsupported currency",
    ]);
  for (const k of ["subtotal", "tax", "total"])
    if (cents(d[k]) === null) issues.push([k, "Check " + k + " amount"]);
  if (!d.items.length) issues.push(["items", "No line items found"]);
  let sum = 0;
  d.items.forEach(([desc, q, u, a], i) => {
    const unit = cents(u),
      amount = cents(a);
    if (
      !desc.trim() ||
      !/^[1-9]\d{0,4}$/.test(q) ||
      unit === null ||
      amount === null ||
      !Number.isSafeInteger(unit * Number(q)) ||
      unit * Number(q) !== amount
    )
      issues.push([
        "items",
        "Check line " + (i + 1) + " description, quantity × price and amount",
      ]);
    sum += amount || 0;
  });
  if (cents(d.taxInclusive ? d.total : d.subtotal) !== sum)
    issues.push([
      "subtotal",
      "Lines add to " +
        (d.gst ? "₹" : d.detectedCurrency ? d.detectedCurrency + " " : "$") +
        (sum / 100).toFixed(2) +
        (d.taxInclusive ? " • check inclusive total" : " • check subtotal"),
    ]);
  if (
    cents(d.total) === 0 ||
    cents(d.subtotal) + cents(d.tax) !== cents(d.total)
  )
    issues.push(["total", "Check subtotal + tax against total"]);
  const match = records.find((r) => r.key === key(d));
  if (match)
    issues.unshift([
      "number",
      "Possible duplicate • recorded " +
        match.date +
        " for " +
        (match.currency === "INR" ? "₹" : "$") +
        match.total,
    ]);
  return issues;
}
