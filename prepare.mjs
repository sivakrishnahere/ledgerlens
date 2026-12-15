import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/ocr", { recursive: true });
for (const path of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0/eng.traineddata.gz",
]) {
  copyFileSync("node_modules/" + path, "public/ocr/" + path.split("/").pop());
}
copyFileSync("demo.mp4", "public/demo.mp4");
