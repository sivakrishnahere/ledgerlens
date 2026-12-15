// Local nearest-neighbour model over character trigrams of field labels.
// Negative examples keep payment, order and customer references out of invoice fields.
const training = {
  vendor:
    "retailer|store name|shop name|business name|merchant name|seller name|trading name|supplier|sold by|retail outlet|vendor|company name|billed by",
  number:
    "invoice no|invoice number|invoice ref|invoice id|tax invoice number|tax invoice no|bill no|bill number|receipt no|receipt number|cash memo no|document no|sales invoice no|sales receipt no|counter bill no|transaction receipt no|inv no|bill id|receipt id|pos bill no",
  issued:
    "invoice date|sale date|transaction date|billing date|bill date|receipt date|purchase date|date of sale|date of purchase|date issued|date of invoice|cash memo date|date and time|tax invoice date",
  due: "due date|last date for payment|payment by|pay before|payment due date|date due",
  subtotal:
    "sub total|subtotal|total before gst|amount before tax|taxable value|total taxable amount|net before tax|total taxable value|total excluding tax|base amount|taxable amount",
  tax: "tax total|tax amount|total tax|total tax amount|total gst|gst amount|total vat|vat amount|gst total|total gst amount|tax included|included tax",
  total:
    "net payable|grand total|total payable|net amount payable|final bill amount|total bill amount|bill total|total amount payable|amount payable|invoice value|invoice amount|invoice total|total incl gst|total including tax|net to pay|net bill value|amount due|total paid|receipt total|grand amount|net total|amount paid|total inclusive of tax|grand total amount",
  ignore:
    "order number|order date|order id|purchase order no|original invoice no|phone number|card number|gst number|payment id|total savings|total discount|cash tendered|change due|payment date|ship date|customer name|customer id|transaction id|reference number|tax rate|total quantity|total items|shipping charge|total mrp|round off|loyalty number|discount amount|balance points|gross amount|amount refunded",
};
function vector(label) {
  const text = " " + label.toLowerCase().replace(/[^a-z0-9]/g, "") + " ";
  const set = new Set();
  for (let i = 0; i < text.length - 2; i++) set.add(text.slice(i, i + 3));
  return set;
}
const model = Object.entries(training).flatMap(([field, labels]) =>
  labels.split("|").map((label) => ({ field, features: vector(label) })),
);
export function predict(label) {
  if (
    !label ||
    label.length > 45 ||
    /\b(?:order|customer|savings?|discount|original|return|refund|change|tendered|balance|points|cgst|sgst|igst|card|rate|shipping)\b/i.test(
      label,
    )
  )
    return null;
  const features = vector(label);
  if (features.size < 4) return null;
  const scores = {};
  for (const row of model) {
    let overlap = 0;
    for (const f of row.features) if (features.has(f)) overlap++;
    const similarity = overlap / Math.sqrt(features.size * row.features.size);
    scores[row.field] = Math.max(scores[row.field] || 0, similarity);
  }
  const [best, next] = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return best[0] !== "ignore" && best[1] >= 0.76 && best[1] - next[1] >= 0.075
    ? best[0]
    : null;
}
const valuePattern =
  /^(?:(?:INR|USD|Rs\.?|EUR|GBP|CAD|AUD|₹|€|£|\$)\s*)?((?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d{1,2})?)$/i;
