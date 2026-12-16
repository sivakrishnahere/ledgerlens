import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { extname } from "node:path";
import { execFile } from "node:child_process";

import { generate, parseResponse } from "./gemini-core.mjs";
export { parseResponse };
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".gz": "application/gzip",
  ".mp4": "video/mp4",
  ".txt": "text/plain",
};
export function serverFor(apiKey, send = fetch) {
  let working = false;
  return createServer(async (req, res) => {
    const host = "127.0.0.1:" + req.socket.localPort;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "frame-ancestors 'none'; base-uri 'none'; connect-src 'self' blob: data:",
    );
    function json(status, data) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }
    if (req.headers.host !== host) return json(403, { error: "Invalid host" });
    const path = req.url.split("?")[0];
    if (req.method === "GET") {
      const name = path === "/" ? "/index.html" : path;
      const type = mime[extname(name)];
      if (
        !type ||
        !/^\/(?:(?:assets|ocr)\/)?[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(name)
      )
        return json(404, { error: "Missing resource" });
      try {
        const file = await readFile(new URL("./dist" + name, import.meta.url));
        res.writeHead(200, { "Content-Type": type });
        res.end(
          name === "/index.html" && apiKey
            ? file
                .toString()
                .replace(
                  '<html lang="en">',
                  '<html lang="en" data-local-gemini="true">',
                )
            : file,
        );
      } catch {
        json(404, { error: "Build LedgerLens with npm run build first." });
      }
      return;
    }
    const pdf = req.headers["content-type"] === "application/pdf";
    const count = pdf ? Number(req.headers["x-page-count"]) : 0;
    if (
      path !== "/api/gemini" ||
      req.method !== "POST" ||
      req.headers.origin !== "http://" + host ||
      req.headers["x-ledgerlens"] !==
        (pdf ? "review-document" : "review-page") ||
      (pdf
        ? !Number.isInteger(count) || count < 1 || count > 40
        : req.headers["content-type"] !== "image/jpeg")
    )
      return json(403, {
        error: "Only the local review page may submit invoices.",
      });
    if (!apiKey)
      return json(503, { error: "Missing Gemini key. Restart the launcher." });
    if (working)
      return json(429, { error: "Another page is being read. Please wait." });
    working = true;
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > (pdf ? 12 * 1024 * 1024 : 6000000))
          return json(413, { error: "File too large." });
        chunks.push(chunk);
      }
      const image = Buffer.concat(chunks);
      if (
        pdf
          ? !image.subarray(0, 1024).includes("%PDF-")
          : image[0] !== 255 || image[1] !== 216 || image[2] !== 255
      )
        return json(400, { error: "Unexpected file format." });
      const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
      if (!/^gemini-[a-z0-9.-]+$/.test(model))
        return json(400, { error: "Check GEMINI_MODEL." });
      const response = await generate(apiKey, model, image, count, send);
      if (!response.ok)
        return json(502, {
          error:
            response.status === 429
              ? "Gemini quota or rate limit reached. Check AI Studio."
              : response.status === 404
                ? "Model unavailable. Check GEMINI_MODEL."
                : [400, 401, 403].includes(response.status)
                  ? "Google declined the request. Check your API key, permissions and model."
                  : "Gemini unavailable. Try later.",
        });
      const result = parseResponse(await response.json(), count);
      json(200, { result, model });
    } catch {
      json(502, {
        error:
          "Could not obtain a complete Gemini response. Check connectivity or retry. Local fields are unchanged.",
      });
    } finally {
      working = false;
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const local = process.argv.includes("--local");
  const key = local ? "" : process.env.GEMINI_API_KEY?.trim();
  delete process.env.GEMINI_API_KEY;
  if (!key && !local) {
    console.error(
      "Use Start LedgerLens.cmd or set GEMINI_API_KEY for this process.",
    );
    process.exit(1);
  }
  const server = serverFor(key);
  server.on("error", () => {
    console.error(
      "Cannot open port 4317. Close the previous LedgerLens window and retry.",
    );
    process.exitCode = 1;
  });
  server.listen(4317, "127.0.0.1", () => {
    const url = "http://127.0.0.1:4317/";
    console.log(
      "LedgerLens is running at " +
        url +
        "  Keep this window open. Press Ctrl+C to stop.",
    );
    if (process.argv.includes("--open") && process.platform === "win32")
      execFile("rundll32.exe", ["url.dll,FileProtocolHandler", url], () => {});
  });
}
