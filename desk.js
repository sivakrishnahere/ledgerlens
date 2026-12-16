import { check, key, cents } from "./logic.js";
const tidy = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
function company(s) {
  return tidy(
    String(s || "")
      .toLowerCase()
      .replace(
        /\b(pvt|private|limited|ltd|incorporated|inc|llc|corporation|corp)\b/g,
        "",
      ),
  );
}
function similar(a, b) {
  if (a === b) return true;
  if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1)
    return false;
  if (a.length > b.length) return similar(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}
export function duplicate(d, r) {
  if (d.fingerprint && d.fingerprint === r.fingerprint)
    return "Same file fingerprint and page";
  if (!d.number || !d.vendor || !r.number || !r.vendor) return "";
  if (key(d) === key(r)) return "Same vendor and invoice number";
  if (d.gstin && d.gstin === r.gstin && tidy(d.number) === tidy(r.number))
    return "Same supplier GSTIN and invoice number";
  const a = company(d.vendor),
    b = company(r.vendor);
  if (!a || !b || !similar(a, b)) return "";
  if (tidy(d.number) === tidy(r.number))
    return "Similar vendor and same invoice number";
  if (
    d.issued &&
    d.issued === r.issued &&
    d.currency === r.currency &&
    cents(d.total) !== null &&
    cents(d.total) === cents(r.total) &&
    tidy(d.number).replace(/o/g, "0").replace(/[il]/g, "1") ===
      tidy(r.number).replace(/o/g, "0").replace(/[il]/g, "1")
  )
    return "Similar reference, matching date and total";
  return "";
}
export function assess(entry, queue, history) {
  if (entry.error) return { state: "Failed", issues: [["file", entry.error]] };
  if (entry.recorded) return { state: "Recorded", issues: [] };
  const { data: d, original: o } = entry;
  if (o.referenceOnly)
    return { state: "Reference", issues: [["file", "Supporting page"]] };
  const issues = check(d);
  if (o.block) issues.unshift(["document", o.block]);
  const prior = queue
    .slice(0, queue.indexOf(entry))
    .filter((x) => !x.error && !x.recorded && !x.original.referenceOnly);
  const candidates = [
    ...history,
    ...prior.map((x) => ({
      ...x.data,
      fingerprint: x.fingerprint,
      gstin: x.gstin,
      origin: x.file.name,
    })),
  ];
  for (const r of candidates) {
    const reason = duplicate(
      { ...d, fingerprint: entry.fingerprint, gstin: entry.gstin },
      r,
    );
    if (reason) {
      issues.unshift([
        "number",
        "Possible duplicate · " +
          reason +
          " · " +
          r.vendor +
          " / " +
          r.number +
          " · " +
          (r.currency || "USD") +
          " " +
          r.total +
          " · " +
          (r.origin ? "Earlier in queue: " + r.origin : "Recorded " + r.date),
      ]);
      return { state: "Duplicate", issues };
    }
  }
  return { state: issues.length ? "Needs review" : "Ready", issues };
}
export function sheetRows(entries, queue, history) {
  const rows = [
    [
      "Source",
      "Page",
      "Vendor",
      "Invoice",
      "Issued",
      "Due",
      "Currency",
      "Subtotal",
      "Tax",
      "Total",
      "Status",
      "Findings",
      "Warnings",
      "Corrections",
    ],
  ];
  for (const e of entries) {
    const d = e.data || {},
      { state, issues } = assess(e, queue, history);
    rows.push(
      [
        e.file.name,
        e.documentRead?.pages.join(", ") || e.result?.pageNumber || "",
        d.vendor,
        d.number,
        d.issued,
        d.due,
        d.currency,
        ...["subtotal", "tax", "total"].map((k) =>
          cents(d[k]) === null ? "" : Number(d[k]),
        ),
        state,
        issues.map((x) => x[1]).join(" / "),
        e.original?.warnings.join(" / "),
        e.audit.length,
      ].map((x) => x ?? ""),
    );
  }
  return rows;
}
export function csv(rows) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^[\s]*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n")
  );
}
export async function exportRows(rows, format) {
  if (format === "csv") {
    const url = URL.createObjectURL(
      new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "LedgerLens.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    const { default: write } = await import("write-excel-file");
    await write(
      rows.map((row, i) =>
        row.map((value) => ({
          value,
          type: typeof value === "number" ? Number : String,
          ...(i
            ? {}
            : {
                fontWeight: "bold",
                backgroundColor: "#122639",
                color: "#FFFFFF",
              }),
        })),
      ),
      {
        columns: rows[0].map((x, i) => ({
          width: [0, 2, 11, 12].includes(i) ? 35 : 17,
        })),
        fileName: "LedgerLens.xlsx",
      },
    );
  }
}
