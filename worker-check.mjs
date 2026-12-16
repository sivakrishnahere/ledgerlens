import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import assert from "node:assert/strict";
const out = await build({
  entryPoints: ["worker.mjs"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const origin = "https://sivakrishnahere.github.io";
let calls = 0;
const invoice = {
  pages: [1],
  vendor: "Demo",
  number: "123",
  issued: "",
  due: "",
  currency: "USD",
  items: [],
  subtotal: "",
  tax: "",
  total: "",
};
const mf = new Miniflare(
  convertV4MiniflareOptions({
    workers: [
      {
        name: "ledger-check",
        unsafeEphemeralDurableObjects: true,
        modules: true,
        script: out.outputFiles[0].text,
        compatibilityDate: "2026-01-15",
        compatibilityFlags: ["nodejs_compat"],
        bindings: { SITE_ORIGIN: origin, GEMINI_API_KEY: "synthetic" },
        durableObjects: {
          QUOTA: { className: "InvoiceQuota", useSQLite: true },
        },
        outboundService: async (req) => {
          assert.equal(
            new URL(req.url).hostname,
            "generativelanguage.googleapis.com",
          );
          calls++;
          return Response.json({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        invoices: [invoice],
                        otherPages: [],
                      }),
                    },
                  ],
                },
              },
            ],
          });
        },
      },
    ],
  }),
);
try {
  const send = () =>
    mf.dispatchFetch("https://worker.test/api/gemini", {
      method: "POST",
      headers: {
        origin,
        "CF-Connecting-IP": "192.0.2.3",
        "Content-Type": "application/pdf",
        "X-LedgerLens": "review-document",
        "X-Page-Count": "1",
      },
      body: "%PDF-1.5 synthetic",
    });
  const results = await Promise.all([send(), send(), send()]);
  console.log(
    results.map((x) => x.status),
    calls,
  );
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 429, 429]);
  assert.equal(calls, 1);
} finally {
  await mf.dispose();
}
