// GST tables with amount columns beneath a wrapped description and HSN line.
export function hasMerchantTable(text) {
  return (
    /\bHSN\s*:/i.test(text) &&
    /\bqty\b.*\bcess\b/i.test(text) &&
    /^TOTAL\s+Rs\.?\s*[\d,]/im.test(text)
  );
}
export function parseMerchant(text) {
  const lines = text
    .split("\n")
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const data = {
    vendor: "",
    number: "",
    issued: "",
    due: "",
    currency: "INR",
    gst: true,
    items: [],
    subtotal: "",
    tax: "",
    total: "",
  };
  const sources = { items: [] },
    warnings = [
      "Check taxable amounts and GST. Verify payment terms separately.",
    ];
  const field = (k, re) => {
    const line = lines.find((l) => re.test(l)) || "";
    sources[k] = line;
    return line.match(re)?.[1] || "";
  };
  data.number = field("number", /\binvoice number\s*:\s*([\w./-]+)/i);
  const date =
    field("issued", /\binvoice date\s*:\s*(\d{1,2} [a-z]+ \d{4})/i) ||
    field("issued", /^invoice number.+?\bdate\s*:\s*(\d{1,2} [a-z]+ \d{4})/i);
  if (date) {
    const [day, name, year] = date.split(" ");
    const month =
      "jan feb mar apr may jun jul aug sep oct nov dec"
        .split(" ")
        .indexOf(name.slice(0, 3).toLowerCase()) + 1;
    if (month)
      data.issued = [
        year,
        String(month).padStart(2, "0"),
        day.padStart(2, "0"),
      ].join("-");
  }
  const index = lines.findIndex((l) => /^TOTAL\s+Rs/i.test(l));
  const signature = lines.findIndex(
    (l, i) => i > index && /^(?:authorized signatory|signature)$/i.test(l),
  );
  if (signature > index + 1)
    data.vendor = sources.vendor = lines[signature - 1];
  const fmt = (n) => (n / 100).toFixed(2);
  let taxSum = 0,
    problem = false;
  const header = lines.findIndex((l) => /\bqty\b.*\bcess\b/i.test(l));
  let start = header + 1;
  if (/^.*amount.*(?:ugst|utgst)/i.test(lines[start])) start++;
  for (let i = start; i <= index; i++) {
    const line = lines[i],
      m = line.match(/^(\d+|TOTAL)\s+Rs\.?\s*/i);
    if (!m) continue;
    const v = [...line.matchAll(/Rs\.?\s*(-?[\d,]+\.\d{2})/gi)].map((x) =>
      Math.round(Number(x[1].replaceAll(",", "")) * 100),
    );
    if (v.length < 6 || v.some((n) => !Number.isSafeInteger(n))) {
      problem = true;
      continue;
    }
    const [gross, discount, charges, net] = v;
    const total = v.at(-1),
      tax = v.slice(4, -1).reduce((a, b) => a + b, 0);
    if (net + tax !== total || gross - Math.abs(discount) + charges !== total)
      problem = true;
    if (i === index) {
      data.subtotal = fmt(net);
      data.tax = fmt(tax);
      data.total = fmt(total);
      sources.subtotal = sources.tax = sources.total = sources.currency = line;
      if (taxSum !== tax) problem = true;
      break;
    }
    const description = lines
      .slice(start, i)
      .filter((l) => !/^HSN\s*:/i.test(l))
      .join(" ")
      .replace(/^[\w-]+\(\d+\)\s*-\s*/, "");
    const qty = Number(m[1]);
    data.items.push([
      description,
      m[1],
      qty && net % qty === 0 ? fmt(net / qty) : "",
      fmt(net),
    ]);
    sources.items.push(line);
    taxSum += tax;
    start = i + 1;
  }
  return {
    data,
    sources,
    warnings,
    block: problem
      ? "Tax or discount columns disagree. Reconcile the original document."
      : undefined,
  };
}
