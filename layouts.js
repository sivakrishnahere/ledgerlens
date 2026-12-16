// Layouts with net price, multiple tax rows and an inclusive printed total.
const currencyAmount = /-?\s*(?:₹|INR|Rs\.?)\s*-?\s*[\d,]+\.\d{2}/gi;
const amounts = (line) =>
  (line.match(currencyAmount) || []).map((token) =>
    Math.round(
      Number(token.replace(/[^\d.-]/g, "").replace(/^\.(?=\d)/, "")) * 100,
    ),
  );
const fmt = (value) => (value / 100).toFixed(2);
function marketHeader(text) {
  return (
    /unit price/i.test(text) ||
    /\bUnit\b[^\n]*\n[^\n]*\bQty\b[^\n]*\n[^\n]*\bPrice\b/i.test(text)
  );
}
export function marketplace(text) {
  return (
    /(?:tax invoice|invoice number)/i.test(text) &&
    marketHeader(text) &&
    /(?:\b[ICS]GST\b|GST Registration)/i.test(text) &&
    /(?:₹|\bINR\b|\bRs\.)/i.test(text) &&
    /^(?:TOTAL\s*:|.*Tax Type)/im.test(text)
  );
}
export function parseMarket(text) {
  const lines = text
    .split("\n")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const sources = { items: [] },
    warnings = ["Check net amounts, discounts and all GST lines."];
  const data = {
    vendor: "",
    number: "",
    issued: "",
    due: "",
    items: [],
    gst: true,
    currency: "INR",
    subtotal: "",
    total: "",
    tax: "",
  };
  function field(k, re) {
    const line = lines.find((l) => re.test(l)) || "";
    sources[k] = line;
    return line.match(re)?.[1]?.trim() || "";
  }
  data.vendor = field("vendor", /^For\s+(.+?)\s*:\s*$/i);
  if (!data.vendor) {
    const i = lines.findIndex((l) => /^sold by\s*:/i.test(l));
    if (i >= 0) {
      const same = lines[i]
        .split(/billing address/i)[0]
        .replace(/^sold by\s*:/i, "")
        .trim();
      sources.vendor = same ? lines[i] : lines[i + 1] || "";
      data.vendor =
        same ||
        (sources.vendor.split(/\b(?:private limited|pvt ltd|limited|llp)\b/i)
          .length > 1 &&
          sources.vendor.match(
            /^.*?\b(?:private limited|pvt ltd|limited|llp)\b/i,
          )[0]) ||
        "";
      warnings.push("Check seller against the billing address.");
    }
  }
  data.number = field(
    "number",
    /\binvoice\s*(?:number|no\.?|#)\s*[:# ]*([A-Z0-9][\w./-]*)/i,
  );
  for (const [k, re] of [
    ["issued", /\binvoice date\s*:?\s*(\d\d[./-]\d\d[./-]\d{4})/i],
    ["due", /\bdue date\s*:?\s*(\d\d[./-]\d\d[./-]\d{4})/i],
  ]) {
    data[k] = field(k, re).split(/[./-]/).reverse().join("-");
  }
  sources.currency = lines.find((l) => amounts(l).length) || "";
  if (!data.due) warnings.push("No due date shown. Verify terms separately.");
  if (/not a demand for payment/i.test(text))
    warnings.push("The document says it is not a demand for payment.");
  let start = lines.findIndex((l) => /unit price/i.test(l));
  if (start < 0) start = lines.findIndex((l) => /^No\.?\s+Price\b/i.test(l));
  const rows = [];
  let prefix = [],
    inferred = false,
    skipped = false;
  for (const line of lines.slice(start + 1)) {
    const values = amounts(line);
    if (/^total\s*:/i.test(line)) {
      if (values.length >= 2) {
        data.tax = fmt(values.at(-2));
        data.total = fmt(values.at(-1));
        sources.tax = sources.total = line;
      }
      break;
    }
    if (!values.length) {
      if (/^\d+\s+\S/.test(line)) prefix = [line.replace(/^\d+\s+/, "")];
      else if (prefix.length && !/^(?:HSN|SAC|tax|amount|no )/i.test(line))
        prefix.push(line);
      continue;
    }
    if (values.length === 1 && /\b[ICS]GST\b/i.test(line) && rows.length) {
      rows.at(-1).tax += values[0];
      continue;
    }
    if (values.length < 4) {
      skipped = true;
      continue;
    }
    const tokens = [...line.matchAll(currencyAmount)];
    const net = values.at(-3),
      tax = values.at(-2),
      total = values.at(-1);
    const unit = values[0],
      discount = values.length === 5 ? values[1] : 0;
    const sep = line
      .slice(tokens.at(-4).index + tokens.at(-4)[0].length, tokens.at(-3).index)
      .trim();
    let qty = /^\d+$/.test(sep) ? Number(sep) : null;
    if (!qty && unit - Math.abs(discount) === net) {
      qty = 1;
      inferred = true;
    }
    const desc = line
      .slice(0, tokens[0].index)
      .replace(/^\d+\s+/, "")
      .trim();
    const title = [...prefix, desc]
      .join(" ")
      .replace(/\s*\|$/, "")
      .trim();
    prefix = [];
    if (values.length > 5 || !qty || unit * qty - Math.abs(discount) !== net)
      skipped = true;
    rows.push({ net, tax, total });
    data.items.push([
      title,
      qty ? String(qty) : "",
      qty && net % qty === 0 ? fmt(net / qty) : "",
      fmt(net),
    ]);
    sources.items.push(line);
  }
  if (rows.length) {
    data.subtotal = fmt(rows.reduce((s, r) => s + r.net, 0));
    sources.subtotal =
      rows.length === 1 ? sources.items[0] : "Sum of the printed net amounts";
  }
  if (inferred)
    warnings.push(
      "Quantity 1 inferred where the unit and adjusted net values agree. Verify each row.",
    );
  const mismatch =
    rows.some((r) => r.net + r.tax !== r.total) ||
    fmt(rows.reduce((s, r) => s + r.tax, 0)) !== data.tax;
  const block =
    skipped || mismatch
      ? "Unresolved line or tax breakdown. Reconcile with the supplier document."
      : undefined;
  return { data, sources, warnings, block };
}

// Additional common field names and tables with quantity before or after rate.
export function supplement(text, out) {
  const { data: d, sources: s, warnings: w } = out;
  const rows = text
    .split("\n")
    .map((x) => x.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const iso =
    text.match(/\b(EUR|GBP|AUD|CAD)\b/i)?.[0].toUpperCase() ||
    (/€/.test(text) ? "EUR" : /£/.test(text) ? "GBP" : "");
  if (iso && !/₹|\b(?:INR|USD)\b/i.test(text)) {
    d.detectedCurrency = d.currency = iso;
    s.currency = rows.find((x) => /€|£|\b(?:EUR|GBP|CAD|AUD)\b/i.test(x));
  }
  const india = /₹|\bINR\b|\bGSTIN\b/i.test(text);
  if (india && !/\bUSD\b|\$/.test(text)) {
    d.currency = "INR";
    d.gst = true;
    s.currency = rows.find((x) => /₹|\bINR\b|\bGSTIN\b/i.test(x));
    if (!d.due) w.push("No due date extracted. Verify terms.");
  }
  function find(k, re) {
    const line = rows.find((l) => re.test(l));
    if (!line) return "";
    s[k] = line;
    return line.match(re)[1].trim();
  }
  if (!d.number)
    d.number = find(
      "number",
      /\b(?:tax invoice|invoice|inv\.?|bill|receipt)\s*(?:ref(?:erence)?|num(?:ber)?|no\.?|id|#)\s*[:#-]?\s*([a-z0-9][\w./-]*)/i,
    );
  if (!d.vendor)
    d.vendor = find(
      "vendor",
      /^(?:merchant|company|seller name|supplier name|issued by|service provider|store name)\s*[:\-]\s*(.+)$/i,
    );
  if (!d.vendor) {
    const ix = rows.findIndex((l) =>
      /^(?:sold by|vendor|supplier|from|seller)\s*:?$/i.test(l),
    );
    if (ix >= 0 && rows[ix + 1] && !rows[ix + 1].includes(":")) {
      d.vendor = s.vendor = rows[ix + 1];
      w.push("Check seller from the next line.");
    }
  }
  for (const [k, label] of [
    ["issued", "invoice date|date of issue|bill date|receipt date|issued on"],
    ["due", "due date|payment due date|due by|pay before"],
  ]) {
    const v = find(
      k,
      new RegExp(
        "(?:^|\\s)(?:" +
          label +
          ")\\s*[:#-]?\\s*(\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}|\\d{1,2}[ -][a-z]{3,9}[ -]\\d{4}|[a-z]{3,9} \\d{1,2},? \\d{4})",
        "i",
      ),
    );
    if (!v) continue;
    const a = v.split(/[-/ .,]+/);
    const mi = a.findIndex((x) => /^[a-z]/i.test(x));
    if (mi !== -1) {
      const month =
        "jan feb mar apr may jun jul aug sep oct nov dec"
          .split(" ")
          .indexOf(a[mi].slice(0, 3).toLowerCase()) + 1;
      if (month)
        d[k] = [a[2], month, a[1 - mi]]
          .map((x) => String(x).padStart(2, "0"))
          .join("-");
    } else if (a[0].length === 4)
      d[k] = a.map((x) => x.padStart(2, "0")).join("-");
    else if (+a[0] > 12 || +a[1] > 12 || (india && v.includes(".")))
      d[k] = [a[2], ...(+a[1] > 12 ? a.slice(0, 2) : [a[1], a[0]])]
        .map((x) => x.padStart(2, "0"))
        .join("-");
    else d[k] = v;
  }
  const money =
    "(?:€|£|GBP|EUR|CAD|AUD|INR|USD|Rs\\.?|₹|\\$)?\\s*([\\d,]+(?:\\.\\d{1,2})?)";
  for (const [k, label] of [
    [
      "subtotal",
      "sub ?total|net amount|taxable (?:amount|value)|total before tax",
    ],
    ["tax", "tax|total tax|vat|gst|total gst|tax amount"],
    [
      "total",
      "total|total amount|grand total|amount payable|balance due|net payable|invoice value|invoice total|amount due",
    ],
  ]) {
    if (!d[k])
      d[k] = find(
        k,
        new RegExp("^(?:" + label + ")\\s*:?\\s*" + money + "$", "i"),
      ).replaceAll(",", "");
  }
  const header = rows.findIndex(
    (r) =>
      /\b(qty|quantity|units)\b/i.test(r) &&
      /\b(rate|price|cost)\b/i.test(r) &&
      /\b(total|amount|value)\b/i.test(r),
  );
  if (header >= 0) {
    const h = rows[header],
      reverse =
        h.search(/\b(rate|price|cost)\b/i) <
        h.search(/\b(qty|quantity|units)\b/i);
    const items = [],
      src = [];
    for (const line of rows.slice(header + 1)) {
      if (
        /^(?:subtotal|sub total|total|tax|grand total|gst|vat|net amount|amount due)\b/i.test(
          line,
        )
      )
        break;
      const clean = line
        .replace(
          /(?:₹|\$|€|£|\b(?:EUR|GBP|CAD|AUD)\b|\bINR|\bUSD|\bRs\.?)\s*/gi,
          "",
        )
        .replace(/(\d),(?=\d)/g, "$1");
      const m = clean.match(
        /^(.+?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d{1,2})?)$/,
      );
      if (!m) continue;
      items.push([
        m[1],
        m[reverse ? 3 : 2].replace(/\.0+$/, ""),
        m[reverse ? 2 : 3],
        m[4],
      ]);
      src.push(line);
    }
    if (items.length && (reverse || items.length >= d.items.length)) {
      d.items = items;
      s.items = src;
    }
  }
  return out;
}
