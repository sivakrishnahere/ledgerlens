import { workerOrigin } from "./worker-url.js";
import {
  teachDocument,
  matchDocument,
  localPlan,
  flexibleLayout,
} from "./document-layout.js";
import { trainLayout, matchLayout } from "./templates.js";
import { compareReadings } from "./compare.js";
import { classify } from "./gst.js";
import { read, pdfCount } from "./read.js";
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
  $("sheet").style.width = scale + "%";
}
$("minus").onclick = () => zoom(scale - 25);
$("plus").onclick = () => zoom(scale + 25);
function show(title, text) {
  $("mapper").hidden = true;
  document.querySelector("h2").textContent = title;
  document.querySelector("pre").textContent = text;
  document.querySelector("dialog").showModal();
}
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
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/manrope/index.css";
import {
  createIcons,
  createElement,
  LayoutDashboard,
  ScanLine,
  History,
  ShieldCheck,
  CircleHelp,
  Upload,
  Search,
  Files,
  Copy,
  BadgeCheck,
  CircleAlert,
  ChevronRight,
} from "lucide";
import { assess, sheetRows, exportRows } from "./desk.js";
createIcons({
  icons: {
    LayoutDashboard,
    ScanLine,
    History,
    ShieldCheck,
    CircleHelp,
    Upload,
    Search,
  },
});
let queue = [],
  current = null,
  visible = [],
  demo = true;
const icons = [Files, BadgeCheck, CircleAlert, Copy];
const states = ["", "Ready", "Needs review", "Duplicate"];
const stateOf = (e) => assess(e, queue, records()).state;
function page(isReview) {
  $("overview").hidden = isReview;
  $("workspace").hidden = !isReview;
  $("home").classList.toggle("active", !isReview);
  $("reviewTab").classList.toggle("active", isReview);
  $("heading").textContent = isReview ? "Invoice review" : "Invoice overview";
  $("subtitle").textContent = isReview
    ? "Select a field to locate its source on the document."
    : "Review exceptions, compare source documents and record checks.";
  if (!isReview) render();
  window.scrollTo(0, 0);
}
function render() {
  const groups = queue.map(stateOf);
  const count = (s) => groups.filter((g) => g === s).length;
  const done = count("Recorded");
  $("mode").textContent = demo ? "SAMPLE QUEUE" : "CURRENT QUEUE";
  const pending = queue.length - done;
  $("headline").textContent = queue.length
    ? pending
      ? pending + " document" + (pending === 1 ? "" : "s") + " to review"
      : "All reviews recorded"
    : "Start a new review";
  $("breakdown").textContent = queue.length
    ? count("Ready") +
      " ready to check   ·   " +
      (count("Needs review") + count("Failed")) +
      " exceptions   ·   " +
      count("Duplicate") +
      " possible duplicate" +
      (count("Duplicate") === 1 ? "" : "s")
    : "Choose files above or drop them anywhere on the page.";
  const percent = Math.round((100 * done) / (queue.length || 1));
  $("progress").style.setProperty("--done", percent + "%");
  $("percent").textContent = percent + "%";
  $("metrics").replaceChildren(
    ...states.map((s, i) => {
      const el = node("button");
      el.className = "stat c" + i;
      const icon = node("span");
      icon.append(createElement(icons[i]));
      el.append(
        icon,
        node(
          "small",
          ["Documents", "Ready to check", "Needs review", "Duplicates"][i],
        ),
        node("b", i ? count(s) : queue.length),
      );
      el.onclick = () => {
        $("filter").value = s;
        filter();
      };
      return el;
    }),
  );
  filter();
  $("reviewTab").disabled = !queue.some((e) => !e.error);
}
function filter() {
  const status = $("filter").value,
    search = $("search").value.trim().toLowerCase();
  visible = queue.filter(
    (e) =>
      (!status || stateOf(e) === status) &&
      [e.file.name, e.data?.vendor, e.data?.number]
        .join(" ")
        .toLowerCase()
        .includes(search),
  );
  $("count").textContent = visible.length + " of " + queue.length;
  $("export").disabled = !visible.length;
  $("entries").replaceChildren();
  for (const e of visible) {
    const row = node("tr"),
      d = e.data || {},
      v = d.vendor || e.file.name;
    const cell = node("td"),
      wrap = node("div"),
      icon = node(
        "span",
        v
          .split(/\s+/)
          .slice(0, 2)
          .map((x) => x[0])
          .join("")
          .toUpperCase(),
      ),
      meta = node("div");
    wrap.className = "row";
    icon.className = "monogram c" + (queue.indexOf(e) % 5);
    meta.append(
      node("b", v),
      node(
        "small",
        e.error ||
          (e.sample ? "Sample · " : "") +
            e.file.name +
            (e.documentRead
              ? " · pp. " + e.documentRead.pages.join(", ")
              : e.result?.pages.length > 1
                ? " · p. " + e.result.pageNumber
                : ""),
      ),
    );
    wrap.append(icon, meta);
    cell.append(wrap);
    const amount =
      d.total &&
      Number.isFinite(+d.total) &&
      ["USD", "INR", "EUR", "GBP", "CAD", "AUD"].includes(d.currency)
        ? new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: d.currency,
          }).format(+d.total)
        : d.total || "—";
    const pill = node("span", stateOf(e));
    pill.className = "pill " + stateOf(e).split(" ")[0];
    const state = node("td");
    state.append(pill);
    const go = node("button");
    go.setAttribute("aria-label", "Open " + v);
    go.append(createElement(ChevronRight));
    const last = node("td");
    last.append(go);
    row.append(
      cell,
      node("td", d.number || "—"),
      node("td", d.issued || "—"),
      node("td", amount),
      state,
      last,
    );
    row.tabIndex = 0;
    row.onkeydown = (ev) => {
      if (ev.key === "Enter" && ev.target === row) row.click();
    };
    row.onclick = () =>
      e.error ? show("Unable to read " + e.file.name, e.error) : openEntry(e);
    $("entries").append(row);
  }
  if (!visible.length) {
    const row = node("tr"),
      cell = node(
        "td",
        queue.length
          ? "No documents match these filters."
          : "Upload invoices to populate this queue.",
      );
    cell.colSpan = 6;
    row.append(cell);
    $("entries").append(row);
  }
}
$("filter").onchange = $("search").oninput = filter;
$("export").onchange = async (e) => {
  const f = e.target.value;
  e.target.value = "";
  if (f)
    try {
      await exportRows(sheetRows(visible, queue, records()), f);
    } catch (err) {
      notify(err.message);
    }
};
$("help").onclick = () =>
  show(
    "Using LedgerLens",
    "Choose up to 12 documents. The queue clears on reload. If you approve Gemini, the whole PDF or image goes to Google. Your first upload replaces the sample queue. Open a row to inspect it. Saved layouts first checks each page locally. A miss prompts for Gemini when available. Gemini groups pages into separate invoices. Check the page assignments and use the document selector to switch invoices. Local mode reviews one page at a time.\n\nReady means automated checks passed. Compare all fields with the original. Duplicate holds use earlier queue entries and local reviews only. No payments are made.\n\nSelect a field to highlight the corresponding line when available. Run OCR to compare readings or Enhance scan to retry in high contrast. The original image stays untouched.\n\nExports use the current queue filters. Recorded review details and correction logs remain in this browser until site data is cleared. Use synthetic documents for demonstrations.",
  );
