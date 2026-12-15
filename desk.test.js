import { test } from "node:test";
import assert from "node:assert/strict";
import { assess, csv, duplicate, sheetRows } from "./desk.js";
import { extract } from "./logic.js";
const d = {
  vendor: "Orion Pvt Ltd",
  number: "INV-10420",
  currency: "USD",
  total: "20.00",
  issued: "2026-03-17",
  due: "2026-04-01",
  subtotal: "20.00",
  tax: "0",
  items: [["Goods", "1", "20.00", "20.00"]],
};
for (const [description, patch, match] of [
  ["abbreviation", { vendor: "Orion Private Limited" }, true],
  ["other company", { vendor: "Other Inc" }, false],
  ["OCR substitution", { number: "INV-I042O" }, true],
  [
    "different total and similar reference",
    { number: "INV-I042O", total: "250" },
    false,
  ],
  ["changed total and same reference", { total: "250" }, true],
  ["same file on same page", { fingerprint: "ABC", number: "OTHER" }, true],
  ["matching GSTIN", { vendor: "Different Name", gstin: "XYZ" }, true],
  ["other invoice", { number: "INV-10421" }, false],
])
  test(description, () =>
    assert.equal(
      !!duplicate(
        { ...d, fingerprint: "ABC", gstin: "XYZ" },
        { ...d, ...patch },
      ),
      match,
    ),
  );
test("only later queue item is blocked", () => {
  const entry = () => ({
    data: d,
    original: { warnings: [] },
    audit: [],
    file: { name: "test.pdf" },
  });
  const q = [entry(), entry()];
  assert.equal(assess(q[0], q, []).state, "Ready");
  assert.equal(assess(q[1], q, []).state, "Duplicate");
  assert.equal(sheetRows(q, q, [])[2][10], "Duplicate");
});
test("CSV escapes quotes and guards spreadsheet formulas", () =>
  assert.ok(csv([["=1+1", 'a"b']]).includes('"\'=1+1","a""b"')));
test("alternate vendor and date labels", () => {
  const { data } = extract(
    "Billed by: Supplier One\nIssued on: 2026/03/02\nPay by: 2026/04/12\nInvoice total: USD 12.00",
  );
  assert.equal(data.vendor, "Supplier One");
  assert.equal(data.issued, "2026-03-02");
  assert.equal(data.total, "12.00");
});
