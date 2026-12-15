import { classify } from "./gst.js";
import { read } from "./read.js";
import { labels, columns, extract, key, check } from "./logic.js";
const $ = (id) => document.getElementById(id);
const node = (tag, text = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
let file,
  result,
  original,
  data,
  scale = 100,
  recorded = false;
function records() {
  try {
    return JSON.parse(localStorage.getItem("ledgerlens-v1") || "[]");
  } catch {
    notify("Local history unavailable. Do not rely on duplicate checks.");
    return [];
  }
}
function notify(s = "") {
  $("message").hidden = !s;
  $("message").textContent = s;
}
function zoom(n) {
  scale = Math.min(250, Math.max(50, n));
  $("scale").textContent = scale + "%";
  result.canvas.style.width = scale + "%";
}
$("minus").onclick = () => zoom(scale - 25);
$("plus").onclick = () => zoom(scale + 25);
function show(title, text) {
  document.querySelector("h2").textContent = title;
  document.querySelector("pre").textContent = text;
  document.querySelector("dialog").showModal();
}
$("history").onclick = () =>
  show(
    "Local review history",
    records()
      .map(
        (r) =>
          r.date +
          "   " +
          r.vendor +
          "   " +
          r.number +
          "   " +
          (r.currency === "INR" ? "₹" : "$") +
          r.total,
      )
      .join("\n") || "No reviews recorded in this browser.",
  );
$("raw").onclick = () =>
  show(
    "Source text",
    result.comparison
      ? "PDF text (used for fields)\n" +
          result.text +
          "\n\nOCR comparison\n" +
          result.comparison
      : result.text || "No readable text",
  );
$("upload").onclick = () => $("file").click();
$("file").onchange = (e) => {
  const f = e.target.files[0];
  if (f) load(f);
  e.target.value = "";
};
$("samples").onchange = (e) => {
  const name = e.target.value;
  e.target.value = "";
  if (name) load(name);
};
$("ocr").onclick = () => load(file, true, result.pageNumber);
$("pages").onchange = () => {
  const n = Number($("pages").value);
  $("pages").value = result.pageNumber;
  load(file, false, n);
};
async function load(input, force = false, selected = 0) {
  if (
    data &&
    !recorded &&
    JSON.stringify(data) !== JSON.stringify(original.data) &&
    !window.confirm("Discard unsaved edits?")
  )
    return;
  document.querySelector("main").inert = true;
  $("pager").hidden = true;
  $("review").hidden = true;
  $("paper").textContent = force ? "Running OCR…" : "Reading document…";
  $("filename").textContent = "Source document";
  notify();
  try {
    const sample = typeof input === "string";
    file = sample
      ? new File([await (await fetch("./" + input)).blob()], input)
      : input;
    result = await read(file, force, selected);
    $("pages").replaceChildren(
      ...result.pages.map(
        (p, i) =>
          new Option(
            i +
              1 +
              " / " +
              result.pages.length +
              " · " +
              p.kind +
              " " +
              p.total,
            i + 1,
          ),
      ),
    );
    $("pages").value = result.pageNumber;
    $("pager").hidden = result.pages.length < 2;
    $("paper").scrollTop = 0;
    original = extract(result.text);
    const embedded = result.pages[result.pageNumber - 1]?.raw;
    if (force && embedded?.trim().length >= 35) {
      const pdf = extract(embedded);
      if (
        check(pdf.data).length === 0 ||
        check(pdf.data).length < check(original.data).length
      ) {
        const different =
          JSON.stringify(pdf.data) !== JSON.stringify(original.data);
        result.comparison = result.text || "No readable text";
        result.text = embedded;
        result.ocr = false;
        original = pdf;
        original.warnings.push(
          different
            ? "OCR differs from PDF text. Kept PDF fields. Compare both in View text."
            : "OCR matched the PDF fields. Verify against the original.",
        );
      }
    }
    const kind =
      result.pages[result.pageNumber - 1]?.kind || classify(result.text);
    if (/note/i.test(kind) || /note/i.test(classify(result.text)))
      original.block = "Supporting note only. Do not record as an invoice.";
    if (result.pages.length > 1)
      original.warnings.push(
        "Page " +
          result.pageNumber +
          " only. Check related pages before recording.",
      );
    if (
      original.data.number &&
      result.pages.some(
        (p) =>
          /credit note/i.test(p.kind) && p.raw.includes(original.data.number),
      )
    )
      original.block = "Related credit note found. Reconcile before recording.";

    original.referenceOnly =
      /note/i.test(kind) ||
      /note/i.test(classify(result.text)) ||
      /^\s*[2-9]\d* of \d+\s*$/im.test(result.text);
    $("review").classList.toggle("reference", original.referenceOnly);
    $("paper").replaceChildren(result.canvas);
    zoom(100);
    $("filename").textContent = (sample ? "Sample  /  " : "") + file.name;
    $("method").textContent = result.ocr
      ? "Tesseract · English OCR"
      : result.comparison
        ? "PDF text · OCR checked"
        : "PDF text layer";
    $("review").hidden = false;
    reset();
  } catch (e) {
    data = null;
    result = null;
    $("paper").textContent = "Choose another invoice to continue.";
    notify(e.message || "Unable to read file");
  } finally {
    document.querySelector("main").inert = false;
    for (const id of ["plus", "minus", "raw", "ocr"]) $(id).disabled = !result;
  }
}
function reset() {
  data = structuredClone(original.data);
  recorded = false;
  $("source").textContent = "Select a field to see its source line.";
  $("fields").replaceChildren();
  $("amounts").replaceChildren();
  for (const [k, title] of Object.entries(labels)) {
    const label = node(
      "label",
      data.gst && k === "due" ? "Due date (if shown)" : title,
    );
    const el = input(data[k], original.sources[k], (v) => (data[k] = v));
    if (data.gst && k === "due") el.placeholder = "Not shown";
    el.id = "f-" + k;
    label.append(el);
    $(["subtotal", "tax", "total"].includes(k) ? "amounts" : "fields").append(
      label,
    );
  }
  data.items.forEach((row, i) =>
    itemSources.set(row, original.sources.items[i]),
  );
  drawItems();
}
$("reset").onclick = reset;
function input(value, source, set) {
  const el = node("input");
  el.value = value;
  el.placeholder = "Missing";
  el.onfocus = () =>
    ($("source").textContent =
      "Source · " + (source || "No matching line. Check the document."));
  el.oninput = () => {
    set(el.value.trim());
    changed();
  };
  return el;
}
function drawItems() {
  const head = node("div");
  head.className = "cols";
  (data.gst ? ["Description", "Qty", "Net unit", "Taxable"] : columns).forEach(
    (c) => head.append(node("span", c)),
  );
  $("items").replaceChildren(head);
  data.items.forEach((row, i) => {
    const line = node("div");
    line.className = "cols";
    row.forEach((v, j) => {
      const el = input(v, itemSources.get(row), (x) => (row[j] = x));
      el.setAttribute("aria-label", columns[j] + " " + (i + 1));
      line.append(el);
    });
    const del = node("button", "×");
    del.setAttribute("aria-label", "Remove line " + (i + 1));
    del.onclick = () => {
      data.items.splice(i, 1);
      drawItems();
    };
    line.append(del);
    $("items").append(line);
  });
  changed();
}
const itemSources = new WeakMap();
$("add").onclick = () => {
  data.items.push(["", "", "", ""]);
  drawItems();
};
function changed() {
  recorded = false;
  $("confirm").checked = false;
  validate();
}
function validate() {
  if (original.referenceOnly) {
    $("status").className = "warn";
    $("status").textContent =
      "Supporting page · View only. Select an invoice from the page menu to review its fields.";
    $("save").disabled = true;
    return [["document", "Reference only"]];
  }
  const issues = check(data, records());
  if (original.block) issues.unshift(["document", original.block]);
  const warnings = [...original.warnings];
  if (result.ocr) warnings.push("OCR used. Verify every digit and row.");
  for (const k of [...Object.keys(labels), "items"])
    $(k === "items" ? k : "f-" + k).classList.toggle(
      "bad",
      issues.some(([id]) => id === k),
    );
  const box = $("status");
  const blocked = issues.length > 0;
  const pending = warnings.length && !$("confirm").checked;
  box.className = !recorded && (blocked || pending) ? "warn" : "";
  box.replaceChildren(
    node(
      "b",
      recorded
        ? "Review recorded locally"
        : blocked
          ? "Hold for review"
          : pending
            ? "Verify against original"
            : $("confirm").checked
              ? "Ready to record"
              : "Checks passed · confirm against original",
    ),
  );
  if (!recorded) {
    for (const msg of [...issues.map((x) => x[1]), ...warnings])
      box.append(node("div", msg));
    if (!blocked)
      box.append(
        node(
          "div",
          "Amounts balance · No matching vendor and number in local history",
        ),
      );
  }
  $("save").disabled = blocked || recorded || !$("confirm").checked;
  return issues;
}
$("confirm").onchange = validate;
window.addEventListener("storage", () => {
  if (data) validate();
});
$("save").onclick = () => {
  if (validate().length || !$("confirm").checked || recorded) return;
  const list = records();
  list.unshift({
    key: key(data),
    date: new Date().toISOString().slice(0, 10),
    vendor: data.vendor,
    number: data.number,
    total: data.total,
    currency: data.currency,
  });
  try {
    localStorage.setItem("ledgerlens-v1", JSON.stringify(list));
    recorded = true;
    validate();
  } catch {
    notify("Browser storage unavailable. Review was not saved.");
  }
};
$("download").onclick = () => {
  const issues = validate();
  const payload = {
    status: recorded ? "recorded" : issues.length ? "hold" : "draft",
    verified: $("confirm").checked,
    method: $("method").textContent,
    page: result.pageNumber,
    invoice: data,
    original: original.data,
    issues: recorded ? [] : issues,
    warnings: original.warnings,
    sourceLines: original.sources,
  };
  const a = node("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  a.download = "invoice-review.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
load("1.pdf");
