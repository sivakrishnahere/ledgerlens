import { check, labels } from "./logic.js";
export function compareReadings(local, proposed, multiplePages = false) {
  const data = structuredClone(local);
  const used = [],
    conflicts = [],
    fallback = [];
  for (const k of [...Object.keys(labels), "items"]) {
    const v = proposed[k];
    // A first-page subtotal or partial item table cannot stand in for a whole document.
    if (multiplePages && ["items", "tax", "total", "subtotal"].includes(k)) {
      if (local[k]?.length && JSON.stringify(local[k]) !== JSON.stringify(v))
        conflicts.push(k);
      data[k] = structuredClone(v);
      if (v?.length) used.push(k);
      continue;
    }
    if (!v?.length) {
      if (local[k]?.length) fallback.push(k);
      continue;
    }
    if (
      k === "items" &&
      v.some((row) => row.some((cell) => !cell)) &&
      local.items.length
    ) {
      fallback.push(k);
      continue;
    }
    if (local[k]?.length && JSON.stringify(local[k]) !== JSON.stringify(v))
      conflicts.push(k);
    data[k] = structuredClone(v);
    used.push(k);
  }
  if (data.currency === "INR") {
    data.gst = true;
  } else if (["USD", "EUR", "CAD", "GBP", "AUD"].includes(data.currency)) {
    data.gst = false;
    data.detectedCurrency = data.currency;
  }
  // Keep a complete balanced local extraction if replacing it introduces failures.
  if (!multiplePages && check(local).length === 0 && check(data).length > 0)
    return {
      data: structuredClone(local),
      used: [],
      conflicts,
      fallback,
      retained: true,
    };
  return { data, used, conflicts, fallback, retained: false };
}
