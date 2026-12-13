// Cadenzra AI proxy for Cloudflare Workers.
// The site posts {prompt} here; this calls Claude with your secret key and returns {text}.
// Setup:
//   1. npm create cloudflare@latest cadenzra-ai   (choose "Hello World" Worker), replace its src/index.js with this file
//   2. npx wrangler secret put ANTHROPIC_API_KEY
//   3. npx wrangler deploy
//   4. Paste the worker URL into js/config.js as window.CADENZRA_AI_ENDPOINT
// Set ALLOWED_ORIGINS below to your real site(s) so other sites can't spend your key.
const ALLOWED_ORIGINS = ["https://eshunburge.github.io", "http://localhost:8000"];
const MODEL = "claude-sonnet-5-5";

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

    let body;
    try { body = await request.json(); } catch { return json({ error: "Bad JSON" }, 400, cors); }
    const prompt = String(body.prompt || "").slice(0, 12000);
    if (!prompt) return json({ error: "Missing prompt" }, 400, cors);

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 3000, messages: [{ role: "user", content: prompt }] }),
    });
    if (!r.ok) return json({ error: "AI request failed (" + r.status + ")" }, 502, cors);
    const data = await r.json();
    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    return json({ text }, 200, cors);
  },
};

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, "content-type": "application/json" } });
}
