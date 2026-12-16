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
        fn({
          delete: () => {},
          get: () => structuredClone(state),
          put: (_, v) => (state = v),
        }),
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
test("one IP can make 20 requests per rolling hour, even across UTC midnight", () => {
  const start = 86400000 - 90000;
  let r = reserve(null, "a", start);
  assert.equal(r.remaining, 19);
  assert.equal(reserve(r.current, "a", start + 1000).retry, 9);
  for (let i = 1; i < 20; i++) {
    r = reserve(r.current, "a", start + i * 10000);
    assert.equal(r.remaining, 19 - i);
  }
  const blocked = reserve(r.current, "a", start + 200000);
  assert.equal(blocked.retry, 3400);
  assert.equal(blocked.remaining, 0);
  assert.equal(reserve(r.current, "b", start + 3599999).retry, 1);
  const next = reserve(r.current, "b", start + 3600000);
  assert.equal(next.remaining, 0);
  assert.equal(reserve(next.current, "c", start + 3600001).retry, 10);
  assert.equal(reserve(next.current, "a", start + 7200000).remaining, 19);
});
test("old daily cap does not block the new limit and multiple IPs share 20", () => {
  let r = reserve({ day: 0, total: 20, clients: {} }, "a", 0);
  assert.equal(r.remaining, 19);
  for (let i = 1; i < 20; i++) r = reserve(r.current, "client" + i, 0);
  assert.equal(reserve(r.current, "different", 1).retry, 3600);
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
  assert.equal(out.remaining, 19);
  assert.equal(out.result.invoices[0].result.number, "A");
  assert(!JSON.stringify(out).includes(env.GEMINI_API_KEY));
  assert.equal((await handle(request(), env, fake)).status, 429);
  assert.equal(calls, 1);
});
