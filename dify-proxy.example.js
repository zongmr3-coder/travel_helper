// Example server-side bridge. Never expose DIFY_API_KEY in browser code.
// Run this logic inside your existing backend or serverless function.
export async function postDifyChat(request) {
  const body = await request.json();
  const response = await fetch(`${process.env.DIFY_BASE_URL || "https://api.dify.ai/v1"}/chat-messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.DIFY_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  return new Response(response.body, {
    status: response.status,
    headers: {
      "Content-Type": response.headers.get("Content-Type") || "text/event-stream"
    }
  });
}
