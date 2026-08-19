import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { extname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";

const root = fileURLToPath(new URL(".", import.meta.url));

try {
  const envFile = await readFile(join(root, ".env.local"), "utf8");
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {
  // Environment variables can also be provided by the shell or deployment platform.
}

const port = Number(process.env.PORT || 3000);
const difyBaseUrl = (process.env.DIFY_BASE_URL || "http://127.0.0.1/v1").replace(/\/$/, "");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function proxyDify(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  if (!process.env.DIFY_API_KEY) {
    sendJson(res, 500, { error: "DIFY_API_KEY is not configured on the server" });
    return;
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body" });
    return;
  }

  try {
    const upstream = await fetch(`${difyBaseUrl}/chat-messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.DIFY_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    if (body.response_mode === "streaming") {
      const raw = await upstream.text();
      let answer = "";
      let conversationId = "";
      let workflowError = "";

      for (const line of raw.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;

        try {
          const event = JSON.parse(payload);
          conversationId = event.conversation_id || conversationId;
          if (event.event === "message" || event.event === "agent_message") {
            answer += event.answer || event.text || "";
          }
          if (event.event === "node_finished" && event.data?.outputs?.answer) {
            answer = event.data.outputs.answer;
          }
          if (event.event === "workflow_finished" && event.data?.outputs?.answer) {
            answer = event.data.outputs.answer;
          }
          if (event.event === "workflow_finished" && event.data?.status === "failed") {
            workflowError = event.data.error || "Dify workflow failed";
          }
        } catch {
          // Ignore ping frames and incomplete event payloads.
        }
      }

      res.writeHead(upstream.ok && !workflowError ? 200 : 502, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*"
      });
      res.end(JSON.stringify({ answer, conversation_id: conversationId, error: workflowError || undefined }));
      return;
    }

    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") || "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
      Connection: "keep-alive"
    });

    if (upstream.body) Readable.fromWeb(upstream.body).pipe(res);
    else res.end();
  } catch (error) {
    sendJson(res, 502, { error: "Dify is unavailable", detail: error.message });
  }
}

async function serveStatic(req, res) {
  const requestPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const requested = requestPath === "/" ? "/travel-direction-2.html" : requestPath;
  const filePath = normalize(join(root, requested));
  const relativePath = relative(root, filePath);

  if (relativePath.startsWith("..") || relativePath.includes(`..${process.platform === "win32" ? "\\" : "/"}`)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error("Not a file");
    res.writeHead(200, { "Content-Type": mimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream" });
    createReadStream(filePath).pipe(res);
  } catch {
    if (existsSync(join(root, "travel-direction-2.html"))) {
      const html = await readFile(join(root, "travel-direction-2.html"));
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
    } else {
      sendJson(res, 404, { error: "Not Found" });
    }
  }
}

const server = createServer((req, res) => {
  if (req.url?.startsWith("/api/dify/chat")) {
    proxyDify(req, res);
    return;
  }
  serveStatic(req, res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Roam Guide running at http://127.0.0.1:${port}`);
  console.log(`Dify endpoint: ${difyBaseUrl}/chat-messages`);
});
