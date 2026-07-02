# API 契约：Chatfire Video API / API Contract: Chatfire Video API

Context Doc Type: api-contract
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: medium

## Contract Type

API - third-party HTTPS video generation/query contract.

## Index Links

| Service Profile | Development Context | Contract Index | Last Verified | Confidence |
| --- | --- | --- | --- | --- |
| `coding-agent-harness/context/architecture/service-catalog.md#chatfire` | `coding-agent-harness/context/development/external-context/chatfire-api.md` | `coding-agent-harness/context/integrations/README.md` | 2026-07-02 | medium |

## Purpose

M1 用 Chatfire 作为外部视频模型中转层，验证同一份知影资产能翻译成 Seedance + Kling 请求，并通过任务查询拿到生成视频。

## Auth

Use header only; never commit the token.

```http
Authorization: Bearer <token>
```

## Endpoints

| Method | Path | Purpose | Request Payload | Response Payload | Errors | Source Evidence | Last Verified | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| POST | `/v1/videos` | Create OpenAI-style video task for Seedance/Kling | `multipart/form-data` with `model`, `prompt`, optional duration/size/reference fields | queued video task with `id`, `object`, `status`, `created_at` | HTTP/API error; model-specific validation failure | https://oneapis.apifox.cn/369966278e0 , https://oneapis.apifox.cn/386953776e0 | 2026-07-02 | medium |
| GET | `/v1/videos/{id}` | Query OpenAI-style video task | path `id` | completed task may include `progress` and `video_url` | unknown id, not ready, expired artifact URL | https://oneapis.apifox.cn/369966279e0 , https://oneapis.apifox.cn/386953778e0 | 2026-07-02 | medium |
| POST | `/api/v3/contents/generations/tasks` | Legacy/official-style Seedance task create | JSON content array with text/image_url plus generation options | task `id` | model/field validation failure | https://oneapis.apifox.cn/315186397e0 | 2026-07-02 | medium |
| GET | `/api/v3/contents/generations/tasks/{task_id}` | Legacy/official-style Seedance task query | path `task_id` | `status`, `content.video_url`, usage/timestamps | unknown task, pending/failed task | https://oneapis.apifox.cn/315186399e0 | 2026-07-02 | medium |

## Payload

### Create `/v1/videos`

Common form fields observed in docs:

| Field | Meaning for Zhiying | Notes |
| --- | --- | --- |
| `model` | Adapter-selected model id | Required by adapter, not core asset model |
| `prompt` | Shot prompt generated from storyboard + asset refs | Keep model-neutral before adapter translation |
| `seconds` | Clip duration | M1 likely 5-15s |
| `size` | Output size/ratio | Validate per model |
| `input_reference` | Reference images | Seedance docs mention 1-4 reference images for reference mode |
| `first_frame_image` | Previous locked tail frame or initial frame | Do not mix with incompatible reference mode |
| `last_frame_image` | Optional target tail frame | For first-tail-frame mode |
| `video` | Existing video reference | Seen on Kling example; adapter-specific |

Seedance create example also includes headers `x-base-url: volc` and `input-reference-format: b64`.

Expected queued response shape:

```json
{ "id": "...", "object": "video", "status": "queued", "created_at": 1764240518 }
```

Expected terminal success query shape:

```json
{ "id": "...", "object": "video", "status": "completed", "progress": 100, "video_url": "https://...", "created_at": 1761809514 }
```

### Adapter Boundary

- Core domain stores `Character` / `Scene` / `StoryboardShot` / locked tail frame.
- Adapter decides concrete `model`, form fields, headers, and reference mode.
- Core must not branch on Chatfire private headers except through an adapter implementation.

## Errors

Confirmed error schema was not visible in the rendered public snippets. Until runtime verification exists:

- Treat non-2xx as failed generation setup.
- Treat missing `id` on create as contract failure.
- Treat missing `video_url` on terminal success as contract failure.
- Cap polling retries; on timeout, stop and hand task to user instead of infinite polling.

## Contract Tests

| Test | Command / Path | Expected Result |
| --- | --- | --- |
| Mock create maps asset refs to multipart payload | future adapter unit/self-check | Payload has `model`, `prompt`, exactly one reference mode |
| Mock query handles completion | future adapter unit/self-check | Completed response extracts `video_url` |
| Live smoke create/query | manual L3-live only with `CHATFIRE_API_KEY` and budget approval | `id` returned then `video_url` returned or failure recorded |

## Source Evidence

- Chatfire docs entry: https://api.chatfire.cn/doc
- Seedance create/query: https://oneapis.apifox.cn/369966278e0 , https://oneapis.apifox.cn/369966279e0
- Kling create/query: https://oneapis.apifox.cn/386953776e0 , https://oneapis.apifox.cn/386953778e0
- Legacy Seedance task API: https://oneapis.apifox.cn/315186397e0 , https://oneapis.apifox.cn/315186399e0

## Residuals

| ID | Issue | Owner | Status |
| --- | --- | --- | --- |
| CF-001 | Field-level required/optional rules are not fully visible from copied text; verify with one dry-run or Apifox schema before implementing live adapter. | project | open |
| CF-002 | Model ids/pricing change often; re-check docs before any paid run. | project | open |

## Placement Rule

本文件只写 Chatfire Video API 契约。服务职责放 `context/architecture`，本地 mock/stub/debug 放 `context/development`。