$("home").onclick = $("back").onclick = () => page(false);
$("reviewTab").onclick = () =>
  openEntry(current || queue.find((e) => !e.error));
$("choose").onchange = () => openEntry(queue[+$("choose").value]);
$("clear").onclick = () => {
  if (
    !queue.length ||
    window.confirm(
      "Remove the queue and unsaved edits? Recorded history stays in this browser.",
    )
  ) {
    queue = [];
    current = data = result = original = file = null;
    demo = false;
    $("paper").replaceChildren();
    render();
  }
};
$("file").onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  if (files.length) batch(files);
};
$("samples").onchange = (e) => {
  const name = e.target.value;
  e.target.value = "";
  if (name) batch([name]);
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  if (e.dataTransfer.files.length && !document.querySelector("main").inert)
    batch([...e.dataTransfer.files]);
};
function busy(msg) {
  document.querySelector("main").inert = !!msg;
  document.querySelector("header").inert = !!msg;
  $("busy").hidden = !msg;
  $("busy").textContent = msg || "";
}
async function batch(inputs, initial = false) {
  notify();
  const replace = demo && typeof inputs[0] !== "string";
  if (inputs.length + (replace ? 0 : queue.length) > 12)
    return notify(
      "Up to 12 files per queue. Export or clear the current queue first.",
    );
  if (
    replace &&
    queue.some((e) => !e.recorded && e.audit.length) &&
    !confirm("Replace the sample queue and unsaved edits?")
  )
    return;
  if (replace) {
    queue = [];
    demo = false;
    current = data = result = original = file = null;
    $("paper").replaceChildren();
  }
  let first;
  try {
    for (const [i, input] of inputs.entries()) {
      const sample = typeof input === "string";
      const name = sample ? input : input.name;
      busy("Reading " + (i + 1) + " of " + inputs.length + " · " + name);
      try {
        const f = sample
          ? new File([await (await fetch("./" + input)).blob()], input)
          : input;
        const entries = await readUpload(f, sample, !initial);
        queue.push(...entries);
        first ??= entries[0];
      } catch (err) {
        queue.push({
          file: { name },
          error: err.message || "Unreadable file",
          audit: [],
        });
      }
    }
    $("filter").value = $("search").value = "";
    if (!initial && inputs.length === 1 && first) openEntry(first);
    else page(false);
  } finally {
    busy("");
  }
}
const storageKey = "ledgerlens-layouts-v1";
function savedLayouts() {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(entries)
      ? entries.filter(
          (t) =>
            typeof t?.vendor === "string" &&
            t.rules &&
            typeof t.signature === "string",
        )
      : [];
  } catch {
    return [];
  }
}
function refreshLayouts() {
  const list = savedLayouts();
  $("layouts").textContent = "Saved layouts · " + list.length;
  $("templates").replaceChildren();
  if (!list.length)
    $("templates").append(
      node(
        "p",
        "Open a reviewed invoice, check the confirmation box and select Teach this layout.",
      ),
    );
  list.forEach((t) => {
    const row = node("div"),
      name = node("div"),
      remove = node("button", "Remove");
    name.append(
      node(
        "b",
        t.vendor +
          " · " +
          t.currency +
          (t.document
            ? " · " +
              t.document.signatures.length +
              " pages taught" +
              (flexibleLayout(t.document) ? " · flexible length" : "")
            : ""),
      ),
      node(
        "small",
        Object.keys(t.rules)
          .map((k) => labels[k])
          .join(" · ") || "Standard local fields",
      ),
    );
    remove.onclick = () => {
      if (!confirm("Remove the saved layout for " + t.vendor + "?")) return;
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify(savedLayouts().filter((x) => x.id !== t.id)),
        );
        refreshLayouts();
      } catch {
        notify("Could not update local storage.");
      }
    };
    row.append(name, remove);
    $("templates").append(row);
  });
}
$("layouts").onclick = () => {
  refreshLayouts();
  $("library").showModal();
};
refreshLayouts();
async function documentTexts(file, result) {
  const texts = [];
  for (const [i, page] of result.pages.entries()) {
    let text = page.raw;
    if (text.trim().length < 35) {
      busy(
        "Reading page " + (i + 1) + " of " + result.pages.length + " locally…",
      );
      text =
        result.pageNumber === i + 1
          ? result.text
          : (await read(file, false, i + 1)).text;
    }
    texts.push(text);
  }
  return texts;
}
$("train").onclick = async () => {
  try {
    if (!recorded && !$("confirm").checked)
      throw Error(
        "Verify the fields and rows, then tick the confirmation box first.",
      );
    const doc = current.documentRead;
    const plan =
      doc && doc.count > 1
        ? {
            groups: queue
              .filter((e) => e.file === file && e.documentRead)
              .sort((a, b) => a.documentRead.index - b.documentRead.index)
              .map((e) => e.documentRead.pages),
            otherPages: doc.otherPages,
          }
        : null;
    const texts = plan ? await documentTexts(file, result) : null;
    const learn = (verified) =>
      plan
        ? teachDocument(texts, plan, doc.index - 1, verified)
        : trainLayout(result.text, original, verified);
    let template;
    try {
      template = learn(data);
    } catch (error) {
      if (!error.localDraft) throw error;
      if (
        !confirm(
          "The local reader uses different item descriptions. Check the following descriptions against the PDF. All row amounts and quantities agree. Use these local descriptions for layout training only?\n\n" +
            error.localDraft.items
              .map((r, i) => i + 1 + ". " + r[0])
              .join("\n"),
        )
      )
        return;
      template = learn(error.localDraft);
    }
    const list = savedLayouts();
    const previous = list.find(
      (t) =>
        t.vendor.toLowerCase() === template.vendor.toLowerCase() &&
        t.signature === template.signature &&
        JSON.stringify(t.document) === JSON.stringify(template.document) &&
        t.currency === template.currency,
    );
    if (
      !confirm(
        (previous ? "Update" : "Save") +
          " the layout for " +
          template.vendor +
          (plan
            ? " · " +
              texts.length +
              " pages · invoice pages " +
              doc.pages.join(", ") +
              ". Confirm the page groups. Supporting pages " +
              (plan.otherPages.join(", ") || "none") +
              ". Other invoices will be checked separately"
            : "") +
          " in this browser? This stores the vendor, currency, heading pattern and field labels. Matching uploads will use local checks first.",
      )
    )
      return;
    template.id = previous?.id || crypto.randomUUID();
    localStorage.setItem(
      storageKey,
      JSON.stringify([...list.filter((t) => t.id !== template.id), template]),
    );
    if (cloudEnabled && $("reader").value === "ai") {
      $("reader").value = "auto";
      showMode();
    }
    refreshLayouts();
    $("trainingHint").textContent =
      "Layout saved for " +
      template.vendor +
      (flexibleLayout(template.document)
        ? ". Matching continuation pages can repeat."
        : !template.document
          ? ". Matching tables can continue across pages."
          : ". Matching uploads will be checked locally.");
  } catch (err) {
    $("trainingHint").textContent = err.message;
  } finally {
    busy("");
  }
};
async function tryDocument(file, sample, templates, first) {
  if (
    first.pages.length < 2 ||
    !templates.some(
      (t) =>
        !t.document ||
        t.document?.signatures?.length === first.pages.length ||
        flexibleLayout(t.document),
    )
  )
    return null;
  const texts = await documentTexts(file, first);
  const plan = matchDocument(templates, texts);
  if (!plan) return null;
  return groupedEntries(file, sample, plan, texts);
}
async function groupedEntries(file, sample, plan, texts, manual = false) {
  const entries = [];
  for (const [i, { reading, pages, trained }] of plan.groups.entries()) {
    const e = await inspect(file, false, pages[0], sample, false, pages);
    if (e.original.referenceOnly) return null;
    e.documentRead = {
      pages,
      otherPages: plan.otherPages,
      count: texts.length,
      index: i + 1,
      total: plan.groups.length,
    };
    e.layout = trained ? reading.data.vendor : "";
    e.groupedLocally = true;
    if (e.original.block?.startsWith("Related credit"))
      reading.block = e.original.block;
    e.original = reading;
    e.data = structuredClone(reading.data);
    e.draft = structuredClone(e.data);
    e.data.items.forEach((r, i) =>
      itemSources.set(r, reading.sources.items[i]),
    );
    reading.warnings.unshift(
      "All " +
        texts.length +
        " pages read locally · " +
        (trained
          ? "Saved layout"
          : manual
            ? "Manual grouping"
            : "Separate local invoice") +
        " · pages " +
        pages.join(", ") +
        ". Verify all rows and totals.",
    );
    if (plan.otherPages.length)
      reading.warnings.push(
        "Supporting pages " +
          plan.otherPages.join(", ") +
          ". Review them separately for credits or adjustments.",
      );
    entries.push(e);
  }
  return entries;
}
$("groupPages").onclick = () => {
  $("groupError").textContent = "";
  $("assignPages").replaceChildren();
  let group = 0;
  for (const [i, page] of result.pages.entries()) {
    const note = /note/i.test(page.kind);
    if (
      !note &&
      (!group ||
        (page.kind !== "Continuation" &&
          !/^\s*(?:page\s+)?[2-9]\d*\s+of\s+\d+\s*$/im.test(page.raw) &&
          /invoice|supply/i.test(page.kind)))
    )
      group++;
    const label = node(
      "label",
      "Page " + (i + 1) + " · " + page.kind + " " + page.total,
    );
    const select = node("select");
    select.add(new Option("Supporting page", "0"));
    for (let n = 1; n <= Math.min(12, result.pages.length); n++)
      select.add(new Option("Invoice " + n, String(n)));
    select.value = String(note ? 0 : Math.min(group, 12));
    label.append(select);
    $("assignPages").append(label);
  }
  $("grouping").showModal();
};
$("applyGroup").onclick = async () => {
  if (
    current.audit.length &&
    !confirm("Replace this page draft and edits with grouped readings?")
  )
    return;
  const map = new Map(),
    otherPages = [];
  [...$("assignPages").querySelectorAll("select")].forEach((el, i) => {
    if (el.value === "0") otherPages.push(i + 1);
    else {
      if (!map.has(el.value)) map.set(el.value, []);
      map.get(el.value).push(i + 1);
    }
  });
  const dialog = $("grouping");
  dialog.close();
  busy("Reading grouped pages locally…");
  try {
    const texts = await documentTexts(file, result);
    const plan = localPlan(texts, { groups: [...map.values()], otherPages });
    const entries = await groupedEntries(
      file,
      current.sample,
      plan,
      texts,
      true,
    );
    if (!entries)
      throw Error(
        "Start each group with an invoice page. Check supporting notes and continuation pages.",
      );
    const selected =
      entries.find((e) => e.documentRead.pages.includes(result.pageNumber)) ||
      entries[0];
    queue.splice(queue.indexOf(current), 1, ...entries);
    openEntry(selected);
  } catch (error) {
    $("groupError").textContent = error.message;
    dialog.showModal();
  } finally {
    busy("");
  }
};
async function tryLayouts(file, sample, templates) {
  let first;
  if (/\.pdf$/i.test(file.name)) {
    first = await inspect(file, false, 1, sample);
    const entries = await tryDocument(file, sample, templates, first.result);
    if (entries) return entries;
  }
  templates = templates.filter((t) => !t.document);
  if (!templates.length) return null;
  const entries = [];
  for (let n = 1; n <= 12; n++) {
    const e = n === 1 && first ? first : await inspect(file, false, n, sample);
    const count = e.result.pages.length || 1;
    if (count > 12 || e.original.referenceOnly) return null;
    const match = matchLayout(templates, e.result.text, e.original);
    if (!match) return null;
    e.original = match.reading;
    e.data = structuredClone(e.original.data);
    e.data.items.forEach((r, i) =>
      itemSources.set(r, e.original.sources.items[i]),
    );
    e.layout = match.template.vendor;
    e.original.warnings.unshift(
      "Saved layout · " +
        e.layout +
        ". Read locally without Gemini. Verify all fields and rows.",
    );
    if (count > 1) {
      if (entries.some((prev) => key(prev.data) === key(e.data))) return null;
      e.documentRead = {
        pages: [n],
        count,
        index: n,
        total: count,
        otherPages: [],
      };
      e.draft = structuredClone(e.data);
    }
    entries.push(e);
    if (n === count) return entries;
  }
  return null;
}
async function readUpload(file, sample, ask) {
  const templates = savedLayouts();
  if (ask && templates.length && $("reader").value !== "ai") {
    busy("Checking saved layouts on this device…");
    const matches = await tryLayouts(file, sample, templates);
    if (matches) return matches;
  }
  if (ask && $("reader").value !== "local") await workerReady;
  if (
    !ask ||
    !cloudEnabled ||
    $("reader").value === "local" ||
    !/\.pdf$/i.test(file.name)
  )
    return [await inspect(file, false, 0, sample, ask)];
  const count = await pdfCount(file);
  if (
    !window.confirm(
      (hosted ? "Via Cloudflare. " : "") +
        "Send the entire PDF " +
        file.name +
        " (" +
        count +
        " pages) to Google Gemini in one request? This includes all pages, hidden text and metadata. Only use synthetic or permanently redacted files. Free-tier inputs may be used to improve services. Charges may apply. Cancel for local page-by-page review.",
    )
  )
    return [await inspect(file, false, 0, sample)];
  busy("Reading all " + count + " pages with Gemini…");
  let bundle;
  try {
    const response = await sendInvoice({
      method: "POST",
      headers: {
        "Content-Type": "application/pdf",
        "X-LedgerLens": "review-document",
        "X-Page-Count": String(count),
      },
      body: file,
    });
    bundle = await response.json();
    if (!response.ok) throw Error(bundle.error || "Document request failed.");
  } catch (err) {
    const e = await inspect(file, false, 0, sample);
    e.original.warnings.unshift(
      "Whole PDF reading failed. " + err.message + " Local page only.",
    );
    if (count > 1)
      e.original.block =
        "Full PDF unverified. Retry the upload or review pages locally.";
    return [e];
  }
  const { invoices, otherPages } = bundle.result;
  if (invoices.length > 12)
    throw Error("More than 12 invoices. Split this PDF into smaller files.");
  const entries = [];
  for (const [i, invoice] of invoices.entries()) {
    busy("Checking invoice " + (i + 1) + " of " + invoices.length + "…");
    const e = await inspect(
      file,
      false,
      invoice.pages[0],
      sample,
      false,
      invoice.pages,
    );
    e.documentRead = {
      pages: invoice.pages,
      otherPages,
      count,
      index: i + 1,
      total: invoices.length,
    };
    e.original.warnings.unshift(
      "PDF · " +
        count +
        " pages checked by Gemini. Invoice " +
        (i + 1) +
        " of " +
        invoices.length +
        " · pages " +
        invoice.pages.join(", ") +
        ". Verify page grouping and totals.",
    );
    if (otherPages.length)
      e.original.warnings.push(
        "Excluded pages " +
          otherPages.join(", ") +
          ". Check for credits or omitted invoices.",
      );
    if (invoice.pages.length > 1)
      e.original.warnings.push(
        "Local comparison covers page " +
          invoice.pages[0] +
          " only. Verify every row against all invoice pages.",
      );
    if (!e.original.referenceOnly) {
      applyFirst(e, { model: bundle.model, result: invoice.result });
      e.draft = structuredClone(e.data);
    }
    entries.push(e);
  }
  return entries;
}
async function inspect(file, force, selected, sample, ask = false, group) {
  let reading, problem;
  const result = await read(file, force, selected, async (result) => {
    const kindAtUpload =
      result.pages[result.pageNumber - 1]?.kind || classify(result.text);
    if (
      ask &&
      !/\.pdf$/i.test(file.name) &&
      cloudEnabled &&
      $("reader").value !== "local" &&
      !/note|continuation/i.test(kindAtUpload) &&
      !/^\s*[2-9]\d* of \d+\s*$/im.test(result.text) &&
      consent(file, result)
    ) {
      busy("Gemini is reading page " + result.pageNumber + "…");
      try {
        reading = await requestReading(result);
      } catch (err) {
        problem = err.message;
      }
    }
  });
  let original = extract(result.text);
  if (result.ocrFailed)
    original.warnings.push(
      "Local OCR unavailable. Verify all values against the page.",
    );
  if (problem)
    original.warnings.push(
      "Gemini unavailable · " + problem + " Using local extraction.",
    );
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
      result.boxes = result.pdfBoxes;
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
  if (!group && result.pages.length > 1)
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
    kind === "Continuation" ||
    /note/i.test(kind) ||
    /note/i.test(classify(result.text)) ||
    /^\s*[2-9]\d* of \d+\s*$/im.test(result.text);
  const data = structuredClone(original.data);
  data.items.forEach((r, i) => itemSources.set(r, original.sources.items[i]));
  const digest = crypto.subtle
    ? await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
    : null;
  const fingerprint = digest
    ? Array.from(new Uint8Array(digest), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("") +
      ":" +
      result.pageNumber
    : "";
  const ids = [
    ...result.text.matchAll(
      /^(?:GSTIN|GST Registration No\.?)\s*[:-]?\s*([A-Z0-9]{15})\b/gim,
    ),
  ];
  const gstin = ids.length === 1 ? ids[0][1].toUpperCase() : "";
  const entry = {
    file,
    result,
    original,
    data,
    fingerprint,
    gstin,
    recorded: false,
    sample,
    audit: [],
    reason: "",
  };
  if (reading && !original.referenceOnly) applyFirst(entry, reading);
  return entry;
}
function formFields() {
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
    label.append(node("span"), el);
    $(["subtotal", "tax", "total"].includes(k) ? "amounts" : "fields").append(
      label,
    );
  }

  drawItems();
}

