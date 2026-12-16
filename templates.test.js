import test from "node:test";
import assert from "node:assert/strict";
import { extract } from "./logic.js";
import { trainLayout, matchLayout } from "./templates.js";
const invoice = (id = "AA-700", amount = "120.00") =>
  [
    "Vendor: Delta Ltd",
    "Ticket code: " + id,
    "Issue date: 2026-05-22",
    "Due date: 2026-06-23",
    "Currency: USD",
    "Description Qty Price Amount",
    "Desk lamp 1 $" + amount + " $" + amount,
    "Subtotal $" + amount,
    "Tax $0.00",
    "Total $" + amount,
  ].join("\n");
const original = extract(invoice());
const verified = { ...original.data, number: "AA-700" };
const t = trainLayout(invoice(), original, verified);
const read = (text) => matchLayout([t], text, extract(text));
test("learn a custom label, never copy old numbers, amounts or items", () => {
  assert.equal(t.rules.number, "ticket code: ");
  assert.doesNotMatch(JSON.stringify(t), /AA-700|120\.00|Desk lamp|2026/);
  const result = read(invoice("AA-999", "177.55").replace("Desk lamp", "Chair"))
    .reading.data;
  assert.equal(result.number, "AA-999");
  assert.equal(result.total, "177.55");
  assert.equal(result.items[0][0], "Chair");
});
test("reject changed seller, missing heading and invalid math", () => {
  for (const text of [
    invoice().replace("Delta", "Beta"),
    invoice().replace("Ticket code", "Ticket ID"),
    invoice().replace("Total $120", "Total $145"),
    invoice().replace("Qty Price", "Price Qty"),
    invoice() + "\nTicket code: ABC",
  ]) {
    assert.equal(read(text), null);
  }
});
test("reject unrepeatable verified changes", () => {
  assert.throws(() =>
    trainLayout(invoice(), original, { ...verified, number: "WRONG" }),
  );
  assert.throws(() =>
    trainLayout(invoice(), original, {
      ...verified,
      items: [["Chair", "1", "120.00", "120.00"]],
    }),
  );
});
test("ambiguous matches and blocked documents never bypass review", () => {
  assert.equal(matchLayout([t, t], invoice(), original), null);
  assert.equal(
    matchLayout([t], invoice(), { ...original, block: "Check credit" }),
    null,
  );
});
