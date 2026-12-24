// Cadenzra AI proxy for Cloudflare Workers.
// The site posts {prompt} here; this calls Claude with your secret key and returns {text}.
// Setup, from the worker/ folder:
//   1. npx wrangler deploy
//   2. npx wrangler secret put ANTHROPIC_API_KEY
//   3. Put the worker URL in js/config.js as window.CADENZRA_AI_ENDPOINT
// ALLOWED_ORIGINS stops other websites using this from a browser. Scripts can fake an origin, so the
// rate limits in wrangler.jsonc and a spend limit in the Claude Console are what cap the cost.
const ALLOWED_ORIGINS = [
  "https://cadenzra.com",
  "https://www.cadenzra.com",
  "https://cadenzra.eshunburge.workers.dev",
  "http://localhost:8000",
];
const MODEL = "claude-sonnet-5-5";
const MAX_PROMPT = 24000; // characters

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST" || !allowed) return json({ error: "Not allowed" }, 403, cors);

    if (!env.ANTHROPIC_API_KEY) return json({ error: "AI is not set up yet" }, 503, cors);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const perVisitor = await env.VISITOR_LIMIT.limit({ key: ip });
    if (!perVisitor.success) return json({ error: "Too many requests. Try again in a minute." }, 429, cors);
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

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, "content-type": "application/json" } });
}
