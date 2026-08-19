function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function extractAnswer(raw) {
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
      // Ignore non-JSON ping frames.
    }
  }

  return { answer, conversationId, workflowError };
}

export async function onRequestPost({ request, env }) {
  if (!env.DIFY_API_KEY) {
    return json({ error: "DIFY_API_KEY is not configured" }, 500);
  }

  const difyBaseUrl = (env.DIFY_BASE_URL || "").replace(/\/$/, "");
  if (!difyBaseUrl) {
    return json({ error: "DIFY_BASE_URL is not configured" }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  try {
    const upstream = await fetch(`${difyBaseUrl}/chat-messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.DIFY_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    const raw = await upstream.text();
    if (!upstream.ok) {
      return json({ error: "Dify request failed", detail: raw }, upstream.status);
    }

    if (body.response_mode === "streaming" || raw.includes("data:")) {
      const result = extractAnswer(raw);
      if (result.workflowError) {
        return json({ error: result.workflowError, answer: result.answer }, 502);
      }
      return json({
        answer: result.answer || "我已经收到你的需求。",
        conversation_id: result.conversationId
      });
    }

    try {
      return json(JSON.parse(raw), upstream.status);
    } catch {
      return json({ answer: raw }, upstream.status);
    }
  } catch (error) {
    return json({ error: "Dify is unavailable", detail: error.message }, 502);
  }
}
