import test from "node:test";
import assert from "node:assert/strict";
import { extract, check, key, cents } from "./logic.js";
const text = [
  "Vendor: Delta Ltd",
  "Invoice #: AB-90",
  "Issue date: 2026-11-02",
  "Due date: 2026-12-02",
  "Currency: USD",
  "Paper 3 $0.10 $0.30",
  "Subtotal $0.30",
  "Tax $0.02",
  "Total $0.32",
].join("\n");
const base = extract(text).data;
test("exact cents", () => {
  assert.equal(cents("0.10"), 10);
  assert.deepEqual(check(base), []);
});
test("duplicate ignores punctuation and changed amount", () =>
  assert.match(
    check({ ...base, number: "ab90" }, [
      { key: key(base), total: "5.00", date: "today" },
    ])[0][1],
    /duplicate/,
  ));
test("same ID from a different vendor", () =>
  assert.deepEqual(
    check({ ...base, vendor: "Other" }, [{ key: key(base) }]),
    [],
  ));
for (const [k, v] of Object.entries({
  issued: "2026-02-30",
  due: "2026-01-01",
  tax: "",
  currency: "GBP",
  number: "",
  items: [],
  total: "0.31",
  subtotal: "0.300",
  vendor: "--",
})) {
  test("hold invalid " + k, () =>
    assert.ok(check({ ...base, [k]: v }).some(([field]) => field === k)),
  );
}
test("line multiplication matters even if the total matches", () =>
  assert.equal(
    check(extract(text.replace("Paper 3", "Paper 4")).data)[0][0],
    "items",
  ));
test("conflicting totals", () =>
  assert.ok(extract(text + "\nTotal 99").warnings.length));
test("no assumed tax", () => assert.equal(extract("Total 1").data.tax, ""));
test("thousands", () =>
  assert.equal(extract("Amount due: $1,234.50").data.total, "1234.50"));
const gstText = [
  "Tax Invoice",
  "Sold By: Example Goods ,",
  "Invoice Number # DEMO-1",
  "Invoice Date: 17-03-2026",
  "Product Title Qty Gross Discounts Taxable SGST CGST ₹ Total ₹",
  "Notebook 2 256.00 -20.00 200.00 18.00 18.00 236.00",
  "Total 2 256.00 -20.00 200.00 18.00 18.00 236.00",
  "Grand Total ₹ 236.00",
].join("\n");
test("GST taxable prices, discount, split taxes and date", () => {
  const { data } = extract(gstText);
  assert.deepEqual(data.items, [["Notebook", "2", "100.00", "200.00"]]);
  assert.equal(data.tax, "36.00");
  assert.equal(data.issued, "2026-03-17");
  assert.equal(data.currency, "INR");
  assert.deepEqual(check(data), []);
});
test("GST printed total mismatch is held", () => {
  assert.ok(
    check(
      extract(gstText.replace("Grand Total ₹ 236", "Grand Total ₹ 246")).data,
    ).some(([k]) => k === "total"),
  );
});
test("GST remains identifiable when OCR corrupts the currency symbol", () => {
  const { data, warnings } = extract(gstText.replaceAll("₹", "¥"));
  assert.equal(data.currency, "INR");
  assert.equal(data.tax, "36.00");
  assert.equal(data.total, "236.00");
  assert.equal(data.items.length, 1);
  assert.ok(warnings.some((w) => w.includes("inferred")));
});
test("summary rows are never extra purchases", () => {
  const { data } = extract("Lamp 1 100.00 100.00\nTotal 1 100.00 100.00");
  assert.equal(data.items.length, 1);
});
