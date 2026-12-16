import { trainLayout } from "./templates.js";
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

function varying(count, id = "INV-100") {
  const net = 60 + 10 * (count - 2);
  return [
    first,
    ...Array(count - 2).fill(
      "Invoice #: INV-100\nDescription Qty Price Amount\nNotebook 1 $10.00 $10.00",
    ),
    last.replace("60.00", net + ".00").replace("63.00", net + 3 + ".00"),
  ].map(
    (text, i) =>
      text.replaceAll("INV-100", id).replace(/\nPage .+$/, "") +
      "\nPage " +
      (i + 1) +
      " of " +
      count,
  );
}
function learn(count) {
  const pages = Array.from({ length: count }, (_, i) => i + 1);
  const texts = varying(count);
  return teachDocument(
    texts,
    { groups: [pages], otherPages: [] },
    0,
    combinePages(texts, pages).reading.data,
  );
}
const three = learn(3);
for (const size of [2, 4, 5, 10, 40])
  test("three taught pages adapt to " + size, () => {
    const hit = matchDocument([three], varying(size, "INV-500"));
    assert.equal(hit.groups[0].pages.length, size);
    const d = hit.groups[0].reading.data;
    assert.equal(d.items.length, size);
    assert.equal(d.number, "INV-500");
    assert.equal(d.total, 63 + 10 * (size - 2) + ".00");
  });
test("shrink a longer layout, prefer explicit size if taught", () => {
  assert.equal(
    matchDocument([learn(5)], varying(3)).groups[0].reading.data.total,
    "73.00",
  );
  assert.equal(matchDocument([learn(5), three], varying(5)).groups.length, 1);
});
test("reject broken sequence, new invoice, credit, unsupported middle page and wrong final sum", () => {
  for (const replacement of [
    "Invoice #: FOREIGN\nDescription Qty Price Amount\nNotebook 1 $10.00 $10.00",
    "Credit Note",
    "Invoice #: INV-100\nDescription Qty Price Amount\nUnreadable",
  ]) {
    const v = varying(5);
    v[2] = replacement;
    assert.equal(matchDocument([three], v), null);
  }
  const v = varying(5);
  v[2] = v[2].replace("3 of 5", "4 of 5");
  assert.equal(matchDocument([three], v), null);
  const wrong = varying(5);
  wrong[4] = wrong[4].replace("93.00", "73.00");
  assert.equal(matchDocument([three], wrong), null);
});
test("keep separate fee and credit pages after inserted rows", () => {
  const extra = [
    first.split("Page 1")[0].replace("INV-100", "FEE-1") +
      "\nSubtotal $20.00\nTax $1.00\nTotal $21.00",
    "Credit Note\nRelated to FEE-1",
  ];
  const a = [...varying(3), ...extra],
    b = [...varying(5), ...extra];
  const tpl = teachDocument(
    a,
    { groups: [[1, 2, 3], [4]], otherPages: [5] },
    0,
    combinePages(a, [1, 2, 3]).reading.data,
  );
  const hit = matchDocument([tpl], b);
  assert.deepEqual(
    hit.groups.map((g) => g.pages),
    [[1, 2, 3, 4, 5], [6]],
  );
  assert.deepEqual(hit.otherPages, [7]);
  assert.match(hit.groups[1].reading.block, /credit/);
});

test("existing three-page templates and two taught lengths can match four pages", () => {
  const legacy = structuredClone(three);
  delete legacy.document.flexible;
  assert.ok(matchDocument([legacy], varying(4)));
  assert.ok(matchDocument([three, learn(5)], varying(4)));
});

function onePageTemplate() {
  const { text, reading } = combinePages(texts, [1, 2]);
  return trainLayout(text, reading, verified);
}
test("one-page template reads five pages, including new item names", () => {
  const pages = varying(5, "INV-900");
  pages[2] = pages[2].replace("Notebook", "Tax handbook");
  const match = matchDocument([onePageTemplate()], pages);
  assert.deepEqual(match.groups[0].pages, [1, 2, 3, 4, 5]);
  const d = match.groups[0].reading.data;
  assert.equal(d.items.length, 5);
  assert.equal(d.items[2][0], "Tax handbook");
  assert.equal(d.number, "INV-900");
  assert.equal(d.total, "93.00");
});
test("existing single-page layout works with repeated table headings and no IDs on continuations", () => {
  const tpl = onePageTemplate();
  delete tpl.headings;
  const pages = varying(5).map((p, i) =>
    i ? p.replace("Invoice #: INV-100\n", "") : p,
  );
  assert.equal(
    matchDocument([tpl], pages).groups[0].reading.data.items.length,
    5,
  );
});
test("single-page rule refuses a mixed bundle or inconsistent sequence", () => {
  const tpl = onePageTemplate();
  const pages = varying(5);
  for (const [i, from, to] of [
    [1, "INV-100", "OTHER-2"],
    [3, "4 of 5", "3 of 5"],
    [2, "Notebook", "Credit Note"],
    [1, "Qty Price", "Price Qty"],
    [4, "93.00", "98.00"],
    [2, "Notebook 1 $10.00 $10.00", ""],
    [1, "Notebook", "Total: $10.00\nNotebook"],
  ]) {
    const bad = [...pages];
    bad[i] = bad[i].replace(from, to);
    assert.equal(matchDocument([tpl], bad), null);
  }
  assert.equal(matchDocument([tpl], [...pages, ...pages]), null);
});
