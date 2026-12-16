import { check, labels, cents } from "./logic.js";
const money = ["subtotal", "tax", "total"];
const tidy = (s) => s.trim().replace(/\s+/g, " ");
const lines = (text) => text.split("\n").map(tidy).filter(Boolean);
export function structure(text) {
  // Keep only ordered layout keywords, never the invoice's changing values.
  return lines(text)
    .map((line) =>
      line
        .toLowerCase()
        .match(
          /\b(?:vendor|sold by|supplier|seller|invoice|bill|date|due|currency|description|quantity|qty|price|rate|amount|subtotal|total|taxable|tax|gross|net|discount|charges|balance|vat|gstin|sgst|cgst|igst|payable|hsn|cess|order|number)\b/g,
        )
        ?.join(" "),
    )
    .filter(Boolean)
    .slice(0, 100)
    .join("|");
}
export function headingStructure(text, reading) {
  const items = new Set(reading.sources.items || []);
  return structure(
    lines(text)
      .filter((line) => !items.has(line))
      .join("\n"),
  );
}
function description(s) {
  return tidy(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function same(k, a, b) {
  if (money.includes(k)) return cents(a) !== null && cents(a) === cents(b);
  if (k === "items")
    return (
      a.length === b.length &&
      a.every((r, i) =>
        r.every((v, j) =>
          j === 0
            ? description(v) === description(b[i][j])
            : j === 1
              ? tidy(v) === tidy(b[i][j])
              : same("total", v, b[i][j]),
        ),
      )
    );
  return tidy(a || "").toLowerCase() === tidy(b || "").toLowerCase();
}
function decode(k, value) {
  if (money.includes(k)) {
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return "";
    return value.replaceAll(",", "");
  }
  if (k === "number" && !/^[a-z0-9][\w./-]*$/i.test(value)) return "";
  if (["issued", "due"].includes(k))
    return value.replace(/^(\d{4})\/(\d{2})\/(\d{2})$/, "$1-$2-$3");
  return value;
}
function lookup(rows, k, prefix) {
  const hits = rows.filter((r) => r.toLowerCase().startsWith(prefix));
  if (hits.length !== 1) return null;
  const value = decode(k, hits[0].slice(prefix.length).trim());
  return value ? { value, line: hits[0] } : null;
}
function learnLabel(rows, k, value) {
  // Learn only a unique leading label, with no digits or arbitrary regular expressions.
  const hits = [];
  for (const row of rows) {
    const prefix = row
      .match(/^[a-z][a-z .()/_-]{0,36}\s*[:#-]\s*[$₹€£]?\s*/i)?.[0]
      ?.toLowerCase();
    if (!prefix) continue;
    const found = lookup(rows, k, prefix);
    if (found && same(k, found.value, value)) hits.push(prefix);
  }
  return hits.length === 1 ? hits[0] : null;
}
function readTemplate(t, text, original) {
  if (
    !t ||
    t.signature !== structure(text) ||
    original.block ||
    original.referenceOnly ||
    original.warnings.some((w) =>
      /multiple values|possible adjustment|ambiguous|conflicting/i.test(w),
    )
  )
    return null;
  const rows = lines(text),
    out = structuredClone(original);
  for (const [k, prefix] of Object.entries(t.rules)) {
    if (!Object.hasOwn(labels, k) || typeof prefix !== "string" || !prefix)
      return null;
    const found = lookup(rows, k, prefix);
    if (!found || (out.data[k] && !same(k, out.data[k], found.value)))
      return null;
    out.data[k] = found.value;
    out.sources[k] = found.line;
  }
  if (
    !same("vendor", out.data.vendor, t.vendor) ||
    out.data.currency !== t.currency ||
    check(out.data).length
  )
    return null;
  return out;
}
export function trainLayout(text, original, verified) {
  if (check(verified).length || original.block || original.referenceOnly)
    throw Error("Resolve the invoice checks before teaching this layout.");
  const signature = structure(text),
    rows = lines(text);
  if (new Set(signature.split("|")).size < 3)
    throw Error("Too few distinct headings to identify this layout safely.");
  const t = {
    signature,
    headings: headingStructure(text, original),
    vendor: verified.vendor,
    currency: verified.currency,
    rules: {},
  };
  for (const k of Object.keys(labels)) {
    if (!verified[k]) continue;
    const prefix = learnLabel(rows, k, verified[k]);
    if (prefix) t.rules[k] = prefix;
  }
  const trial = readTemplate(t, text, original);
  if (!trial) {
    const issues = check(original.data).map((x) => x[1]);
    throw Error(
      "Could not verify this layout locally. " +
        (issues.join(" · ") ||
          "Check the supplier, currency and repeated or conflicting labels.") +
        " No layout saved.",
    );
  }
  const differences = Object.keys(labels)
    .filter((k) => !same(k, trial.data[k], verified[k]))
    .map((k) => labels[k]);
  if (
    !differences.length &&
    !same("items", trial.data.items, verified.items) &&
    same(
      "items",
      trial.data.items,
      verified.items.map((row, i) => [
        trial.data.items[i]?.[0] || "",
        ...row.slice(1),
      ]),
    )
  ) {
    const err = Error("Local and reviewed line descriptions differ.");
    err.localDraft = trial.data;
    throw err;
  }
  if (!same("items", trial.data.items, verified.items)) {
    const rows = trial.data.items;
    if (rows.length !== verified.items.length)
      differences.push(
        "row count (local " +
          rows.length +
          ", reviewed " +
          verified.items.length +
          ")",
      );
    else
      rows.forEach((row, i) => {
        if (!same("items", [row], [verified.items[i]]))
          differences.push("row " + (i + 1));
      });
  }
  if (differences.length)
    throw Error(
      "Local and reviewed values differ on " +
        differences.join(", ") +
        ". Check the original before teaching. No layout saved.",
    );
  return t;
}
export function matchLayout(templates, text, original) {
  const hits = templates
    .map((t) => ({ template: t, reading: readTemplate(t, text, original) }))
    .filter((x) => x.reading);
  return hits.length === 1 ? hits[0] : null;
}
