import test from "node:test";
import assert from "node:assert/strict";
import { extract, check } from "./logic.js";
const example = [
  "Tax Invoice/Bill of Supply/Cash Memo",
  "Sold By : Billing Address :",
  "GST Registration No: XYZ",
  "Order Number: ORDER888 Invoice Number : TEST-278",
  "Invoice Date : 05.12.2026",
  "Description Unit Price Discount Qty",
  "No Amount Rate Type Amount Amount",
  "1 Desk lamp",
  "Blue ₹1,000.00 ₹0.00 2 ₹2,000.00 9% CGST ₹180.00 ₹2,360.00",
  "9% SGST ₹180.00",
  "Shipping Charges ₹10.00 -₹10.00 ₹0.00 9% CGST ₹0.00 ₹0.00",
  "9% SGST ₹0.00",
  "TOTAL: ₹360.00 ₹2,360.00",
  "For Demo Traders:",
].join("\n");
test("wrapped descriptions, seller signature, separate taxes, zero-cost shipping", () => {
  const { data, block } = extract(example);
  assert.equal(block, undefined);
  assert.equal(data.vendor, "Demo Traders");
  assert.equal(data.number, "TEST-278");
  assert.equal(data.issued, "2026-12-05");
  assert.deepEqual(data.items, [
    ["Desk lamp Blue", "2", "1000.00", "2000.00"],
    ["Shipping Charges", "1", "0.00", "0.00"],
  ]);
  assert.equal(data.tax, "360.00");
  assert.deepEqual(check(data), []);
});
test("missing tax component blocks review", () =>
  assert.ok(extract(example.replace("9% SGST ₹180.00", "")).block));
test("single GST fee", () => {
  const { data, block } = extract(
    "Tax Invoice\nInvoice Number: F999\nInvoice Date: 01.10.2026\nFor Traders:\nDescription Unit Price Qty Net Amount Tax Type\n1 Handling ₹100.00 ₹100.00 18% IGST ₹18.00 ₹118.00\nTOTAL: ₹18.00 ₹118.00",
  );
  assert.equal(block, undefined);
  assert.deepEqual(check(data), []);
});
for (const [iso, sign] of [
  ["EUR", "€"],
  ["GBP", "£"],
  ["INR", "₹"],
  ["CAD", "CAD "],
  ["AUD", "AUD "],
  ["USD", "$"],
]) {
  test("rate before quantity, combined headings and " + iso, () => {
    const { data } = extract(
      [
        "Merchant: Example Store",
        "Account: 77 Invoice Ref: ID-987",
        "Bill Date: 19 May 2026",
        "Pay before: June 20, 2026",
        "Currency: " + iso,
        "Description Rate Quantity Amount",
        "Box " + sign + "10.00 2 " + sign + "20.00",
        "Net amount: " + sign + "20.00",
        "VAT: " + sign + "2.00",
        "Amount payable: " + sign + "22.00",
      ].join("\n"),
    );
    assert.equal(data.currency, iso);
    assert.deepEqual(data.items, [["Box", "2", "10.00", "20.00"]]);
    assert.deepEqual(check(data), []);
  });
}
test("marketplace unit and price split across header lines", () => {
  const { data, block } = extract(
    example.replace(
      "Description Unit Price Discount Qty\nNo Amount",
      "Sl. Unit Net Tax Tax Tax Total\nDescription Discount Qty\nNo Price Amount",
    ),
  );
  assert.equal(block, undefined);
  assert.deepEqual(data.items, extract(example).data.items);
  assert.deepEqual(check(data), []);
});
