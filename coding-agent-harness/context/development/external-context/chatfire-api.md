# 外部服务开发上下文：chatfire / External Development Context: chatfire

Context Doc Type: external-development-context
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: medium

## Index Links

| Service Profile | Source Pack | Integration Contracts | Last Verified | Confidence |
| --- | --- | --- | --- | --- |
| `coding-agent-harness/context/architecture/service-catalog.md#chatfire` | N/A - only 1 public docs entry | `coding-agent-harness/context/integrations/chatfire-video-api.md` | 2026-07-02 | medium |

## Development Use

Chatfire 是当前 M1 的外部模型中转服务。开发时只依赖公开文档中的视频任务创建/查询事实；不要把控制台账号、密钥、价格截图或私有素材写入仓库。

Rules:

- Base URL: `https://api.chatfire.cn`（OpenAI 兼容迁移路径是把 `https://api.openai.com` 换成该域名）。
- Auth: `Authorization: Bearer <token>`。
- M1 优先使用 OpenAI Videos 风格：`POST /v1/videos` + `GET /v1/videos/{id}`。
- Seedance 兼容接口需要额外关注 headers：`x-base-url: volc`、`input-reference-format: b64`。
- 首帧、首尾帧、参考图是互斥场景；不要在同一次请求里混用。
- 轮询查询直到 `status` 终态，再读取 `video_url`。
- 生成 API 可能产生费用；本地测试默认 mock，只有明确需要 L3-live 才打真实请求。

## Do Not Assume

- Do not assume every model supports the same `seconds`/`size`/reference fields.
- Do not assume returned `video_url` is permanent; treat it as generated artifact URL with possible expiry.
- Do not assume live credentials are present; read only from environment at runtime.
- Do not assume Chatfire pricing/model ids are stable; re-check docs before paid runs.

## Mocks / Stubs

| Scenario | Stub / Mock | Command or Path | Source Evidence |
| --- | --- | --- | --- |
| Create video queued | Return `{ id, object: "video", status: "queued", created_at }` from adapter test/mock | future adapter test | Chatfire create examples |
| Query video completed | Return `{ id, object: "video", status: "completed", progress: 100, video_url, created_at }` | future adapter test | Chatfire query examples |
| No live key | Skip or mock live generation when `CHATFIRE_API_KEY` is missing | runtime env guard | `.env.example` |

## Cross-Repo Debug Notes

1. Confirm local adapter payload first; do not retry paid calls blindly.
2. If create fails, compare adapter-selected fields with `coding-agent-harness/context/integrations/chatfire-video-api.md`.
3. If query never completes, record task id/status and stop; do not infinite-poll.
4. If docs conflict with runtime, trust runtime and update this file with evidence.

## Source Evidence

- Chatfire docs entry: https://api.chatfire.cn/doc
- Seedance OpenAI video create: https://oneapis.apifox.cn/369966278e0
- Seedance OpenAI video query: https://oneapis.apifox.cn/369966279e0
- Kling OpenAI video create: https://oneapis.apifox.cn/386953776e0
- Kling OpenAI video query: https://oneapis.apifox.cn/386953778e0
- Legacy/official-style Seedance create: https://oneapis.apifox.cn/315186397e0
- Legacy/official-style Seedance query: https://oneapis.apifox.cn/315186399e0

## Placement Rule

本文件只写本仓开发、测试、调试 Chatfire 时需要的上下文。服务职责放 `context/architecture`，接口字段和 schema 放 `context/integrations`。
