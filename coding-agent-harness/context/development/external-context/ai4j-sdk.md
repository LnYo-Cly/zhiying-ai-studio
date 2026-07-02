# 外部仓开发上下文：ai4j SDK / External Development Context: ai4j SDK

Context Doc Type: external-development-context
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: high

## Index Links

| Service Profile | Source Pack | Integration Contracts | Last Verified | Confidence |
| --- | --- | --- | --- | --- |
| `coding-agent-harness/context/architecture/service-catalog.md#ai4j-sdk` | N/A - first-party repo link only | N/A - Java SDK dependency, not an HTTP contract in this repo | 2026-07-02 | high |

## Development Use

`ai4j` 是用户 `LnYo-Cly` 自有并持续维护的 Java AI SDK。知影后端规划使用 Java 17 + Spring Boot 3 + ai4j；实现后端前不要把 ai4j 当成普通稳定第三方库处理，先看该仓最新 README/docs-site/模块能力。

当前对知影的含义：

- 后端 AI 能力优先经 ai4j 接入，尤其 Chat / Responses / Embedding / Rerank / Audio / Image / Realtime / RAG / Agent。
- M1 视频生成仍按现有 Chatfire `/v1/videos` 契约推进；如果 ai4j 后续新增 VideoService，再评估把 Seedance/Kling 适配器从直连 HTTP 切到 ai4j。
- 三视图/参考图等图片能力优先看 ai4j Image service，而不是在知影里自造 SDK 层。
- ai4j 是快变 first-party dependency；每次后端实现前都要确认最新模块、artifact 坐标和示例。

## Do Not Assume

- 不要假设当前已存在 VideoService；实现视频适配器前必须重查 ai4j 当前代码/文档。
- 不要在知影里复制 ai4j 已经提供的 Chat/Image/RAG/Agent 抽象。
- 不要固定旧版本号；以 ai4j 仓最新 Maven/module 文档为准。
- 不要把 ai4j 源码拷进本仓；通过 Maven dependency 或明确的本地开发路径集成。

## Mocks / Stubs

| Scenario | Stub / Mock | Command or Path | Source Evidence |
| --- | --- | --- | --- |
| Backend not created | Keep ai4j as documented planned dependency only | `README.md`, this file | current repo state |
| Image generation adapter | Mock ai4j Image service boundary until backend exists | future backend tests | ai4j README/services list |
| Video service unavailable | Use Chatfire direct HTTP adapter | `coding-agent-harness/context/integrations/chatfire-video-api.md` | current M1 plan |

## Cross-Repo Debug Notes

1. If a backend task needs ai4j, first inspect `https://github.com/LnYo-Cly/ai4j` or the local ai4j checkout if the user provides one.
2. Prefer official ai4j modules/artifacts over custom wrappers in知影.
3. If ai4j runtime behavior conflicts with cached docs, trust ai4j source/runtime and update this context.
4. Keep video generation decoupled behind知影 adapter interfaces so later ai4j VideoService adoption is one adapter swap.

## Source Evidence

- User statement in current thread: ai4j is the user's maintained SDK and will receive new capabilities quickly.
- GitHub repo: https://github.com/LnYo-Cly/ai4j
- ai4j README describes JDK8+ Java AI Agentic SDK, multi-module SDK, supported services and platforms.

## Placement Rule

本文件只写知影开发时如何看待 ai4j 这个 first-party external repo。HTTP payload/auth/error contract 仍放 `context/integrations/`；ai4j 自身实现细节留在 ai4j 仓。
