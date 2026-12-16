import test from "node:test";
import assert from "node:assert/strict";
import { extract, check } from "./logic.js";
import { compareReadings } from "./compare.js";
const sample = [
  "Tax Invoice",
  "Invoice Number: TEST-42",
  "Invoice Date: 20 Jan 2025",
  "Qty Gross Amount Discount CGST IGST Cess Total Amount",
  "Charges Amount UGST",
  "Blue Shirt",
  "HSN: 1234, 18% IGST",
  "1 Rs 118.00 Rs 0.00 Rs 0.00 Rs 100.00 Rs 18.00 Rs 118.00",
  "TOTAL Rs 118.00 Rs 0.00 Rs 0.00 Rs 100.00 Rs 18.00 Rs 118.00",
  "Demo Apparel",
  "Authorized Signatory",
].join("\n");
const { data: local, block } = extract(sample);
test("GST table with HSN and separate row of amounts", () => {
  assert.equal(block, undefined);
  assert.deepEqual(check(local), []);
  assert.equal(local.issued, "2025-01-20");
  assert.equal(local.vendor, "Demo Apparel");
  assert.deepEqual(local.items, [["Blue Shirt", "1", "100.00", "100.00"]]);
  assert.equal(local.tax, "18.00");
});
test("partial AI result keeps original amounts and incomplete replacement rows out", () => {
  const r = compareReadings(local, {
    vendor: "Other supplier",
    total: "",
    items: [["Blue Shirt", "", "100.00", "100.00"]],
  });
  assert.deepEqual(r.conflicts, ["vendor"]);
  assert.deepEqual(r.data, { ...local, vendor: "Other supplier" });
  assert.ok(r.fallback.includes("items"));
});
test("inconsistent AI total preserves balanced local reading", () => {
  const r = compareReadings(local, { total: "1180.00" });
  assert.equal(r.retained, true);
  assert.deepEqual(r.conflicts, ["total"]);
  assert.deepEqual(r.data, local);
});
test("AI supplies missing invoice ID", () => {
  const r = compareReadings({ ...local, number: "" }, { number: "TEST-42" });
  assert.deepEqual(r.used, ["number"]);
  assert.deepEqual(r.data, local);
});
import { parseResponse } from "./gemini.mjs";
test("whole invoice cannot inherit first page totals or rows", () => {
  const r = compareReadings(
    local,
    { ...local, items: [], subtotal: "", tax: "", total: "" },
    true,
  );
  assert.equal(r.data.total, "");
  assert.deepEqual(r.data.items, []);
  assert.ok(check(r.data).length);
});
for (const pages of [[1, 1], [1, 3], [1], [1, 2.5], []]) {
  test("reject invalid page assignment " + JSON.stringify(pages), () => {
    const text = JSON.stringify({
      invoices: [{ ...local, items: [], pages }],
      otherPages: [],
    });
    assert.throws(() =>
      parseResponse(
        {
          candidates: [
            { finishReason: "STOP", content: { parts: [{ text }] } },
          ],
        },
        2,
      ),
    );
  });
}
