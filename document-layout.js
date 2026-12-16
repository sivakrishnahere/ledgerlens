import { classify } from "./gst.js";
import { extract, check, key } from "./logic.js";
import { structure, trainLayout, matchLayout } from "./templates.js";

// Store a page map and ordered heading keywords, never the invoice's rows.
function signatures(texts) {
  return texts.map((text) => classify(text) + "|" + structure(text));
}
function validPlan(texts, plan) {
  if (
    !plan ||
    !Array.isArray(plan.groups) ||
    !plan.groups.length ||
    plan.groups.length > 12 ||
    !Array.isArray(plan.otherPages)
  )
    return false;
  const pages = [...plan.groups.flat(), ...plan.otherPages].sort(
    (a, b) => a - b,
  );
  return (
    pages.length === texts.length &&
    pages.every((n, i) => n === i + 1 && texts[i]?.trim()) &&
    plan.groups.every(
      (g) =>
        Array.isArray(g) && g.length && g.every((n, i) => !i || n > g[i - 1]),
    ) &&
    plan.otherPages.every((n) => {
      const text = texts[n - 1];
      return (
        /note/i.test(classify(text)) ||
        (!extract(text).data.number &&
          !/^(?:grand total|total\s*:|invoice number|tax invoice$)/im.test(
            text,
          ))
      );
    })
  );
}
export function localPlan(texts, plan) {
  if (!validPlan(texts, plan))
    throw Error(
      "Assign every page. Include invoice pages in their own groups and check any blank or unreadable pages.",
    );
  return {
    otherPages: plan.otherPages,
    groups: plan.groups.map((pages) => ({
      pages,
      reading: combinePages(texts, pages).reading,
    })),
  };
}
export function combinePages(texts, pages) {
  const headers = new Set(),
    ids = new Set(),
    suppliers = new Set();
  const lines = [];
  let totals = 0;
  for (const n of pages) {
    const text = texts[n - 1];
    if (!text?.trim() || /note/i.test(classify(text)))
      throw Error(
        "Page " + n + " is blank or a supporting note. Check the page group.",
      );
    const part = extract(text).data;
    if (part.number) ids.add(part.number.toUpperCase());
    if (part.vendor) suppliers.add(part.vendor.toLowerCase());
    const seenHere = new Set();
    for (const raw of text.split("\n")) {
      const line = raw.trim().replace(/\s+/g, " ");
      if (!line || /^(?:page\s*)?\d+\s*(?:of|\/)\s*\d+$/i.test(line)) continue;
      if (/^invoice\s*(?:no\.?|number|id|#)\s*[:#]?\s*[\w./-]+$/i.test(line)) {
        ids.add(
          line
            .replace(/^invoice\s*(?:no\.?|number|id|#)\s*[:#]?\s*/i, "")
            .toUpperCase(),
        );
      }
      if (
        /^(?:grand\s+)?total\s*:?\s*[$₹£€\d]/i.test(line) &&
        !/^grand total/i.test(line)
      )
        totals++;
      // Only collapse repeated header lines across pages. Identical purchases are real rows.
      if (
        /^(?:invoice|vendor|seller|supplier|currency|sold by|date|issued|issue date|due date|description|item\s+qty|tax invoice|bill of supply|ticket code)\b/i.test(
          line,
        )
      ) {
        if (headers.has(line)) continue;
        seenHere.add(line);
      }
      lines.push(line);
    }
    for (const h of seenHere) headers.add(h);
  }
  if (ids.size > 1 || suppliers.size > 1 || totals > 1)
    throw Error(
      "Several invoice IDs, suppliers or total sections were found. Review them as separate invoices.",
    );
  const text = lines.join("\n");
  return { text, reading: extract(text) };
}
export function teachDocument(texts, plan, index, verified) {
  if (!validPlan(texts, plan) || !plan.groups[index])
    throw Error(
      "Check all invoice and supporting pages before saving this layout.",
    );
  const { text, reading } = combinePages(texts, plan.groups[index]);
  const template = trainLayout(text, reading, verified);
  template.document = {
    groups: plan.groups,
    otherPages: plan.otherPages,
    index,
    signatures: signatures(texts),
  };
  return template;
}
export function matchDocument(templates, texts) {
  const signature = JSON.stringify(signatures(texts));
  const candidates = templates.filter(
    (t) =>
      t.document &&
      JSON.stringify(t.document.signatures) === signature &&
      validPlan(texts, t.document),
  );
  if (!candidates.length) return null;
  const plan = candidates[0].document;
  if (
    candidates.some(
      (t) =>
        JSON.stringify([t.document.groups, t.document.otherPages]) !==
        JSON.stringify([plan.groups, plan.otherPages]),
    )
  )
    return null;
  const ids = new Set(),
    groups = [];
  let learned = false;
  for (const [index, pages] of plan.groups.entries()) {
    let combined;
    try {
      combined = combinePages(texts, pages);
    } catch {
      return null;
    }
    const { text, reading } = combined;
    const saved = candidates.filter((t) => t.document.index === index);
    const hit = matchLayout(saved, text, reading);
    if (saved.length && !hit) return null;
    if (hit) learned = true;
    // Independent companion invoices still need their own valid local reading and review.
    const out = hit?.reading || reading;
    if (
      !hit &&
      (out.block ||
        check(out.data).length ||
        out.warnings.some((w) =>
          /multiple values|ambiguous|conflicting|possible adjustment/i.test(w),
        ))
    )
      return null;
    const id = key(out.data);
    if (ids.has(id)) return null;
    ids.add(id);
    if (
      texts.some(
        (t) => /credit note/i.test(classify(t)) && t.includes(out.data.number),
      )
    )
      out.block = "Related credit note found. Reconcile before recording.";
    groups.push({ pages, reading: out, trained: !!hit });
  }
  return learned ? { groups, otherPages: plan.otherPages } : null;
}