function input(value, source, set) {
  const el = node("input");
  el.value = value;
  el.placeholder = "Missing";
  let last = value;
  el.onchange = () => {
    logChange(el.id || el.getAttribute("aria-label"), last, el.value.trim());
    last = el.value.trim();
  };
  el.onfocus = () => {
    const assigned = current.mapped?.[el.id || el.getAttribute("aria-label")];
    source = assigned || source;
    highlight(source);
    $("source").textContent =
      "Source · " + (source || "No matching line. Check the document.");
  };
  el.oninput = () => {
    set(el.value.trim());
    changed();
  };
  return el;
}
function drawItems() {
  const head = node("div");
  head.className = "cols";
  (data.taxInclusive
    ? ["Description", "Qty", "Unit incl.", "Gross"]
    : data.gst
      ? ["Description", "Qty", "Net unit", "Taxable"]
      : columns
  ).forEach((c) => head.append(node("span", c)));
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
      logChange("Remove line " + (i + 1), row.join(" | "), "");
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
  logChange("Add line", "", String(data.items.length + 1));
  data.items.push(["", "", "", ""]);
  drawItems();
};
function changed() {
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
  const { issues } = assess(current, queue, records());
  indicators(issues);
  const warnings = [...original.warnings];
  if (current.aiEdited)
    warnings.push(
      "Gemini edits applied. Verify against the source. Check edit history for changes.",
    );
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
  if (!$("overview").hidden) render();
});
$("save").onclick = () => {
  if (validate().length || !$("confirm").checked || recorded) return;
  const list = records();
  list.unshift({
    key: key(data),
    fingerprint: current.fingerprint,
    gstin: current.gstin,
    issued: data.issued,
    time: new Date().toISOString(),
    audit: current.audit,
    reason: current.reason,
    date: new Date().toISOString().slice(0, 10),
    vendor: data.vendor,
    number: data.number,
    total: data.total,
    currency: data.currency,
  });
  try {
    localStorage.setItem("ledgerlens-v1", JSON.stringify(list));
    current.recorded = true;
    openEntry(current);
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
    page: current.documentRead?.pages[0] ?? result.pageNumber,
    documentRead: current.documentRead,
    audit: current.audit,
    reason: current.reason,
    invoice: data,
    original: original.data,
    issues: recorded ? [] : issues,
    warnings: original.warnings,
    savedLayout: current.layout,
    geminiEdits: !!current.aiEdited,
    geminiComparison: current.aiRead,
    sourceLines: original.sources,
    fieldEvidence: original.evidence,
    assignedLines: current.mapped,
  };
  const a = node("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  a.download = "invoice-review.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function openEntry(e) {
  if (!e || e.error) return;
  current = e;
  ({ file, result, original, data, recorded } = e);
  $("choose").replaceChildren(
    ...queue.map((q, i) => {
      const opt = new Option(
        i +
          1 +
          " · " +
          q.file.name +
          (q.documentRead
            ? " · " +
              (q.data.number || "pages " + q.documentRead.pages.join(", "))
            : ""),
        i,
      );
      opt.disabled = !!q.error;
      return opt;
    }),
  );
  $("choose").value = queue.indexOf(e);
  $("pages").replaceChildren(
    ...result.pages.map(
      (p, i) =>
        new Option(
          i + 1 + " / " + result.pages.length + " · " + p.kind + " " + p.total,
          i + 1,
        ),
    ),
  );
  $("pages").value = result.pageNumber;
  $("pager").querySelector("small").textContent = e.documentRead
    ? "Preview only · invoice pages " + e.documentRead.pages.join(", ")
    : "Separate page reviews · No totals combined";
  $("pager").hidden = result.pages.length < 2;
  $("review").classList.toggle("reference", !!original.referenceOnly);
  const sheet = node("div");
  sheet.id = "sheet";
  const mark = node("div");
  mark.id = "highlight";
  mark.hidden = true;
  sheet.append(result.canvas, mark);
  $("paper").replaceChildren(sheet);
  $("paper").scrollTop = 0;
  zoom(100);
  $("filename").textContent = (e.sample ? "Sample / " : "") + file.name;
  $("method").textContent = result.ocr
    ? e.enhanced
      ? "Enhanced OCR"
      : "Tesseract · English OCR"
    : result.comparison
      ? "PDF text · OCR checked"
      : "PDF text layer";
  $("compareAI").hidden = !e.aiRead;
  if (e.aiRead?.used.length) $("method").textContent = "Gemini + local checks";
  if (e.documentRead)
    $("method").textContent =
      "Gemini · full PDF (" + e.documentRead.count + " pages)";
  if (e.groupedLocally) $("method").textContent = "Grouped locally";
  if (e.layout) $("method").textContent = "Saved layout · local";
  $("groupPages").hidden =
    recorded || !!e.documentRead || result.pages.length < 2;
  $("trainingHint").textContent =
    e.documentRead?.count > 1
      ? "Teach the full PDF layout using invoice pages " +
        e.documentRead.pages.join(", ") +
        ". Verify the groups and all rows first."
      : "Verify the invoice to reuse its layout locally.";
  $("train").disabled = !!original.referenceOnly;
  $("reason").value = e.reason;
  $("reviewTab").disabled = false;
  page(true);
  formFields();
  $("confirm").checked = recorded;
  $("reset").disabled = recorded;
  $("gemini").disabled =
    recorded || !!original.referenceOnly || !!e.documentRead;
  $("map").disabled = recorded;
  $("ocr").disabled = $("enhance").disabled = recorded || !!e.documentRead;
  document
    .querySelectorAll("#review input,#items button,#add")
    .forEach((el) => (el.disabled = recorded));
}
async function retry(force, n) {
  $("pages").value = result.pageNumber;
  if (
    !recorded &&
    JSON.stringify(data) !== JSON.stringify(original.data) &&
    !confirm("Replace unsaved edits on this page?")
  )
    return;
  busy(force ? "Comparing OCR readings…" : "Reading page…");
  try {
    const e = await inspect(file, force, n, current.sample, !force);
    e.enhanced = force === "enhance";
    if (force) {
      e.audit = current.audit.slice();
      e.audit.push({
        at: new Date().toISOString(),
        field: "Extraction",
        before: $("method").textContent,
        after: e.enhanced ? "Enhanced OCR retry" : "OCR retry",
      });
    }
    queue[queue.indexOf(current)] = e;
    openEntry(e);
  } catch (err) {
    notify(err.message);
  } finally {
    busy("");
  }
}
$("ocr").onclick = () => retry(true, result.pageNumber);
$("enhance").onclick = () => retry("enhance", result.pageNumber);
$("pages").onchange = async () => {
  const n = +$("pages").value;
  if (!current.documentRead) return retry(false, n);
  busy("Previewing page " + n + "…");
  try {
    const checked = $("confirm").checked;
    current.result = await read(file, false, n);
    openEntry(current);
    $("confirm").checked = checked;
    validate();
  } catch (err) {
    $("pages").value = result.pageNumber;
    notify(err.message);
  } finally {
    busy("");
  }
};
function highlight(source) {
  const mark = $("highlight");
  mark.hidden = true;
  if (!source) return;
  const tidy = (x) => x.trim().replace(/\s+/g, " ").toLowerCase();
  const matches = result.boxes.filter((r) => tidy(r.line) === tidy(source));
  if (matches.length !== 1) return;
  const { x0, x1, y0, y1 } = matches[0],
    { width, height } = result.canvas;
  Object.assign(mark.style, {
    left: (x0 / width) * 100 + "%",
    top: (y0 / height) * 100 + "%",
    width: ((x1 - x0) / width) * 100 + "%",
    height: ((y1 - y0) / height) * 100 + "%",
  });
  mark.hidden = false;
  const paper = $("paper");
  paper.scrollTop = mark.offsetTop - paper.clientHeight / 2;
  paper.scrollLeft = mark.offsetLeft - paper.clientWidth / 3;
}
function logChange(field, before, after) {
  if (before === after) return;
  current.audit.push({ at: new Date().toISOString(), field, before, after });
  $("why").hidden = false;
}
$("reason").oninput = () => (current.reason = $("reason").value);
function auditText(e) {
  return (
    e.audit
      ?.map(
        (x) =>
          x.at +
          " · " +
          x.field +
          "\n" +
          (x.before || "—") +
          " → " +
          (x.after || "—"),
      )
      .join("\n\n") + (e.reason ? "\nReason: " + e.reason : "") || ""
  );
}
$("audit").onclick = () =>
  show("Edit history", auditText(current) || "No edits yet.");
$("history").onclick = () =>
  show(
    "Recorded reviews",
    records()
      .map((r) =>
        [
          r.time || r.date,
          r.vendor +
            " · " +
            r.number +
            " · " +
            (r.currency || "USD") +
            " " +
            r.total,
          r.audit ? auditText(r) : "",
        ].join("\n"),
      )
      .join("\n\n") || "No recorded reviews on this device.",
  );
$("reset").onclick = () => {
  logChange(
    "Reset fields",
    JSON.stringify(data),
    JSON.stringify(current.draft ?? original.data),
  );
  current.mapped = {};
  current.aiEdited = false;
  if (current.aiRead && !current.draft) {
    current.aiRead.used = [];
    original.warnings = original.warnings.filter(
      (warning) => !warning.startsWith("Gemini draft"),
    );
  }
  current.data = data = structuredClone(current.draft ?? original.data);
  data.items.forEach((r, i) => itemSources.set(r, original.sources.items[i]));
  openEntry(current);
};
function indicators(issues) {
  for (const k of Object.keys(labels)) {
    const el = $("f-" + k),
      badge = el.previousElementSibling;
    const bad = issues.some((x) => x[0] === k);
    badge.textContent = bad
      ? "Check"
      : data[k] !== original.data[k]
        ? "Edited"
        : !data[k]
          ? "Not shown"
          : original.evidence?.[k] ||
            (result.ocr
              ? "OCR"
              : (k === "tax" && data.gst) ||
                  (k === "subtotal" &&
                    original.sources.subtotal?.startsWith("Sum of"))
                ? "Calculated"
                : original.sources[k]
                  ? "PDF text"
                  : "Inferred");
    if (
      current.aiRead?.used.includes(k) &&
      data[k] === current.aiRead.proposed[k]
    )
      badge.textContent = bad ? "Check AI" : "Gemini";
    badge.className = "evidence" + (bad ? " flag" : "");
  }
  $("why").hidden =
    !current.audit.length &&
    JSON.stringify(data) === JSON.stringify(original.data);
}
function mesh() {
  const svg = $("wave");
  for (let j = 0; j < 37; j++) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    let d = "";
    for (let x = 0; x < 1110; x += 6) {
      const y =
        136 +
        Math.sin(x / 99 + j * 0.068) * 52 +
        Math.cos(x / 55 - j * 0.041) * 21 +
        (j - 18) * 2.65;
      d += (x ? "L" : "M") + x + " " + y.toFixed(2);
    }
    path.setAttribute("d", d);
    path.setAttribute("stroke", "url(#sea)");
    path.setAttribute("fill", "none");
    path.setAttribute("opacity", 0.22 + j / 120);
    svg.append(path);
  }
}
mesh();
batch(
  [
    "1.pdf",
    "cedar.pdf",
    "atlas.pdf",
    "atlas-copy.pdf",
    "summit.pdf",
    "orchard.pdf",
  ],
  true,
);
let selectedLine = "";
$("map").onclick = () => {
  const fields = [
    ...document.querySelectorAll("#fields input,#items input,#amounts input"),
  ];
  $("destination").replaceChildren(
    ...fields.map(
      (field, i) =>
        new Option(
          labels[field.id.slice(2)] || field.getAttribute("aria-label"),
          i,
        ),
    ),
  );
  $("selection").value = "";
  selectedLine = "";
  show(
    "Assign from source text",
    result.text || "No readable text. Retry OCR or type values in the form.",
  );
  $("mapper").hidden = false;
  $("apply").onclick = () => {
    const target = fields[+$("destination").value];
    let v = $("selection").value.trim();
    if (!v) return;
    if (
      /^f-(tax|total|subtotal)$/.test(target.id) ||
      /^(Unit price|Amount) /.test(target.getAttribute("aria-label") || "")
    ) {
      v = v
        .replace(/^(?:₹|£|€|\$|[A-Z]{3})\s*/, "")
        .replace(/,(?=\d{3}(?:,|\.|$))/g, "");
    }
    const id = target.id || target.getAttribute("aria-label");
    current.mapped ??= {};
    if (selectedLine) current.mapped[id] = selectedLine;
    target.value = v;
    target.dispatchEvent(new Event("input"));
    target.dispatchEvent(new Event("change"));
    document.querySelector("dialog").close();
    target.focus();
  };
};
document.addEventListener("selectionchange", () => {
  if ($("mapper").hidden || !document.querySelector("dialog").open) return;
  const range = window.getSelection(),
    pre = document.querySelector("pre");
  if (
    !range?.rangeCount ||
    range.isCollapsed ||
    !pre.contains(range.anchorNode) ||
    !pre.contains(range.focusNode)
  )
    return;
  const v = range.toString().trim();
  if (!v || v.includes("\n")) return;
  $("selection").value = v;
  const offset = range.getRangeAt(0).startOffset;
  selectedLine =
    pre.textContent.slice(0, offset).split("\n").pop() +
    pre.textContent.slice(offset).split("\n")[0];
});

// The local server marks its own HTML. Static hosting never asks for a key.
const loopback = document.documentElement.dataset.localGemini === "true";
const hosted =
  location.origin === "https://sivakrishnahere.github.io" && !!workerOrigin;
const apiURL = (hosted ? workerOrigin : "") + "/api/gemini";
let cloudEnabled = loopback;
let checking = hosted,
  remaining;
function showMode() {
  const mode = $("reader").value;
  const active = cloudEnabled && mode !== "local";
  $("modeNote").dataset.mode = mode;
  $("gemini").hidden = !active;
  document.querySelector(".local").textContent = active
    ? "Gemini · ask first"
    : "Local processing";
  const label =
    mode === "local"
      ? "Local only · Saved layouts and OCR run in this browser. No uploads to Gemini."
      : mode === "auto"
        ? "Smart mode · Try saved layouts first. "
        : "Gemini AI · Read the entire invoice after confirmation. ";
  const status = checking
    ? "Checking Gemini availability…"
    : cloudEnabled
      ? hosted
        ? "Cloudflare forwards approved files to Gemini. Limit 20 requests per rolling hour across the site, 10 seconds apart per IP, 4 MiB per file." +
          (remaining === undefined
            ? ""
            : " Remaining after last request: " + remaining + ".")
        : "Gemini is available through your local server."
      : "Gemini is unavailable. Files will be read locally.";
  $("modeNote").textContent =
    label +
    (mode === "local"
      ? ""
      : (mode === "auto" && cloudEnabled
          ? "Ask before sending unmatched files to Gemini. "
          : "") + status);
}
async function checkWorker() {
  if (!hosted) return;
  try {
    const response = await fetch(apiURL, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    cloudEnabled = response.ok && (await response.json()).enabled === true;
  } catch {
    cloudEnabled = false;
  } finally {
    checking = false;
    showMode();
  }
}
$("reader").onchange = () => {
  showMode();
  if (!cloudEnabled && $("reader").value !== "local") checkWorker();
};
showMode();
const workerReady = checkWorker();
async function sendInvoice(options) {
  if (!cloudEnabled || $("reader").value === "local")
    throw Error("Local processing selected.");
  if (hosted && options.body.size > 4194304)
    throw Error("Public Gemini uploads are limited to 4 MiB.");
  const response = await fetch(apiURL, {
    ...options,
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(125000),
  });
  if (hosted) {
    const payload = await response.clone().json();
    if (Number.isInteger(payload.remaining)) {
      remaining = payload.remaining;
      showMode();
    }
  }
  return response;
}
async function requestReading(result) {
  const image = await new Promise((resolve) =>
    result.canvas.toBlob(resolve, "image/jpeg", 0.94),
  );
  if (!image) throw Error("Could not render page.");
  const response = await sendInvoice({
    method: "POST",
    headers: { "Content-Type": "image/jpeg", "X-LedgerLens": "review-page" },
    body: image,
  });
  const body = await response.json();
  if (!response.ok) throw Error(body.error || "Gemini request failed.");
  return body;
}
function consent(file, result) {
  return window.confirm(
    (hosted ? "Via Cloudflare. " : "") +
      "Send " +
      file.name +
      " · page " +
      result.pageNumber +
      " to Google Gemini? The entire visible page, including addresses and other personal information, will be shared. Only use synthetic or fully redacted pages. Free-tier data may be used to improve services. Charges may apply. Cancel to read locally.",
  );
}
function applyFirst(entry, reading) {
  const { original, result } = entry;
  const { data, used, conflicts, fallback, retained } = compareReadings(
    original.data,
    reading.result,
    entry.documentRead?.pages.length > 1,
  );
  entry.aiRead = {
    model: reading.model,
    proposed: reading.result,
    used,
    conflicts,
    fallback,
    retained,
  };
  entry.data = data;
  if (!used.includes("items"))
    data.items.forEach((r, i) => itemSources.set(r, original.sources.items[i]));
  if (retained)
    original.warnings.push(
      "Gemini introduced validation errors. Kept the balanced local reading.",
    );
  else if (!used.length)
    original.warnings.push(
      "No usable Gemini fields. Local extraction retained.",
    );
  else
    original.warnings.push(
      "Gemini draft · Check every field against the original.",
    );
  if (conflicts.length)
    original.warnings.push(
      "Readings differ on " +
        conflicts.join(", ") +
        ". Compare both before recording.",
    );
  if (fallback.length)
    original.warnings.push("Local fallback: " + fallback.join(", ") + ".");
  if (
    data.number &&
    result.pages.some(
      (p) => /credit note/i.test(p.kind) && p.raw.includes(data.number),
    )
  )
    original.block = "Related credit note found. Reconcile before recording.";
  entry.audit.push({
    at: new Date().toISOString(),
    field: "Gemini first · " + reading.model,
    before: "Local extraction",
    after: used.join(", ") || "Local fields retained",
  });
}
$("compareAI").onclick = () => {
  const remote = current.aiRead.proposed;
  const display = (v) =>
    Array.isArray(v)
      ? v.map((row) => row.join(" · ")).join("\n")
      : v || "Missing";
  show(
    current.documentRead
      ? "Gemini and local page " + current.documentRead.pages[0]
      : "Gemini and local readings",
    [...Object.keys(labels), "items"]
      .map(
        (k) =>
          (labels[k] || "Line items") +
          "\nGemini · " +
          display(remote[k]) +
          "\nLocal · " +
          display(original.data[k]),
      )
      .join("\n\n"),
  );
};

const geminiButton = $("gemini");
{
  geminiButton.onclick = async () => {
    if (
      recorded ||
      original.referenceOnly ||
      !cloudEnabled ||
      $("reader").value === "local"
    )
      return;
    const page = result.pageNumber;
    if (
      !window.confirm(
        (hosted ? "Via Cloudflare. " : "") +
          "Send an image of page " +
          page +
          " to Google Gemini? It includes every visible detail. Use a synthetic or fully redacted page only. Google may use free-tier inputs to improve services. API charges may apply. Cancel to stay local.",
      )
    )
      return;
    busy("Reading page " + page + " with Gemini…");
    notify();
    try {
      const body = await requestReading(result);
      previewGemini(body.result, body.model);
    } catch (e) {
      notify(e.message);
      window.scrollTo(0, 0);
    } finally {
      busy("");
    }
  };
}
function previewGemini(proposed, model) {
  const dialog = $("suggestions"),
    list = $("changes");
  list.replaceChildren();
  const options = [];
  const display = (v) =>
    Array.isArray(v) ? v.map((r) => r.join(" · ")).join("\n") : v;
  for (const k of [...Object.keys(labels), "items"]) {
    const next = proposed[k];
    if (!next.length || JSON.stringify(next) === JSON.stringify(data[k]))
      continue;
    const row = node("label");
    const toggle = node("input");
    toggle.type = "checkbox";
    toggle.value = k;
    const content = node("div");
    content.append(
      node("b", labels[k] || "Replace all line items"),
      node("small", "Current · " + (display(data[k]) || "Missing")),
      node("div", "Gemini · " + display(next)),
    );
    row.append(toggle, content);
    list.append(row);
    options.push(toggle);
  }
  if (!options.length)
    list.append(
      node("p", "No new non-empty suggestions. Verify the original manually."),
    );
  $("acceptAI").disabled = true;
  list.onchange = () =>
    ($("acceptAI").disabled = !options.some((x) => x.checked));
  $("acceptAI").onclick = () => {
    const selected = options.filter((x) => x.checked);
    if (!selected.length) return;
    for (const { value: k } of selected) {
      logChange(
        "Gemini · " + (labels[k] || "Line items"),
        display(data[k]),
        display(proposed[k]),
      );
      data[k] = structuredClone(proposed[k]);
      if (k === "currency") {
        data.gst = data.currency === "INR";
        data.detectedCurrency = ["USD", "EUR", "GBP", "CAD", "AUD"].includes(
          data.currency,
        )
          ? data.currency
          : undefined;
      }
    }
    current.audit.push({
      at: new Date().toISOString(),
      field: "Gemini suggestions applied",
      before: model,
      after: selected.map((x) => x.value).join(", "),
    });
    current.aiEdited = true;
    dialog.close();
    formFields();
  };
  dialog.showModal();
}
