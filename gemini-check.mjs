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
let calls = 0;
const server = serverFor("mock-secret", async (url, options) => {
  calls++;
  assert.equal(options.headers["x-goog-api-key"], "mock-secret");
  assert.ok(
    JSON.parse(options.body).contents[0].parts[1].inlineData.data.startsWith(
      "/9j/",
    ),
  );
  if (calls > 1) return new Response("", { status: 429 });
  return Response.json({
    candidates: [
      {
        finishReason: "STOP",
        content: { parts: [{ text: JSON.stringify(example) }] },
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
  console.log(
    "Passed: no automatic requests, cancel, one-page request, selective apply, math hold, quota handling, server-only key",
  );
} finally {
  await b.close();
  server.close();
}
