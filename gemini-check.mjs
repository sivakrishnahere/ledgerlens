import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { serverFor } from "./gemini.mjs";
const example = {
  vendor: "New Vendor",
  number: "DEMO",
  issued: "",
  due: "",
  currency: "USD",
  subtotal: "",
  tax: "",
  total: "599.00",
  items: [],
};
let calls = 0,
  expected;
const server = serverFor("mock-secret", async (url, options) => {
  calls++;
  assert.equal(options.headers["x-goog-api-key"], "mock-secret");
  const request = JSON.parse(options.body);
  const part = request.contents[0].parts[1].inlineData;
  if (calls <= 2) assert.ok(part.data.startsWith("/9j/"));
  else {
    assert.equal(part.mimeType, "application/pdf");
    assert.deepEqual(Buffer.from(part.data, "base64"), expected);
    assert.ok(request.generationConfig.responseJsonSchema.properties.invoices);
  }
  const payload =
    calls === 6
      ? {
          invoices: [
            {
              ...example,
              vendor: "Oak Supply",
              number: "OAK-11",
              pages: [1, 2],
              issued: "2026-11-02",
              due: "2026-12-02",
              subtotal: "60.00",
              tax: "3.00",
              total: "63.00",
              items: [
                {
                  description: "Paper",
                  quantity: "2",
                  unitPrice: "10.00",
                  amount: "20.00",
                },
                {
                  description: "Lamp",
                  quantity: "1",
                  unitPrice: "40.00",
                  amount: "40.00",
                },
              ],
            },
          ],
          otherPages: [],
        }
      : calls <= 2
        ? example
        : calls === 3
          ? { invoices: [{ ...example, pages: [1] }], otherPages: [] }
          : {
              invoices: [
                {
                  ...example,
                  number: "A42",
                  pages: [1, 2],
                  subtotal: "60.00",
                  tax: "0.00",
                  total: "60.00",
                  items: ["20.00", "40.00"].map((amount, i) => ({
                    description: "Item " + i,
                    quantity: "1",
                    unitPrice: amount,
                    amount,
                  })),
                },
                { ...example, number: "B50", pages: [3], total: "20.00" },
              ],
              otherPages: calls === 5 ? [] : [4],
            };
  if (calls === 2) return new Response("", { status: 429 });
  return Response.json({
    candidates: [
      {
        finishReason: "STOP",
        content: { parts: [{ text: JSON.stringify(payload) }] },
      },
    ],
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port;
const b = await chromium.launch({ channel: "chrome" });
try {
  assert.equal((await fetch(url + "/.env")).status, 404);
  assert.equal(
    (await fetch(url + "/api/gemini", { method: "POST" })).status,
    403,
  );
  const p = await b.newPage();
  p.setDefaultTimeout(12000);
  p.on("pageerror", (err) => console.log(err.message));
  await p.goto(url);
  await p.locator("#entries tr").first().click();
  assert.equal(calls, 0);
  p.once("dialog", (d) => d.dismiss());
  await p.click("#gemini");
  assert.equal(calls, 0);
  await p.check("#confirm");
  p.once("dialog", (d) => d.accept());
  await p.click("#gemini");
  await p.waitForSelector("#changes input");
  assert.equal(calls, 1);
  assert.equal(await p.inputValue("#f-total"), "540.00");
  assert(await p.isDisabled("#acceptAI"));
  await p.check("#changes input[value=total]");
  await p.click("#acceptAI");
  assert.equal(await p.inputValue("#f-total"), "599.00");
  assert.equal(await p.inputValue("#f-vendor"), "Harbor Office Supply");
  assert(await p.isDisabled("#save"));
  assert.equal(await p.isChecked("#confirm"), false);
  assert.match(await p.innerText("#status"), /Hold/);
  p.once("dialog", (d) => d.accept());
  await p.click("#gemini");
  await p.waitForSelector("#message");
  assert.match(await p.innerText("#message"), /quota/);
  assert.equal(await p.inputValue("#f-total"), "599.00");
  assert(!(await p.content()).includes("mock-secret"));
  const upload = async (file) => {
    await p.setInputFiles("#file", "public/" + file);
    await p.waitForFunction(() => !document.querySelector("main").inert);
  };
  await p.reload();
  await p.waitForSelector("#entries tr");
  assert.equal(await p.inputValue("#reader"), "auto");
  p.once("dialog", (d) => d.dismiss());
  await upload("1.pdf");
  assert.equal(calls, 2);
  p.once("dialog", (d) => d.accept());
  expected = await readFile("public/4.pdf");
  await upload("4.pdf");
  assert.equal(calls, 3);
  assert.equal(await p.inputValue("#f-number"), "DEMO");
  assert.equal(await p.inputValue("#f-issued"), "2026-11-02");
  assert(await p.isVisible("#compareAI"));
  assert(await p.isDisabled("#save"));
  await p.click("#reset");
  assert.match(await p.innerText("#method"), /full PDF/);
  assert.equal(await p.inputValue("#f-number"), "DEMO");
  await p.selectOption("#reader", "local");
  await upload("6.pdf");
  assert.equal(calls, 3);
  const fixture = await b.newPage();
  await fixture.setContent(
    [
      "Invoice A42 Item 0 20.00",
      "Item 1 40.00 Total 60.00",
      "Invoice B50 Total 20.00",
      "Other supporting correspondence",
    ]
      .map(
        (t) =>
          '<section style="break-after:page">' +
          t +
          " Synthetic test document for LedgerLens</section>",
      )
      .join(""),
  );
  expected = await fixture.pdf();
  await fixture.close();
  await p.selectOption("#reader", "ai");
  const uploadBundle = async () => {
    p.once("dialog", async (d) => {
      assert.match(d.message(), /entire PDF.*4 pages/);
      await d.accept();
    });
    await p.setInputFiles("#file", {
      name: "bundle.pdf",
      mimeType: "application/pdf",
      buffer: expected,
    });
    await p.waitForFunction(() => !document.querySelector("main").inert);
  };
  await uploadBundle();
  assert.equal(calls, 4);
  assert.equal(await p.inputValue("#f-number"), "A42");
  assert.equal(await p.inputValue("#f-total"), "60.00");
  assert.match(await p.innerText("#status"), /Excluded pages 4/);
  await p.fill("#f-vendor", "Edited supplier");
  await p.selectOption("#pages", "2");
  await p.waitForFunction(() => !document.querySelector("main").inert);
  assert.equal(await p.inputValue("#f-vendor"), "Edited supplier");
  assert.equal(await p.inputValue("#f-total"), "60.00");
  assert.equal(calls, 4);
  await p.selectOption("#choose", {
    label: await p.locator("#choose option").last().innerText(),
  });
  assert.equal(await p.inputValue("#f-number"), "B50");
  assert.equal(await p.inputValue("#f-total"), "20.00");
  await uploadBundle();
  assert.equal(calls, 5);
  assert.match(await p.innerText("#status"), /Full PDF unverified/);
  const synthetic = await b.newPage();
  async function teachFile(ids, company = "River Supply", amount = "37.00") {
    await synthetic.setContent(
      ids
        .map(
          (id) =>
            '<section style="break-after: page">' +
            [
              "Vendor: " + company,
              "Ticket code: " + id,
              "Issue date: 2026-05-22",
              "Due date: 2026-06-23",
              "Currency: USD",
              "Description Qty Price Amount",
              "Desk lamp 1 $" + amount + " $" + amount,
              "Subtotal $" + amount,
              "Tax $0.00",
              "Total $" + amount,
            ].join("<br>") +
            "</section>",
        )
        .join(""),
    );
    await p.setInputFiles("#file", {
      name: "office.pdf",
      mimeType: "application/pdf",
      buffer: await synthetic.pdf(),
    });
    await p.waitForFunction(() => !document.querySelector("main").inert);
  }
  await p.selectOption("#reader", "local");
  await teachFile(["R-511"]);
  await p.fill("#f-number", "R-511");
  await p.click("#train");
  assert.match(await p.innerText("#trainingHint"), /confirmation/);
  await p.check("#confirm");
  p.once("dialog", (d) => d.accept());
  await p.click("#train");
  assert.match(await p.innerText("#trainingHint"), /Layout saved/);
  await p.reload();
  await p.waitForSelector("#entries tr");
  let prompts = 0;
  const decline = (d) => {
    prompts++;
    return d.dismiss();
  };
  p.on("dialog", decline);
  await teachFile(["R-512", "R-513"], "River Supply", "95.00");
  assert.equal(prompts, 0);
  assert.equal(await p.inputValue("#f-number"), "R-512");
  assert.equal(await p.inputValue("#f-total"), "95.00");
  assert.match(await p.innerText("#method"), /Saved layout/);
  assert.equal(await p.locator("#choose option").count(), 2);
  await p.selectOption("#choose", "1");
  assert.equal(await p.inputValue("#f-number"), "R-513");
  assert.equal(await p.isChecked("#confirm"), false);
  await teachFile(["R-514"], "Different Supply");
  assert.equal(prompts, 1);
  p.off("dialog", decline);
  await p.click("#layouts");
  p.once("dialog", (d) => d.accept());
  await p.click("#templates button");
  assert.match(await p.innerText("#layouts"), /0/);
  assert.equal(calls, 5);
  await p.click("#library form button");
  const spanning = async (id, price) => {
    const pages = [
      "Vendor: Oak Supply",
      "Invoice #: " + id,
      "Issue date: 2026-11-02",
      "Due date: 2026-12-02",
      "Currency: USD",
      "Description Qty Price Amount",
      "Paper 2 $10.00 $20.00",
      "Page 1 of 2",
    ];
    const end = [
      "Invoice #: " + id,
      "Description Qty Price Amount",
      "Lamp 1 $" + price + ".00 $" + price + ".00",
      "Subtotal $" + (20 + price) + ".00",
      "Tax $3.00",
      "Total $" + (23 + price) + ".00",
      "Page 2 of 2",
    ];
    await synthetic.setContent(
      '<section style="break-after:page">' +
        pages.join("<br>") +
        "</section>" +
        end.join("<br>"),
    );
    expected = await synthetic.pdf();
    await p.setInputFiles("#file", {
      name: "oak.pdf",
      mimeType: "application/pdf",
      buffer: expected,
    });
    await p.waitForFunction(() => !document.querySelector("main").inert);
  };
  p.once("dialog", (d) => d.accept());
  await spanning("OAK-11", 40);
  assert.equal(calls, 6);
  await p.check("#confirm");
  await p.click("#save");
  await p.selectOption("#pages", "2");
  await p.waitForFunction(() => !document.querySelector("main").inert);
  p.once("dialog", (d) => d.accept());
  await p.click("#train");
  assert.match(await p.innerText("#trainingHint"), /Layout saved/);
  await p.reload();
  await p.waitForSelector("#entries tr");
  p.on("dialog", decline);
  await spanning("OAK-12", 75);
  assert.equal(prompts, 1);
  assert.equal(calls, 6);
  assert.equal(await p.inputValue("#f-number"), "OAK-12");
  assert.equal(await p.inputValue("#f-total"), "98.00");
  assert.equal(await p.locator("#items input").count(), 8);
  assert.match(await p.innerText("#status"), /All 2 pages read locally/);
  assert.equal(await p.isChecked("#confirm"), false);
  await p.check("#confirm");
  assert(await p.isEnabled("#save"));
  await spanning("OAK-11", 40);
  assert.match(await p.innerText("#status"), /duplicate/i);
  assert.equal(calls, 6);
  await p.click("#layouts");
  p.off("dialog", decline);
  p.once("dialog", (d) => d.accept());
  await p.click("#templates button");
  await p.click("#library form button");
  await p.selectOption("#reader", "local");
  await spanning("OAK-13", 99);
  await p.click("#groupPages");
  await p.locator("#assignPages select").last().selectOption("1");
  await p.click("#applyGroup");
  await p.waitForFunction(() => !document.querySelector("main").inert);
  assert.equal(await p.inputValue("#f-total"), "122.00");
  await p.check("#confirm");
  p.once("dialog", (d) => d.accept());
  await p.click("#train");
  assert.match(await p.innerText("#trainingHint"), /Layout saved/);
  await spanning("OAK-14", 80);
  assert.equal(await p.inputValue("#f-total"), "103.00");
  assert.match(await p.innerText("#method"), /Saved layout/);
  assert.equal(calls, 6);
  const flexible = async (count, id) => {
    const sections = Array.from({ length: count }, (_, i) => [
      ...(i === 0
        ? [
            "Vendor: Field Supply",
            "Issue date: 2026-11-02",
            "Due date: 2026-12-02",
            "Currency: USD",
          ]
        : []),
      "Invoice #: " + id,
      "Description Qty Price Amount",
      "Box " + (i + 1) + " 1 $10.00 $10.00",
      ...(i === count - 1
        ? [
            "Subtotal $" + count * 10 + ".00",
            "Tax $2.00",
            "Total $" + (count * 10 + 2) + ".00",
          ]
        : []),
      "Page " + (i + 1) + " of " + count,
    ]);
    await synthetic.setContent(
      sections
        .map(
          (lines) =>
            '<section style="break-after:page">' +
            lines.join("<br>") +
            "</section>",
        )
        .join(""),
    );
    await p.setInputFiles("#file", {
      name: "flex.pdf",
      mimeType: "application/pdf",
      buffer: await synthetic.pdf(),
    });
    await p.waitForFunction(() => !document.querySelector("main").inert);
  };
  await flexible(3, "FIELD-1");
  await p.click("#groupPages");
  for (const el of await p.locator("#assignPages select").all())
    await el.selectOption("1");
  await p.click("#applyGroup");
  await p.waitForFunction(() => !document.querySelector("main").inert);
  await p.check("#confirm");
  p.once("dialog", (d) => d.accept());
  await p.click("#train");
  assert.match(await p.innerText("#trainingHint"), /Layout saved/);
  await p.reload();
  await p.waitForSelector("#entries tr");
  assert.equal(await p.inputValue("#reader"), "auto");
  const prior = prompts;
  p.on("dialog", decline);
  await flexible(5, "FIELD-2");
  assert.equal(prompts, prior);
  assert.equal(calls, 6);
  assert.match(await p.innerText("#status"), /All 5 pages read locally/);
  assert.equal(await p.inputValue("#f-number"), "FIELD-2");
  assert.equal(await p.inputValue("#f-total"), "52.00");
  assert.equal(await p.locator("#items input").count(), 20);
  assert.equal(await p.isChecked("#confirm"), false);
  console.log(
    "Taught 3 pages and read all 5 pages after reload with zero Gemini prompts or calls",
  );
  // Clear all learned multi-page groups so only a one-page sample can match.
  p.off("dialog", decline);
  await p.click("#layouts");
  while (await p.locator("#templates button").count()) {
    p.once("dialog", (d) => d.accept());
    await p.locator("#templates button").first().click();
  }
  await p.click("#library form button");
  await p.selectOption("#reader", "local");
  await flexible(1, "SINGLE-1");
  await p.check("#confirm");
  p.once("dialog", (d) => d.accept());
  await p.click("#train");
  assert.match(await p.innerText("#trainingHint"), /Layout saved/);
  await p.reload();
  await p.waitForSelector("#entries tr");
  assert.equal(await p.inputValue("#reader"), "auto");
  p.on("dialog", decline);
  await flexible(5, "SINGLE-5");
  assert.equal(prompts, prior);
  assert.equal(calls, 6);
  assert.match(
    await p.innerText("#status"),
    /single-page layout across 5 pages/,
  );
  assert.equal(await p.inputValue("#f-number"), "SINGLE-5");
  assert.equal(await p.inputValue("#f-total"), "52.00");
  assert.equal(await p.locator("#items input").count(), 20);
  assert.equal(await p.locator("#choose option").count(), 1);
  assert.equal(await p.isChecked("#confirm"), false);
  await p.selectOption("#pages", "5");
  await p.waitForFunction(() => !document.querySelector("main").inert);
  assert.equal(await p.inputValue("#f-total"), "52.00");
  assert.equal(calls, 6);
  console.log(
    "One page taught, five read locally after reload without Gemini prompts or calls",
  );
  console.log("Local-only grouping, teaching and re-use passed");
  console.log(
    "Trained from recorded Gemini review while previewing page 2. Changed two-page invoice read locally with fresh rows and totals. Duplicate held.",
  );
  console.log(
    "Verified training, persistence, fresh values across two pages, zero API calls on match, different supplier fallback and deletion",
  );
  console.log(
    "Full PDF sent once, page groups, retained edits, separate invoices and incomplete coverage rejection passed",
  );
  console.log(
    "AI-first, decline, missing field fallback and local-only checks passed",
  );
  console.log(
    "Passed: no automatic requests, cancel, one-page request, selective apply, math hold, quota handling, server-only key",
  );
} finally {
  await b.close();
  server.close();
}
