# 服务目录 / Service Catalog

Context Doc Type: service-catalog
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: high

## Services

| Service Key | Service / Component | Owner | Repo / Path | Responsibility | Interfaces | Data Owned | Dependencies | Service Profile | Development Context | Source Pack | Contract Index | Source Evidence | Last Verified | Stale After | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| web | Next.js frontend | project | `web/` | 知影工作台 UI 原型 | Browser UI | UI state only | Chatfire via future backend/API adapter | internal-app | `coding-agent-harness/context/development/codebase-map.md` | n/a | n/a | `web/package.json` | 2026-07-02 | 2026-10-02 | high |
| ai4j-sdk | ai4j Java AI SDK | user / LnYo-Cly | `https://github.com/LnYo-Cly/ai4j` | First-party maintained Java AI SDK for Chat/Responses/Embedding/Rerank/Audio/Image/Realtime/RAG/Agent; backend should track latest SDK docs before implementation | Maven artifacts / Java API | SDK source and docs | upstream model providers | first-party-external-repo | `coding-agent-harness/context/development/external-context/ai4j-sdk.md` | n/a | n/a | `https://github.com/LnYo-Cly/ai4j` | 2026-07-02 | 2026-08-02 | high |
| chatfire | Chatfire API | external vendor | `https://api.chatfire.cn/doc` | OpenAI-compatible API aggregation; M1 uses video create/query for Seedance + Kling | HTTPS API | External generation task/video URLs | Seedance, Kling, vendor account/key | third-party-api | `coding-agent-harness/context/development/external-context/chatfire-api.md` | n/a | `coding-agent-harness/context/integrations/chatfire-video-api.md` | `https://api.chatfire.cn/doc` | 2026-07-02 | 2026-08-02 | medium |
| epay | Trovebox 易支付 | user-owned payment service | `https://pay.trovebox.online/` | Future payment gateway for WeChat/Alipay checkout, membership purchase, credits recharge, and async payment callback | HTTPS API / callback | payment orders and callback status | WeChat, Alipay | user-owned-external-service | `coding-agent-harness/context/development/external-context/epay-payment.md` | n/a | `coding-agent-harness/context/integrations/epay-payment-api.md` | user-provided endpoint | 2026-07-02 | 2026-09-02 | medium |
| backend | Planned Spring Boot backend | project | `backend/` (not created) | Planned API proxy/persistence/orchestration layer | TBD | TBD | first-party ai4j SDK, Chatfire | planned-internal-service | n/a | n/a | n/a | `README.md` | 2026-07-02 | 2026-10-02 | medium |

## Boundary Rule

Payload、auth、error code、event schema 放 `coding-agent-harness/context/integrations/`。本表只放责任和跳转。
