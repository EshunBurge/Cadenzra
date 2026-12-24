/* Optional AI backend.
   A static site can't hold an API key safely, so AI calls go to a small server you deploy yourself
   (for example a Cloudflare Worker, like the one used by the Ramble Ventures dashboard).
   It must accept POST {prompt, data} with the user's Firebase token as "Authorization: Bearer ..." and return {text}. Leave empty to keep the built-in idea engine only. */
window.CADENZRA_AI_ENDPOINT = "https://cadenzra-ai.eshunburge.workers.dev";
