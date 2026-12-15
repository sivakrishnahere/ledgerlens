import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  await p.goto(process.argv[2] || "http://127.0.0.1:4186/");
  await p.waitForSelector("#entries tr");
  await p.selectOption("#samples", "retail.pdf");
  await p.waitForSelector("#f-total");
  console.log(await p.innerText("#status"));
  for (const [k, v] of Object.entries({
    issued: "2026-11-19",
    vendor: "LAKE STREET APPAREL",
    number: "POS-1048",
    subtotal: "1000.00",
    tax: "180.00",
    total: "1180.00",
  }))
    assert.equal(await p.inputValue("#f-" + k), v);
  assert(await p.isDisabled("#save"));
  await p.check("#confirm");
  assert(await p.isEnabled("#save"));
  await p.fill("#f-total", "1280");
  assert(await p.isDisabled("#save"));
  console.log("Retail browser checks passed");
} finally {
  await b.close();
}
