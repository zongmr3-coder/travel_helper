# Roam Guide / Dify Integration

## Recommended app

Use a Dify Chatflow app for the first production version. It keeps a multi-turn conversation while leaving room for retrieval, structured planning, and external travel tools.

## Input variables

- `departure_city`: 用户从哪里出发
- `destination`: 想去哪里；允许为空，让助手先反问
- `trip_days`: 旅行天数
- `budget`: 每人预算
- `travel_style`: 松弛、徒步、美食、亲子、摄影等
- `travelers`: 同行人信息
- `must_have`: 必须包含的体验
- `avoid`: 不想要的内容

## Suggested Chatflow

1. Start: 接收用户消息和上述旅行变量
2. LLM: 提取或补全目的地、天数、预算、节奏
3. Question Classifier: 判断是“探索目的地”“修改草案”“生成完整行程”还是“追问细节”
4. Knowledge Retrieval: 检索目的地攻略、交通、住宿和餐厅资料
5. Tool/API: 接入天气、地图、交通或酒店服务；没有真实工具时先返回待确认项
6. LLM: 生成结构化旅行草案
7. Answer: 用短段落 + 每日节点 + 预算摘要输出，并保留下一步建议

## Frontend contract

The page sends this payload to the server-side proxy:

```json
{
  "query": "这个周末想去温泉，节奏慢一点",
  "inputs": {
    "destination": "长野 · 日本",
    "trip_days": 3,
    "budget": "未设置",
    "travel_style": "松弛、少换酒店、有一顿值得吃的饭"
  },
  "user": "roam-demo-user",
  "response_mode": "streaming",
  "conversation_id": ""
}
```

Set `window.ROAM_ASSISTANT_CONFIG.mode` to `dify` and point `endpoint` at the proxy route. The frontend already handles both JSON responses and Dify SSE streaming responses.

Keep the Dify API key in the backend proxy. Do not place it in `travel-assistant.js` or any browser bundle.

## Cloudflare Pages deployment

The repository supports two deployment modes:

- Local Node mode: run `server.mjs` for static files and the Dify proxy.
- Cloudflare Pages mode: serve `index.html` and use `functions/api/dify/chat.js` as the Dify proxy.

For Cloudflare Pages, configure the project with the repository root as the output directory. No framework build step is required; a blank build command or `exit 0` is sufficient for this static page.

Add these variables in Cloudflare Pages settings under **Settings → Variables and Secrets**:

```text
DIFY_BASE_URL=https://your-public-dify-domain.example.com/v1
DIFY_API_KEY=your-dify-api-key
```

`DIFY_BASE_URL` must be a publicly reachable HTTPS address. `127.0.0.1` and `localhost` only point to the machine running the request and cannot be used by Cloudflare Pages Functions to access a local Dify installation.
