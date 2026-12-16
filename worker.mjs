import { Buffer } from "node:buffer";
import { generate, parseResponse } from "./gemini-core.mjs";
export const limits = { perIP: 3, daily: 20, gap: 10, bytes: 4194304 };
export function reserve(state, client, now) {
  const day = Math.floor(now / 86400000);
  const current = state?.day === day ? state : { day, total: 0, clients: {} };
  const used = current.clients[client] || { count: 0 };
  const reset = Math.ceil(((day + 1) * 86400000 - now) / 1000);
  if (current.total >= limits.daily || used.count >= limits.perIP)
    return {
      retry: reset,
      error:
        "Daily Gemini limit reached. Resets at midnight UTC. Local processing is still available.",
    };
  const wait = limits.gap - Math.floor((now - used.last) / 1000);
  if (wait > 0)
    return {
      retry: wait,
      error: "Please wait " + wait + " seconds before using Gemini again.",
    };
  current.clients[client] = { count: used.count + 1, last: now };
  current.total++;
  return {
    current,
    remaining: Math.min(
      limits.perIP - used.count - 1,
      limits.daily - current.total,
    ),
  };
}
export class InvoiceQuota {
  constructor(ctx) {
    this.storage = ctx.storage;
  }
  async fetch(request) {
    const client = await request.text();
    const result = await this.storage.transaction(async (tx) => {
      const { current, ...result } = reserve(
        await tx.get("daily"),
        client,
        Date.now(),
      );
      if (current) await tx.put("daily", current);
      return result;
    });
    return Response.json(result);
  }
}
async function clientID(ip, key) {
  const encoder = new TextEncoder();
  const signing = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    signing,
    encoder.encode(Math.floor(Date.now() / 86400000) + "|" + ip),
  );
  return Buffer.from(signature).toString("hex");
}
export async function handle(req, env, send = fetch) {
  const origin = req.headers.get("origin");
  const path = new URL(req.url).pathname;
  if (!env.SITE_ORIGIN || origin !== env.SITE_ORIGIN || path !== "/api/gemini")
    return new Response(null, { status: 403 });
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,X-LedgerLens,X-Page-Count",
    "Cache-Control": "no-store",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  const json = (status, body) => Response.json(body, { status, headers });
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method === "GET")
    return json(200, { enabled: !!env.GEMINI_API_KEY, limits });
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  if (!env.GEMINI_API_KEY)
    return json(503, {
      error: "Gemini is not configured. Use local processing.",
    });
  const type = req.headers.get("Content-Type");
  const pdf = type === "application/pdf";
  const count = pdf ? Number(req.headers.get("X-Page-Count")) : 0;
  if (
    req.headers.get("X-LedgerLens") !==
      (pdf ? "review-document" : "review-page") ||
    (pdf
      ? !Number.isInteger(count) || count < 1 || count > 40
      : type !== "image/jpeg")
  )
    return json(400, { error: "Expected a PDF or JPEG with review headers." });
  const size = Number(req.headers.get("Content-Length"));
  if (!size || size > limits.bytes)
    return json(413, { error: "The public Gemini limit is 4 MiB per upload." });
  const ip = req.headers.get("CF-Connecting-IP");
  if (!ip) return json(403, { error: "Unable to verify request." });
  try {
    const image = Buffer.from(await req.arrayBuffer());
    if (
      image.length !== size ||
      (pdf
        ? !image.subarray(0, 1024).includes("%PDF-")
        : image[0] !== 255 || image[1] !== 216 || image[2] !== 255)
    )
      return json(400, { error: "Unexpected file content." });
    const quota = env.QUOTA.get(env.QUOTA.idFromName("site"));
    const result = await quota.fetch("https://quota/reserve", {
      method: "POST",
      body: await clientID(ip, env.GEMINI_API_KEY),
    });
    if (!result.ok) throw Error();
    const usage = await result.json();
    if (usage.retry) {
      headers["Retry-After"] = String(usage.retry);
      return json(429, usage);
    }
    if (!Number.isInteger(usage.remaining)) throw Error();
    const model = "gemini-3.1-flash-lite";
    const response = await generate(
      env.GEMINI_API_KEY,
      model,
      image,
      count,
      send,
    );
    if (!response.ok)
      return json(502, {
        error:
          response.status === 429
            ? "Gemini provider quota reached."
            : "Gemini declined the request. Use local processing.",
      });
    return json(200, {
      model,
      result: parseResponse(await response.json(), count),
      remaining: usage.remaining,
    });
  } catch {
    return json(503, {
      error: "Unable to complete the Gemini reading. Use local processing.",
    });
  }
}
export default { fetch: (req, env) => handle(req, env) };
