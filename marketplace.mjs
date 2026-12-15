import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  await p.goto(process.argv[2] || "http://localhost:5173/");
  await p.waitForSelector("#entries tr");
  await p.selectOption("#samples", "marketplace.pdf");
  await p.waitForSelector("#f-total");
  for (const [page, total] of [
    ["2", "2360.00"],
    ["1", "118.00"],
  ]) {
    assert.equal(await p.inputValue("#pages"), page);
    assert.equal(await p.inputValue("#f-total"), total);
    await p.check("#confirm");
    assert(await p.isEnabled("#save"));
    if (page === "2") {
      await p.selectOption("#pages", "1");
      await p.waitForFunction(() => !document.querySelector("main").inert);
    }
  }
  await p.click("#map");
  await p.locator("pre").evaluate((el) => {
    const start = el.textContent.indexOf("Example Services");
    const r = new Range();
    r.setStart(el.firstChild, start);
    r.setEnd(el.firstChild, start + 16);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);
  });
  await p.waitForFunction(
    () => document.querySelector("#selection").value === "Example Services",
  );
  await p.click("#apply");
  assert.equal(await p.inputValue("#f-vendor"), "Example Services");
  assert(await p.isDisabled("#save"));
  console.log("Separate GST invoices, manual mapping, review reset passed");
} finally {
  await b.close();
}
