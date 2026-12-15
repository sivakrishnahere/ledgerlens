import { test } from "node:test";
import assert from "node:assert/strict";
import { predict } from "./adaptive.js";
import { extract, check } from "./logic.js";
const receipt = [
  "FIELD APPAREL",
  "Retail receipt",
  "Cash memo no: XY-21",
  "Date of sale: 19-11-2026",
  "Currency: INR",
  "Item Qty MRP Disc Amt",
  "Skirt 2 600.00 200.00 1000.00",
  "Hat 1 180.00 0.00 180.00",
  "Prices inclusive of GST",
  "CGST 9%: 90.00",
  "SGST 9%: 90.00",
  "Net bill value: INR 1180.00",
].join("\n");
test("discounted retail prices include GST once", () => {
  const { data } = extract(receipt);
  assert.deepEqual(check(data), []);
  assert.equal(data.issued, "2026-11-19");
  assert.equal(data.vendor, "FIELD APPAREL");
  assert.equal(data.number, "XY-21");
  assert.equal(data.tax, "180.00");
  assert.equal(data.subtotal, "1000.00");
  assert.equal(data.total, "1180.00");
  assert.deepEqual(data.items[0], ["Skirt", "2", "500.00", "1000.00"]);
});
test("unseen spelling variation", () =>
  assert.equal(predict("net payable amt"), "total"));
test("exclude customer and order information", () => {
  for (const label of [
    "Order number",
    "Card number",
    "Total savings",
    "Payment ID",
    "Original invoice no",
    "Customer name",
  ])
    assert.equal(predict(label), null);
});
test("no implicit zero GST", () =>
  assert.ok(check(extract(receipt.replace("SGST 9%: 90.00", "")).data).length));
test("conflicting tax split", () =>
  assert.ok(extract(receipt + "\nTotal tax: 15.00").block));
test("unclear date remains held", () =>
  assert.ok(
    check(extract(receipt.replace("19-11", "04-05")).data).some(
      ([k]) => k === "issued",
    ),
  ));
test("wrong total remains held", () =>
  assert.ok(check(extract(receipt.replace("1180.00", "1190.00")).data).length));
