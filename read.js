import * as pdf from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker } from "tesseract.js";
pdf.GlobalWorkerOptions.workerSrc = worker;
import { classify } from "./gst.js";
let engine;
const indexes = new WeakMap();
async function recognize(canvas, enhance) {
  const base = new URL("./ocr/", document.baseURI).href;
  engine ??= createWorker("eng", 1, {
    workerPath: base + "worker.min.js",
    corePath: base + "tesseract-core-lstm.wasm.js",
    langPath: base.slice(0, -1),
  });
  try {
    let input = canvas;
    if (enhance) {
      input = document.createElement("canvas");
      input.width = canvas.width;
      input.height = canvas.height;
      const ctx = input.getContext("2d");
      ctx.filter = "grayscale(1) contrast(1.65)";
      ctx.drawImage(canvas, 0, 0);
    }
    const { data } = await (
      await engine
    ).recognize(input, {}, { text: true, blocks: true });
    const boxes = (data.blocks || []).flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.map((l) => ({ line: l.text.trim(), ...l.bbox })),
      ),
    );
    return { text: data.text, boxes };
  } catch (e) {
    engine = undefined;
    throw e;
  }
}
function lines(items) {
  const rows = [];
  for (const item of items.filter((x) => x.str?.trim())) {
    const [, , , , x, y] = item.transform;
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({
      x,
      width: item.width,
      height: item.height,
      value: item.str.trim(),
    });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) => ({
      line: r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.value)
        .join(" "),
      rect: [
        Math.min(...r.parts.map((p) => p.x)),
        r.y - 3,
        Math.max(...r.parts.map((p) => p.x + p.width)),
        r.y + Math.max(...r.parts.map((p) => p.height)),
      ],
    }));
}
export async function pdfCount(file) {
  if (file.size > 12 * 1024 * 1024) throw Error("Choose a file under 12 MB.");
  const doc = await pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  }).promise;
  try {
    if (doc.numPages > 40)
      throw Error("Split files longer than 40 pages into smaller bundles.");
    return doc.numPages;
  } finally {
    await doc.destroy();
  }
}
export async function read(file, force = false, selected = 0, onRendered) {
  if (file.size > 12 * 1024 * 1024) throw Error("Choose a file under 12 MB.");
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  let boxes = [],
    pdfBoxes = [],
    pages = [],
    pageNumber = 1;
  let text = "",
    ocr = false;
  if (/\.pdf$/i.test(file.name)) {
    const doc = await pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      isEvalSupported: false,
    }).promise;
    try {
      if (doc.numPages > 40)
        throw Error("Split files longer than 40 pages into smaller bundles.");
      pages = indexes.get(file);
      if (!pages) {
        pages = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          const grouped = lines((await page.getTextContent()).items);
          const raw = grouped.map((g) => g.line).join("\n");
          pages.push({
            raw,
            grouped,
            kind: classify(raw),
            total:
              raw.match(/^TOTAL:\s*.*?((?:₹|INR)\s*[\d,.]+)\s*$/im)?.[1] ||
              raw.match(/^TOTAL\s+Rs.*?(Rs\.?\s*[\d,.]+)\s*$/im)?.[1] ||
              raw.match(/^Grand Total\s*([₹$]?[\d, .]+)/im)?.[1] ||
              "",
          });
        }
        indexes.set(file, pages);
      }
      pageNumber =
        selected ||
        pages.findIndex(
          (p) =>
            /tax invoice/i.test(p.raw) &&
            /\bHSN\b/i.test(p.raw) &&
            /unit price/i.test(p.raw),
        ) + 1 ||
        pages.findIndex(
          (p) =>
            /^Tax Invoice$/i.test(p.kind) && /Product Title Qty/i.test(p.raw),
        ) + 1 ||
        pages.findIndex((p) => /^(?:Tax )?Invoice$/i.test(p.kind)) + 1 ||
        1;
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({
        scale: Math.min(2.6, 2600 / Math.max(...page.view.map(Math.abs))),
      });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: ctx, viewport }).promise;
      text = pages[pageNumber - 1].raw;
      boxes = pdfBoxes = pages[pageNumber - 1].grouped.map((g) => {
        const [a, b, c, d] = viewport.convertToViewportRectangle(g.rect);
        return {
          line: g.line,
          x0: Math.min(a, c),
          y0: Math.min(b, d),
          x1: Math.max(a, c),
          y1: Math.max(b, d),
        };
      });
    } finally {
      await doc.destroy();
    }
  } else {
    if (!/\.(png|jpe?g)$/i.test(file.name))
      throw Error("Choose PDF, JPG or PNG.");
    const image = await createImageBitmap(file);
    const scale = Math.min(2, 2500 / Math.max(image.width, image.height));
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
  }
  const cloudRead = onRendered?.({ canvas, text, pages, pageNumber });
  let ocrFailed = false;
  if (force || text.trim().length < 35) {
    try {
      ({ text, boxes } = await recognize(canvas, force === "enhance"));
      ocr = true;
    } catch (err) {
      if (force) throw err;
      ocrFailed = true;
    }
  }
  await cloudRead;
  return { canvas, text, ocr, pages, pageNumber, boxes, pdfBoxes, ocrFailed };
}
