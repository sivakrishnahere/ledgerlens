export function classify(text) {
  if (/^Tax Invoice\s*\/Bill of Supply/im.test(text))
    return /invoice number/i.test(text) ? "Tax Invoice" : "Continuation";
  const title = text.match(
    /^(?:Purchase Receipt Note|(?:Commercial )?Debit Note|Credit Note|Tax Invoice|Bill of Supply|Invoice)$/im,
  )?.[0];
  return (
    title ||
    (/\bInvoice (?:No|Number|#)/i.test(text) ? "Invoice" : "Other / scan")
  );
}
export function parseGST(text) {
  const rows = text.split("\n").map((x) => x.trim().replace(/\s+/g, " "));
  const supply = /^Bill of Supply$/im.test(text);
  const sources = { items: [] },
    warnings = [
      "GST layout · verify taxable amounts after discounts and check all rows.",
    ];
  const data = { items: [], currency: "INR", due: "", gst: true };
  function field(k, re) {
    const line = rows.find((x) => re.test(x)) || "";
    sources[k] = line;
    return line.match(re)?.[1]?.trim() || "";
  }
  data.vendor = field(
    "vendor",
    supply ? /^(.+?Private Limited)\b/i : /^Sold By:\s*(.+?)(?:\s*,\s*|$)/i,
  );
  data.number = field(
    "number",
    /^(?:Invoice|Bill of Supply) Number\s*[:# ]*([\w./-]+)/i,
  );
  data.issued = field(
    "issued",
    /^(?:Invoice|Bill of Supply) Date\s*:\s*(\d\d-\d\d-\d{4})/i,
  )
    .split("-")
    .reverse()
    .join("-");
  data.due = field("due", /^Due Date\s*:\s*(\d\d-\d\d-\d{4})/i)
    .split("-")
    .reverse()
    .join("-");
  if (!data.due)
    warnings.push("No due date found. Confirm whether terms apply.");
  sources.currency = rows.find((r) => r.includes("₹"));
  if (!sources.currency) {
    sources.currency = rows.find((r) =>
      /\b(?:IGST|SGST|CGST|GSTIN)\b/i.test(r),
    );
    warnings.push(
      "INR inferred from GST layout. Verify currency on the original.",
    );
  }
  const split = /\bSGST\b/i.test(text);
  const count = 3 + Number(!supply) + Number(split) + 1;
  const minor = (s) => Math.round(Number(s) * 100);
  const fmt = (n) => (n / 100).toFixed(2);
  let taxSum = 0;
  for (const line of rows) {
    const clean = line.replace(/[₹¥]\s*/g, "").replace(/(\d),(?=\d)/g, "$1");
    const parts = clean.trim().split(/\s+/);
    const amounts = parts.slice(-count);
    const qty = parts.at(-count - 1);
    if (
      !/^\d+(?:\.0+)?$/.test(qty) ||
      amounts.some((x) => !/^-?\d+\.\d{2}$/.test(x))
    )
      continue;
    const desc = parts
      .slice(0, -count - 1)
      .join(" ")
      .replace(/^SAC:\s*\d+\s*/i, "");
    const [gross, ...rest] = amounts.map(minor);
    const discount = supply ? 0 : rest.shift();
    const taxable = rest.shift(),
      total = rest.pop(),
      tax = rest.reduce((a, b) => a + b, 0);
    if (/^Total$/i.test(desc)) {
      data.subtotal = fmt(taxable);
      data.tax = fmt(tax);
      data.total = fmt(total);
      sources.subtotal = sources.tax = sources.total = line;
      if (taxSum !== tax || taxable + tax !== total)
        warnings.push("GST summary differs from line values.");
      break;
    }
    if (!desc) continue;
    taxSum += tax;
    if (gross - Math.abs(discount) !== total || taxable + tax !== total)
      warnings.push(
        "Verify gross, discount and GST on line " + (data.items.length + 1),
      );
    data.items.push([
      desc,
      String(Number(qty)),
      taxable % Number(qty) ? "" : fmt(taxable / Number(qty)),
      fmt(taxable),
    ]);
    sources.items.push(line);
  }
  const grand = rows.find((x) => /^Grand Total/i.test(x));
  if (grand) {
    sources.total = grand;
    data.total = grand.match(/([\d,]+\.\d{2})$/)?.[1].replaceAll(",", "") || "";
  }
  for (const k of ["subtotal", "tax", "total"]) data[k] ??= "";
  return { data, sources, warnings };
}
