import * as pdf from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker } from "tesseract.js";
pdf.GlobalWorkerOptions.workerSrc = worker;
import { classify } from "./gst.js";
let engine;
const indexes = new WeakMap();
async function recognize(canvas) {
  const base = new URL("./ocr/", document.baseURI).href;
  engine ??= createWorker("eng", 1, {
    workerPath: base + "worker.min.js",
    corePath: base + "tesseract-core-lstm.wasm.js",
    langPath: base.slice(0, -1),
  });
  try {
    return (await (await engine).recognize(canvas)).data.text;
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
    row.parts.push({ x, value: item.str.trim() });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.value)
        .join(" "),
    )
    .join("\n");
}
export async function read(file, force = false, selected = 0) {
  if (file.size > 12 * 1024 * 1024) throw Error("Choose a file under 12 MB.");
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  let pages = [],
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
          const raw = lines((await page.getTextContent()).items);
          pages.push({
            raw,
            kind: classify(raw),
            total: raw.match(/^Grand Total\s*([₹$]?[\d, .]+)/im)?.[1] || "",
          });
        }
        indexes.set(file, pages);
      }
      pageNumber =
        selected ||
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
  if (force || text.trim().length < 35) {
    text = await recognize(canvas);
    ocr = true;
  }
  return { canvas, text, ocr, pages, pageNumber };
}
