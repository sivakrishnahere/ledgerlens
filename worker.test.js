import test from "node:test";
import assert from "node:assert/strict";
import { handle, InvoiceQuota, reserve, limits } from "./worker.mjs";
const origin = "https://sivakrishnahere.github.io";
const path = "https://example.workers.dev/api/gemini";
const body = "%PDF-1.5 synthetic";
function request(headers = {}, data = body) {
  return new Request(path, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/pdf",
      "X-Page-Count": "1",
      "Content-Length": String(data.length),
      "X-LedgerLens": "review-document",
      "CF-Connecting-IP": "192.0.2.2",
      ...headers,
    },
    body: data,
  });
}
function makeEnv() {
  let state;
  const obj = new InvoiceQuota({
    storage: {
      transaction: (fn) =>
        fn({ get: () => structuredClone(state), put: (_, v) => (state = v) }),
    },
  });
  return {
    SITE_ORIGIN: origin,
    GEMINI_API_KEY: "test-only-key",
    QUOTA: {
      idFromName: (v) => v,
      get: () => ({ fetch: (url, opts) => obj.fetch(new Request(url, opts)) }),
    },
  };
}
test("worker limits per client, all clients and resets at UTC midnight", () => {
  let value = reserve(null, "a", 0);
  assert.equal(value.remaining, 2);
  assert.equal(reserve(value.current, "a", 1000).retry, 9);
  for (let i = 1; i <= 2; i++) value = reserve(value.current, "a", 10000 * i);
  assert.ok(reserve(value.current, "a", 35000).retry);
  for (let i = 0; i < 17; i++)
    value = reserve(value.current, "other" + i, 40000);
  assert.equal(value.remaining, 0);
  assert.ok(reserve(value.current, "new", 50000).retry);
  assert.equal(reserve(value.current, "new", 86400000).remaining, 2);
});
test("wrong origins, size, file type, missing key and missing quota fail closed", async () => {
  const env = makeEnv();
  let calls = 0;
  const fake = () => {
    calls++;
    throw Error();
  };
  assert.equal(
    (await handle(request({ Origin: "https://wrong.example" }), env, fake))
      .status,
    403,
  );
  assert.equal(
    (
      await handle(
        request({ "Content-Length": String(limits.bytes + 1) }),
        env,
        fake,
      )
    ).status,
    413,
  );
  assert.equal((await handle(request({}, "no PDF"), env, fake)).status, 400);
  assert.equal(
    (await handle(request(), { ...env, GEMINI_API_KEY: "" }, fake)).status,
    503,
  );
  assert.equal(
    (await handle(request(), { ...env, QUOTA: null }, fake)).status,
    503,
  );
  assert.equal(calls, 0);
});
test("CORS status, consented PDF and second request blocked before provider", async () => {
  const env = makeEnv();
  const status = await handle(new Request(path, { headers: { origin } }), env);
  assert.equal(status.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal((await status.json()).enabled, true);
  const preflight = await handle(
    new Request(path, { method: "OPTIONS", headers: { origin } }),
    env,
  );
  assert.equal(preflight.status, 204);
  let calls = 0;
  const fake = async (url, opts) => {
    calls++;
    assert.equal(opts.headers["x-goog-api-key"], env.GEMINI_API_KEY);
    const payload = JSON.parse(opts.body);
    assert.equal(
      payload.contents[0].parts[1].inlineData.mimeType,
      "application/pdf",
    );
    const invoice = {
      vendor: "Example",
      number: "A",
      issued: "",
      due: "",
      currency: "USD",
      subtotal: "",
      tax: "",
      total: "",
      items: [],
      pages: [1],
    };
    return Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { text: JSON.stringify({ invoices: [invoice], otherPages: [] }) },
            ],
          },
        },
      ],
    });
  };
  const ok = await handle(request(), env, fake);
  assert.equal(ok.status, 200);
  const out = await ok.json();
  assert.equal(out.remaining, 2);
  assert.equal(out.result.invoices[0].result.number, "A");
  assert(!JSON.stringify(out).includes(env.GEMINI_API_KEY));
  assert.equal((await handle(request(), env, fake)).status, 429);
  assert.equal(calls, 1);
});