const price = (s) => s?.trim().match(valuePattern)?.[1].replaceAll(",", "");
const minor = (s) => Math.round(Number(s) * 100);
function date(v) {
  const a = v.match(/^(\d{1,4})[-./](\d{1,2})[-./](\d{1,4})(?:[ T,]|$)/);
  if (!a) return "";
  if (a[1].length === 4)
    return [a[1], a[2], a[3]].map((x) => x.padStart(2, "0")).join("-");
  if (a[3].length !== 4) return "";
  if (+a[1] <= 12 && +a[2] <= 12) return a.slice(1).join("/");
  return [a[3], ...(+a[1] > 12 ? [a[2], a[1]] : [a[1], a[2]])]
    .map((x) => x.padStart(2, "0"))
    .join("-");
}
function table(rows) {
  const start = rows.findIndex(
    (l) =>
      /\b(qty|qnty|quantity|units|pcs|nos)\b/i.test(l) &&
      /\b(amount|total|value|amt|price|mrp|rate)\b/i.test(l),
  );
  if (start < 0) return null;
  const header = rows[start]
    .toLowerCase()
    .replace(/unit price|selling price|unit cost/g, "rate")
    .replace(/net amount|line total|net value|total price/g, "amount");
  const kinds = {
    qty: "q",
    qnty: "q",
    quantity: "q",
    units: "q",
    pcs: "q",
    nos: "q",
    rate: "u",
    price: "u",
    mrp: "u",
    amt: "a",
    amount: "a",
    total: "a",
    value: "a",
    discount: "d",
    disc: "d",
  };
  const keys = header
    .split(/\W+/)
    .map((s) => kinds[s])
    .filter(Boolean);
  if (
    keys.length !== new Set(keys).size ||
    !keys.includes("q") ||
    !keys.includes("a") ||
    !keys.includes("u")
  )
    return null;
  const items = [],
    src = [];
  let carry = "",
    discounted = false;
  for (const line of rows.slice(start + 1)) {
    if (
      /^(?:sub\s*total|taxable|net|total|tax|grand|gst|cgst|sgst|igst|vat|payment|cash|card|amount|round|discount|you saved|bill total)\b/i.test(
        line,
      )
    )
      break;
    const parts = line
      .replace(
        /(?:₹|\$|€|£|\b(?:INR|USD|Rs\.?|EUR|GBP|AUD|CAD))\s*(?=\d)/gi,
        "",
      )
      .split(" ");
    const values = parts.slice(-keys.length).map(price);
    if (values.length !== keys.length || values.some((v) => !v)) {
      carry =
        /[a-z]/i.test(line) && !/^(?:HSN|SKU|SAC|GSTIN|barcode)\b/i.test(line)
          ? line
          : "";
      continue;
    }
    const title = parts.slice(0, -keys.length).join(" ") || carry;
    carry = "";
    if (!title) continue;
    const f = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
    const q = Number(f.q);
    if (!Number.isInteger(q) || q < 1 || q > 99999) continue;
    let unit = f.u;
    if (f.d !== undefined) {
      if (minor(f.u) * q - minor(f.d) !== minor(f.a) || minor(f.a) % q !== 0)
        return null;
      unit = (minor(f.a) / q / 100).toFixed(2);
      discounted = true;
    }
    items.push([title, String(q), unit, f.a]);
    src.push(line);
  }
  return items.length ? { items, src, discounted } : null;
}
export function adapt(text, out) {
  const rows = text
    .split("\n")
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const { data: d, sources: s, warnings: w } = out;
  const evidence = {};
  function add(k, v, line, mode = "Suggested") {
    if (!v || d[k]) return;
    d[k] = v;
    s[k] = line;
    evidence[k] = mode;
  }
  const candidates = {};
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i];
    const split =
      line.match(/^(.{3,45}?)\s*[:#|=]\s*(.*)$/) ||
      line.match(
        /^([a-z .]{4,40}?)\s+((?:(?:Rs\.?|INR|USD|EUR|GBP|₹|€|£|\$)\s*)?\d[\d,./-]*)$/i,
      );
    if (!split) continue;
    const k = predict(split[1]);
    if (!k || d[k]) continue;
    const v = split[2] || rows[i + 1] || "";
    const value =
      k === "vendor"
        ? /^[^:]{2,85}$/.test(v)
          ? v
          : ""
        : k === "number"
          ? v.match(/^[# ]*([a-z0-9][\w./-]{1,48})(?:\s|$)/i)?.[1]
          : ["issued", "due"].includes(k)
            ? date(v)
            : price(v);
    if (value) (candidates[k] ??= []).push([value, split[2] ? line : v]);
  }
  for (const [k, list] of Object.entries(candidates)) {
    if (new Set(list.map((x) => x[0])).size === 1) add(k, ...list[0]);
    else w.push("Conflicting " + k + " labels. Confirm the correct value.");
  }
  const retail =
    /\b(?:receipt|cash memo|pos bill|retail invoice|tax inclusive|inclusive of (?:all )?taxes|bill no|gstin)\b/i.test(
      text,
    );
  if (retail) {
    const title = rows
      .slice(0, 3)
      .find(
        (l) =>
          /^[a-z][a-z .&'’-]{2,60}$/i.test(l) &&
          !/\b(?:invoice|receipt|cash|tax|payment|order|bill|original|duplicate|welcome|copy|gst|date|customer|address|details|sale|memo|refund)\b/i.test(
            l,
          ),
      );
    if (title) add("vendor", title, title, "Heading");
    if (!d.currency && /\bRs\.?\s*\d/i.test(text)) {
      add(
        "currency",
        "INR",
        rows.find((l) => /\bRs\.?\s*\d/i.test(l)),
      );
      d.gst = true;
    }
  }
  const t = table(rows);
  if (
    t &&
    (t.discounted ||
      !d.items.length ||
      t.items.length > d.items.length ||
      (t.items.some((r, i) => d.items[i]?.[1] !== r[1]) &&
        t.items.length === d.items.length &&
        t.items.every(([, q, u, a]) => Number(q) * minor(u) === minor(a))))
  ) {
    d.items = t.items;
    s.items = t.src;
    evidence.items = "Columns";
    if (t.discounted) w.push("Unit prices are net of printed line discounts.");
  }
  const gst = rows
    .map((line) => [
      line,
      line.match(
        /^(CGST|SGST|IGST|UTGST)(?:\s*@?\s*\d+(?:\.\d+)?\s*%)?\s*:?\s+(.+)$/i,
      ),
    ])
    .filter(([, m]) => m && price(m[2]));
  const types = gst.map(([, m]) => m[1].toUpperCase());
  if (
    (types.length === 1 && types[0] === "IGST") ||
    (types.length === 2 &&
      types.includes("CGST") &&
      (types.includes("SGST") || types.includes("UTGST")))
  ) {
    const tax = gst.reduce((sum, [, m]) => sum + minor(price(m[2])), 0);
    add(
      "tax",
      (tax / 100).toFixed(2),
      gst.map(([l]) => l).join(" + "),
      "Calculated",
    );
    if (d.tax && minor(d.tax) !== tax)
      out.block =
        "Printed tax differs from the GST breakdown. Check all tax lines.";
  }
  if (
    retail &&
    /\b(?:tax inclusive|inclusive of (?:all )?(?:taxes|gst|tax)|tax included|incl\.? gst|includes gst|gst included)\b/i.test(
      text,
    ) &&
    d.total &&
    d.tax &&
    d.items.length
  ) {
    const sum = d.items.reduce((n, r) => n + minor(r[3]), 0);
    if (sum === minor(d.total) && sum >= minor(d.tax)) {
      d.taxInclusive = true;
      add(
        "subtotal",
        ((sum - minor(d.tax)) / 100).toFixed(2),
        "Printed total minus included tax",
        "Calculated",
      );
      w.push(
        "Prices include tax. Line amounts are checked against the grand total. Subtotal excludes tax.",
      );
    }
  }
  if (Object.keys(evidence).length)
    w.push(
      "Check suggested fields against the source: " +
        Object.keys(evidence).join(", ") +
        ".",
    );
  return { ...out, evidence };
}
