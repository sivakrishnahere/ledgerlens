import test from "node:test";
import assert from "node:assert/strict";
import {
  combinePages,
  teachDocument,
  matchDocument,
} from "./document-layout.js";
const first =
  "Vendor: Delta Ltd\nInvoice #: INV-100\nIssue date: 2026-11-02\nDue date: 2026-12-02\nCurrency: USD\nDescription Qty Price Amount\nPaper 2 $10.00 $20.00\nPage 1 of 2";
const last =
  "Invoice #: INV-100\nDescription Qty Price Amount\nLamp 1 $40.00 $40.00\nSubtotal $60.00\nTax $3.00\nTotal $63.00\nPage 2 of 2";
const texts = [first, last],
  plan = { groups: [[1, 2]], otherPages: [] };
const verified = {
  vendor: "Delta Ltd",
  number: "INV-100",
  issued: "2026-11-02",
  due: "2026-12-02",
  currency: "USD",
  items: [
    ["Paper", "2", "10.00", "20.00"],
    ["Lamp", "1", "40.00", "40.00"],
  ],
  subtotal: "60.00",
  tax: "3.00",
  total: "63.00",
};
const t = teachDocument(texts, plan, 0, verified);
test("use both pages and extract changed rows, numbers and totals", () => {
  const pages = texts.map((x) =>
    x
      .replaceAll("INV-100", "INV-200")
      .replace("Lamp 1 $40.00 $40.00", "Binder 2 $25.00 $50.00")
      .replace("60.00", "70.00")
      .replace("63.00", "73.00"),
  );
  const d = matchDocument([t], pages).groups[0].reading.data;
  assert.equal(d.total, "73.00");
  assert.equal(d.number, "INV-200");
  assert.deepEqual(d.items[1], ["Binder", "2", "25.00", "50.00"]);
  assert.doesNotMatch(JSON.stringify(t), /INV-100|Paper|Lamp|63.00/);
});
test("missing pages, cross-invoice headers, extra pages, bad arithmetic all miss", () => {
  for (const p of [
    [first],
    [first, last.replace("INV-100", "INV-444")],
    [first, last, last],
    [first, last.replace("63.00", "60.00")],
    [last, first],
    [first, ""],
  ])
    assert.equal(matchDocument([t], p), null);
});
test("teaching rejects changes in verified rows even when grand total balances", () => {
  assert.throws(
    () =>
      teachDocument(texts, plan, 0, {
        ...verified,
        items: [["Paper", "1", "20.00", "20.00"], verified.items[1]],
      }),
    /row 1/,
  );
});
test("identical purchases on consecutive pages are preserved", () => {
  const rows = combinePages(
    [first, last.replace("Lamp 1 $40.00 $40.00", "Paper 2 $10.00 $20.00")],
    [1, 2],
  ).reading.data.items;
  assert.equal(rows.length, 2);
});
test("separate invoice and supporting note kept apart, related credit holds", () => {
  const bundle = [
    ...texts,
    "Credit Note\nRelated to INV-100",
    first.split("Page 1")[0].replace("INV-100", "FEE-500") +
      "\nSubtotal $20.00\nTax $1.00\nTotal $21.00",
  ];
  const tpl = teachDocument(
    bundle,
    { groups: [[1, 2], [4]], otherPages: [3] },
    0,
    verified,
  );
  const hit = matchDocument([tpl], bundle);
  assert.equal(hit.groups.length, 2);
  assert.match(hit.groups[0].reading.block, /credit/);
  assert.equal(hit.groups[1].reading.data.total, "21.00");
});
