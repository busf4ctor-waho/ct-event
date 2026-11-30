const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 3000;
const MAX_PROMPT_LENGTH = 4000;
const MODEL_LIST = [
  { id: "openai/gpt-4.1-mini", name: "GPT-4.1 Mini" },
  { id: "anthropic/claude-sonnet-4", name: "Claude Sonnet 4" },
  { id: "google/gemini-2.5-flash", name: "Gemini 2.5 Flash" },
];
const PUBLIC_DIR = path.join(__dirname, "public");

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(data));
}

async function readJsonBody(request) {
  const chunks = [];
  let length = 0;

  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_PROMPT_LENGTH + 1000) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function extractContent(data) {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("");
  }
  return "";
}

async function requestModel(model, prompt, { apiKey, fetchImpl }) {
  try {
    const response = await fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "http-referer": process.env.OPENROUTER_SITE_URL || "http://localhost:3000",
        "x-title": process.env.OPENROUTER_APP_NAME || "OpenRouter Model Comparison",
      },
      body: JSON.stringify({
        model: model.id,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(60_000),
    });

    const data = await response.json();
    if (!response.ok) {
      const message = data.error?.message || `OpenRouter returned HTTP ${response.status}.`;
      return { ...model, ok: false, error: message };
    }

    const content = extractContent(data);
    if (!content) {
      return { ...model, ok: false, error: "The model returned an empty response." };
    }
    return { ...model, ok: true, content };
  } catch (error) {
    const message = error.name === "TimeoutError"
      ? "The request timed out after 60 seconds."
      : error.message || "The request failed.";
    return { ...model, ok: false, error: message };
  }
}

function createServer({
  apiKey = process.env.OPENROUTER_API_KEY,
  fetchImpl = globalThis.fetch,
} = {}) {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");

    if (request.method === "GET" && url.pathname === "/") {
      try {
        const html = await readFile(path.join(PUBLIC_DIR, "index.html"));
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(html);
      } catch {
        sendJson(response, 500, { error: "Unable to load the app." });
      }
      return;
    }

    const assets = {
      "/app.js": "application/javascript; charset=utf-8",
      "/styles.css": "text/css; charset=utf-8",
    };
    if (request.method === "GET" && assets[url.pathname]) {
      try {
        const file = await readFile(path.join(PUBLIC_DIR, url.pathname.slice(1)));
        response.writeHead(200, { "content-type": assets[url.pathname] });
        response.end(file);
      } catch {
        sendJson(response, 404, { error: "Asset not found." });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/compare") {
      if (!apiKey) {
        sendJson(response, 503, { error: "Set OPENROUTER_API_KEY before starting the app." });
        return;
      }

      try {
        const body = await readJsonBody(request);
        const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
        if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
          sendJson(response, 400, {
            error: `Enter a prompt between 1 and ${MAX_PROMPT_LENGTH} characters.`,
          });
          return;
        }

        const results = await Promise.all(
          MODEL_LIST.map((model) => requestModel(model, prompt, { apiKey, fetchImpl })),
        );
        sendJson(response, 200, { results });
      } catch (error) {
        sendJson(response, error.statusCode || 500, {
          error: error.statusCode ? error.message : "Unable to process the comparison.",
        });
      }
      return;
    }

    sendJson(response, 404, { error: "Not found." });
  });
}

if (require.main === module) {
  createServer().listen(PORT, () => {
    console.log(`OpenRouter Model Comparison is running at http://localhost:${PORT}`);
  });
}

module.exports = { createServer, MODEL_LIST };
