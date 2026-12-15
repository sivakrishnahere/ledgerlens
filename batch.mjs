import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (err) => console.log(err));
  await p.goto(process.argv[2] || "http://localhost:5173/");
  await p.waitForSelector("#entries tr");
  const ready = () =>
    p.waitForFunction(() => !document.querySelector("main").inert, null, {
      timeout: 90000,
    });
  assert.equal(await p.locator("#entries tr").count(), 6);
  await p.selectOption("#filter", "Duplicate");
  assert.equal(await p.locator("#entries tr").count(), 1);
  await p.locator("#entries tr").first().click();
  assert.match(await p.innerText("#status"), /Similar vendor/);
  await p.click("#back");
  await p.setInputFiles("#file", [
    "public/atlas.pdf",
    "public/atlas-copy.pdf",
    "public/3.pdf",
    "public/scan.png",
  ]);
  await ready();
  assert.equal(await p.locator("#entries tr").count(), 4);
  await p.fill("#search", "Atlas");
  assert.equal(await p.locator("#entries tr").count(), 2);
  for (const kind of ["csv", "xlsx"]) {
    const event = p.waitForEvent("download");
    await p.selectOption("#export", kind);
    const f = await event,
      buf = readFileSync(await f.path());
    if (kind === "csv") {
      assert.match(buf.toString(), /Duplicate/);
      assert.equal(buf.toString().split("\r\n").length, 3);
    } else assert.equal(buf.subarray(0, 2).toString(), "PK");
    console.log(kind, buf.length);
  }
  await p.fill("#search", "");
  await p.locator("#entries tr").nth(3).click();
  await p.focus("#f-vendor");
  assert(await p.isVisible("#highlight"));
  await p.click("#enhance");
  await ready();
  assert.match(await p.innerText("#method"), /Enhanced OCR/);
  await p.selectOption("#choose", "2");
  await p.focus("#f-issued");
  assert(await p.isVisible("#highlight"));
  await p.fill("#f-issued", "2026-03-04");
  await p.fill("#reason", "Confirmed with supplier");
  await p.click("#back");
  await p.locator("#entries tr").nth(2).click();
  assert.equal(await p.inputValue("#f-issued"), "2026-03-04");
  await p.check("#confirm");
  await p.click("#save");
  await p.click("#history");
  assert.match(await p.innerText("pre"), /03\/04\/2026/);
  assert.match(await p.innerText("pre"), /Confirmed with supplier/);
  console.log("Batch, exports, source highlights, edits and audit passed");
} finally {
  await browser.close();
}
