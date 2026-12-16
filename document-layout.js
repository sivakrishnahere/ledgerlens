import { classify } from "./gst.js";
import { extract, check, key } from "./logic.js";
import {
  structure,
  trainLayout,
  matchLayout,
  headingStructure,
} from "./templates.js";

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
    const pageReading = extract(text);
    const part = pageReading.data;
    const purchases = new Set(pageReading.sources.items || []);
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
        !purchases.has(line) &&
        (/^(?:invoice|vendor|seller|supplier|currency|sold by|date|issued|issue date|due date|description|item\s+qty|tax invoice|bill of supply|ticket code)\b/i.test(
          line,
        ) ||
          (/\b(?:qty|quantity)\b/i.test(line) &&
            /\b(?:unit|rate|price|amount)\b/i.test(line) &&
            !/\d/.test(line)))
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
  template.document.flexible = plan.groups.flatMap((pages, i) => {
    if (!repeatable(template.document, pages, i)) return [];
    try {
      const source = i === index ? reading : combinePages(texts, pages).reading;
      return checkContinuation(texts, pages, source) ? [i] : [];
    } catch {
      return [];
    }
  });
  return template;
}
function repeatable(doc, group, index) {
  if (group.length < 3 || group.some((n, i) => n !== group[0] + i))
    return false;
  if (doc.flexible && !doc.flexible.includes(index)) return false;
  const middle = doc.signatures.slice(group[0], group.at(-1) - 1);
  return (
    middle.every((s) => s === middle[0]) &&
    !/\b(?:subtotal|payable|balance|note)\b/i.test(middle[0])
  );
}
export function flexibleLayout(doc) {
  return doc?.groups?.some((g, i) => repeatable(doc, g, i));
}
// A taught group has fixed boundaries. Only its interior item pages can repeat.
// Map the suffix as a unit so later fee invoices and notes retain their roles.
function resizedPlans(template, incoming, texts) {
  const doc = template.document;
  if (!doc?.signatures || !Array.isArray(doc.groups)) return [];
  const delta = incoming.length - doc.signatures.length;
  if (!delta)
    return incoming.every((s, i) => s === doc.signatures[i]) &&
      validPlan(texts, doc)
      ? [template]
      : [];
  const matches = [];
  for (const [index, group] of doc.groups.entries()) {
    if (group.length + delta < 2 || !repeatable(doc, group, index)) continue;
    const start = group[0],
      end = group.at(-1);
    const middle = doc.signatures.slice(start, end - 1);
    const expanded = [
      ...doc.signatures.slice(0, start),
      ...Array(middle.length + delta).fill(middle[0]),
      ...doc.signatures.slice(end - 1),
    ];
    if (incoming.some((s, i) => s !== expanded[i])) continue;
    const shift = (n) => (n >= end ? n + delta : n);
    const pages = Array.from(
      { length: group.length + delta },
      (_, i) => start + i,
    );
    const plan = {
      ...doc,
      groups: doc.groups.map((g, i) => (i === index ? pages : g.map(shift))),
      otherPages: doc.otherPages.map(shift),
      resized: index,
    };
    if (validPlan(texts, plan)) matches.push({ ...template, document: plan });
  }
  return matches;
}
function checkContinuation(texts, pages, reading) {
  // One distinct line of item evidence per continuation page, including identical purchases.
  const sources = new Map();
  for (const line of reading.sources.items || [])
    sources.set(line, (sources.get(line) || 0) + 1);
  for (const [i, n] of pages.entries()) {
    const text = texts[n - 1];
    const marker = text.match(
      /^\s*(?:page\s*)?(\d+)\s*(?:of|\/)\s*(\d+)\s*$/im,
    );
    if (
      marker &&
      !(+marker[1] === i + 1 && +marker[2] === pages.length) &&
      !(+marker[1] === n && +marker[2] === texts.length)
    )
      return false;
    const interior = i > 0 && i < pages.length - 1;
    if (
      interior &&
      /\b(?:credit note|debit note|grand total|amount due|invoice total|sub\s*total)\b|^\s*total\s*[:₹$\d]/im.test(
        text,
      )
    )
      return false;
    let found = false;
    for (const raw of text.split("\n")) {
      const line = raw.trim().replace(/\s+/g, " ");
      if (sources.get(line) > 0) {
        sources.set(line, sources.get(line) - 1);
        found = true;
      }
    }
    if (interior && !found) return false;
  }
  return true;
}
// A one-page sample has no page map. Accept a longer file only if the
// original field and table rules fit one continuous invoice, end to end.
function matchSingleAcrossPages(templates, texts) {
  const singles = templates.filter((t) => !t.document);
  if (!singles.length || texts.length < 2 || texts.length > 40) return null;
  const pages = texts.map((_, i) => i + 1);
  if (
    texts.some(
      (text, i) =>
        !text.trim() ||
        /\b(?:credit note|debit note|purchase receipt note|brought forward|carried forward)\b/i.test(
          text,
        ) ||
        (i < texts.length - 1 &&
          /^\s*(?:grand total|invoice total|sub\s*total|amount due|balance due|total)\s*[:₹$£€\d]/im.test(
            text,
          )),
    )
  )
    return null;
  let combined;
  try {
    combined = combinePages(texts, pages);
  } catch {
    return null;
  }
  const { text, reading } = combined;
  if (!checkContinuation(texts, pages, reading)) return null;
  // Words like "tax" in new product descriptions do not change table headings.
  const headingsOnly = headingStructure(text, reading);
  const hit = matchLayout(
    singles.map((t) =>
      t.headings && t.headings === headingsOnly
        ? { ...t, signature: structure(text) }
        : t,
    ),
    text,
    reading,
  );
  if (!hit) return null;
  const out = hit.reading;
  const includesLine = (raw, line) =>
    line && raw.split("\n").some((r) => r.trim().replace(/\s+/g, " ") === line);
  if (
    !includesLine(texts[0], out.sources.number) ||
    !includesLine(texts.at(-1), out.sources.total)
  )
    return null;
  // The final balance alone cannot establish which invoice a loose page belongs to.
  const headings = (raw) =>
    raw
      .split("\n")
      .map((line) => line.trim().toLowerCase().replace(/\s+/g, " "))
      .filter(
        (line) =>
          /\b(?:qty|quantity|description|unit price)\b/.test(line) &&
          !/\d/.test(line),
      );
  const firstHeaders = new Set(headings(texts[0]));
  for (const page of texts.slice(1)) {
    const repeated = headings(page);
    if (repeated.some((line) => !firstHeaders.has(line))) return null;
    if (
      !repeated.length &&
      !includesLine(page, out.sources.number) &&
      !/^\s*(?:page\s*)?\d+\s*(?:of|\/)\s*\d+\s*$/im.test(page)
    )
      return null;
  }
  out.warnings.push(
    "Matched a single-page layout across " +
      pages.length +
      " pages. Verify continuation rows and the final total.",
  );
  return { groups: [{ pages, reading: out, trained: true }], otherPages: [] };
}
export function matchDocument(templates, texts) {
  const incoming = signatures(texts);
  let candidates = templates.flatMap((t) => resizedPlans(t, incoming, texts));
  // Prefer an explicitly taught size over an inferred repeat.
  if (candidates.some((t) => t.document.resized === undefined))
    candidates = candidates.filter((t) => t.document.resized === undefined);
  if (!candidates.length) return matchSingleAcrossPages(templates, texts);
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
    const resized = plan.resized === index;
    if (resized && !checkContinuation(texts, pages, reading)) return null;
    // All page signatures were checked above. Repeating a table may repeat keywords
    // in the joined text. Keep all learned labels, supplier and arithmetic checks.
    let saved = candidates
      .filter((t) => t.document.index === index)
      .map((t) => (resized ? { ...t, signature: structure(text) } : t));
    if (resized) {
      // The same supplier may have been taught on two different file lengths.
      saved = [
        ...new Map(
          saved.map((t) => [
            JSON.stringify([t.vendor, t.currency, t.rules]),
            t,
          ]),
        ).values(),
      ];
    }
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
    if (resized)
      out.warnings.push(
        "Page count changed. Check continuation rows and the final total.",
      );
    groups.push({ pages, reading: out, trained: !!hit });
  }
  return learned ? { groups, otherPages: plan.otherPages } : null;
}
