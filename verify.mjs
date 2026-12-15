import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  await p.goto(process.argv[2] || "http://localhost:5173/");
  await p.locator("#entries tr").first().click();
  await p.waitForSelector("canvas");
  const status = () => p.innerText("#status");
  const values = () =>
    p
      .locator("#fields input,#items input,#amounts input")
      .evaluateAll((els) => els.map((e) => e.value));
  async function upload(name) {
    await p.setInputFiles("#file", "public/" + name);
    await p.waitForFunction(() => !document.querySelector("main").inert, null, {
      timeout: 90000,
    });
    console.log(name, await p.textContent("#message"), await status());
  }
  const expected = [
    "Harbor Office Supply",
    "HOS-2041",
    "2026-11-02",
    "2026-12-02",
    "USD",
    "Copy paper",
    "12",
    "25.00",
    "300.00",
    "Toner cartridge",
    "2",
    "85.00",
    "170.00",
    "File folders",
    "5",
    "6.00",
    "30.00",
    "500.00",
    "40.00",
    "540.00",
  ];
  assert.deepEqual(await values(), expected);
  await p.click("#ocr");
  await p.waitForFunction(() => !document.querySelector("main").inert, null, {
    timeout: 90000,
  });
  assert.deepEqual(await values(), expected);
  assert.match(await p.innerText("#method"), /OCR checked/);
  assert(await p.isDisabled("#save"));
  await p.check("#confirm");
  await p.click("#save");
  await p.reload();
  await p.locator("#entries tr").first().click();
  await p.waitForSelector("canvas");
  assert.match(await status(), /duplicate/);
  for (const filename of ["scan.png", "scanned.pdf"]) {
    await upload(filename);
    console.log(await values());
    assert.deepEqual(await values(), expected);
    assert.match(await status(), /duplicate/);
  }
  for (const [file, reason] of Object.entries({
    "2.pdf": /tax against total/,
    "3.pdf": /issue date/,
    "4.pdf": /Missing invoice number/,
    "5.pdf": /490.00/,
    "6.pdf": /precedes/,
    "faint.jpg": /No line items/,
  })) {
    await upload(file);
    assert.match(await status(), reason);
    await p.check("#confirm");
    assert(await p.isDisabled("#save"));
  }
  await upload("services.pdf");
  console.log(await values());
  assert.equal(await p.inputValue("#f-total"), "1200.00");
  await upload("7.pdf");
  assert.equal(await p.locator("#pages option").count(), 2);
  await p.selectOption("#pages", "2");
  await p.waitForFunction(() => !document.querySelector("main").inert);
  assert(await p.isDisabled("#save"));
  await p.click("#back");
  p.once("dialog", (d) => d.accept());
  await p.click("#clear");
  await upload("3.pdf");
  await p.fill("#f-issued", "2026-03-04");
  assert(await p.isDisabled("#save"));
  await p.check("#confirm");
  assert(await p.isEnabled("#save"));
  const event = p.waitForEvent("download");
  await p.click("#download");
  const json = JSON.parse(readFileSync(await (await event).path()));
  assert.equal(json.original.issued, "03/04/2026");
  assert.equal(json.invoice.issued, "2026-03-04");
  assert.equal(json.status, "draft");
  await p.fill("#f-total", "999");
  assert(await p.isDisabled("#save"));
  assert(!(await p.isChecked("#confirm")));
  console.log("Browser checks passed");
} finally {
  await browser.close();
}
