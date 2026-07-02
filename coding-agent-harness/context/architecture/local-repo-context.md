# 本仓上下文 / Local Repo Context

Context Doc Type: local-repo-context
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: high

## Responsibility

`zhiying` 是知影的独立产品仓，职责是实现个人 AI 影视 / 短剧 / 漫剧创作工作台。当前 m1 只验证一致性垂直切片：角色卡 + 场景卡资产注入、Seedance + Kling 两模型适配、首尾帧链接、快选 UX。

本仓不自研生成模型，不做平台分发，不把业务绑定到单一模型。外部模型只通过适配器接入。

## Main Components

| Component | Path | Responsibility | Source Evidence | Last Verified | Confidence |
| --- | --- | --- | --- | --- | --- |
| Product context pack | `docs/project-context/` | 产品边界、领域模型、架构、路线图、证据 | `docs/project-context/README.md` | 2026-07-02 | high |
| Web app | `web/` | Next.js 前端工作台原型 | `web/package.json`, `web/app/page.tsx` | 2026-07-02 | high |
| Harness | `coding-agent-harness/` | Agent 任务、证据、回归和外部资料治理 | `coding-agent-harness/harness.yaml` | 2026-07-02 | high |
| Backend | `backend/` | 规划中的 Java 17 + Spring Boot 3 + ai4j 服务端 | `README.md` | 2026-07-02 | medium |

## External Dependencies

| Dependency | Why It Matters | Architecture Link | Integration Link | Development Link |
| --- | --- | --- | --- | --- |
| ai4j SDK | 用户自有并持续维护的 Java AI SDK；后端规划核心 SDK，能力变化优先看该仓最新文档 | `README.md` | n/a | `coding-agent-harness/context/development/external-context/ai4j-sdk.md` |
| Chatfire API | M1 视频模型中转；验证 Seedance + Kling 适配器 | `docs/project-context/10-foundation/architecture.md` | `coding-agent-harness/context/integrations/chatfire-video-api.md` | `coding-agent-harness/context/development/external-context/chatfire-api.md` |
| Seedance | M1 目标视频模型之一 | `docs/project-context/30-roadmap/milestones/m1-consistency-slice/00-overview.md` | `coding-agent-harness/context/integrations/chatfire-video-api.md` | `coding-agent-harness/context/development/external-context/chatfire-api.md` |
| Kling | M1 目标视频模型之一 | `docs/project-context/30-roadmap/milestones/m1-consistency-slice/00-overview.md` | `coding-agent-harness/context/integrations/chatfire-video-api.md` | `coding-agent-harness/context/development/external-context/chatfire-api.md` |
