// Cadenzra AI proxy for Cloudflare Workers.
// The site posts {prompt} here with the user's Firebase sign-in token; this checks the token,
// calls Claude with your secret key and returns {text}.
// Setup, from the worker/ folder:
//   1. npx wrangler deploy
//   2. npx wrangler secret put ANTHROPIC_API_KEY
//   3. Put the worker URL in js/config.js as window.CADENZRA_AI_ENDPOINT
// ALLOWED_ORIGINS stops other websites using this from a browser. Anyone can still create an account,
// so the rate limits in wrangler.jsonc and a spend limit in the Claude Console are what cap the cost.
const ALLOWED_ORIGINS = [
  "https://cadenzra.com",
  "https://www.cadenzra.com",
  "https://cadenzra.eshunburge.workers.dev",
  "http://localhost:8000",
];
const FIREBASE_PROJECT = "aquanauts-46de3"; // same as projectId in js/fb.js
const MODEL = "claude-sonnet-5-5";
const MAX_PROMPT = 24000; // characters

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST" || !allowed) return json({ error: "Not allowed" }, 403, cors);

    if (!env.ANTHROPIC_API_KEY) return json({ error: "AI is not set up yet" }, 503, cors);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const perAddress = await env.VISITOR_LIMIT.limit({ key: "ip:" + ip });
    if (!perAddress.success) return json({ error: "Too many requests. Try again in a minute." }, 429, cors);

    let uid;
    try { uid = await signedInUser(request.headers.get("Authorization")); }
    catch { return json({ error: "Could not check your sign-in" }, 503, cors); }
    if (!uid) return json({ error: "Sign in to use AI writing" }, 401, cors);

    const perUser = await env.VISITOR_LIMIT.limit({ key: "user:" + uid });
    if (!perUser.success) return json({ error: "Too many requests. Try again in a minute." }, 429, cors);
    const overall = await env.TOTAL_LIMIT.limit({ key: "all" });
    if (!overall.success) return json({ error: "Too many requests. Try again in a minute." }, 429, cors);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Bad JSON" }, 400, cors); }
    const prompt = String((body && body.prompt) || "");
    if (!prompt) return json({ error: "Missing prompt" }, 400, cors);
    if (prompt.length > MAX_PROMPT) return json({ error: "Prompt too long" }, 413, cors);

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 8000, output_config: { effort: "low" }, messages: [{ role: "user", content: prompt }] }),
    });
    if (!r.ok) return json({ error: "AI request failed (" + r.status + ")" }, 502, cors);
    const data = await r.json();
    // Thinking counts toward max_tokens, and a cut-off or declined reply is not usable JSON.
    if (data.stop_reason !== "end_turn") return json({ error: "AI reply incomplete (" + data.stop_reason + ")" }, 502, cors);
    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    return json({ text }, 200, cors);
  },
};

// Returns the user id from a valid Firebase ID token, or null. Throws if Google's keys can't be loaded.
// Rules: https://firebase.google.com/docs/auth/admin/verify-id-tokens
async function signedInUser(header) {
  const match = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(header || "");
  if (!match) return null;
  let head, claims, signature;
  try {
    head = JSON.parse(new TextDecoder().decode(fromBase64Url(match[1])));
    claims = JSON.parse(new TextDecoder().decode(fromBase64Url(match[2])));
    signature = fromBase64Url(match[3]);
  } catch { return null; }
  if (!head || !claims || head.alg !== "RS256" || typeof head.kid !== "string") return null;

  const now = Date.now() / 1000, skew = 60;
  const current = claims.exp > now && claims.iat <= now + skew && claims.auth_time <= now + skew;
  const ours = claims.aud === FIREBASE_PROJECT && claims.iss === "https://securetoken.google.com/" + FIREBASE_PROJECT;
  const person = typeof claims.sub === "string" && claims.sub !== "" &&
    !(claims.firebase && claims.firebase.sign_in_provider === "anonymous");
  if (!current || !ours || !person) return null;

  const jwk = (await googleKeys()).find(k => k.kid === head.kid);
  if (!jwk) return null;
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
  const signed = new TextEncoder().encode(match[1] + "." + match[2]);
  return (await crypto.subtle.verify(algorithm, key, signature, signed)) ? claims.sub : null;
}

// Google's public signing keys, kept for as long as Google says they are fresh.
let keyCache = { keys: [], until: 0 };
async function googleKeys() {
  if (Date.now() < keyCache.until) return keyCache.keys;
  const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!r.ok) throw new Error("keys " + r.status);
  const fresh = /max-age=(\d+)/.exec(r.headers.get("Cache-Control") || "");
  const age = Number(r.headers.get("Age")) || 0;
  const seconds = Math.max(60, (fresh ? Number(fresh[1]) : 300) - age);
  keyCache = { keys: (await r.json()).keys, until: Date.now() + seconds * 1000 };
  return keyCache.keys;
}

function fromBase64Url(s) {
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, "content-type": "application/json" } });
}
