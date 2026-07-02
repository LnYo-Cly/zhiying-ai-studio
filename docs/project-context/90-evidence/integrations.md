# 集成 / API 配置(证据层 · 非规范)

> 2026-07-02。外部服务事实 + 凭证位置。模型能力见 `ai-stack-capabilities.md`。

## ai4j —— 用户自有并持续维护的 Java AI SDK(核心依赖)
- 用户说明:这是用户本人维护的 SDK；后续新能力会优先快速同步到该项目，知影后端实现前必须重新确认最新 ai4j 文档/代码。
- 仓库:https://github.com/LnYo-Cly/ai4j ;坐标 `io.github.lnyo-cly:ai4j`(Spring 用 `ai4j-spring-boot-starter`,多模块用 `ai4j-bom`);最新 v2.2.0;JDK8+。
- 已有 service:**Chat / Responses / Embedding / Rerank / Audio / Image / Realtime** + RAG / 统一 VectorStore(Pinecone/Qdrant/pgvector/Milvus)/ MCP / Agent Runtime / ChatMemory / Tool Call / 联网增强。
- 平台:OpenAI(及兼容,如 chatfire)/ Zhipu / DeepSeek / Moonshot / Hunyuan / Lingyi / Ollama / MiniMax / Baichuan / Doubao / Jina。
- **无 Video service(`/v1/videos`)→ 知影 TODO**:用户日后在 ai4j 加 video service,Seedance 适配器再从 chatfire 直连切到 ai4j。
- **m1 用法**:三视图图片生成走 **ai4j Image service**(经 chatfire 或其他 OpenAI 兼容图模型);Chat/Embedding/RAG 留给 m2+(拆镜 / 世界书)。

## 视频生成 — chatfire(中转站,m1 直连)
- 端点:`https://api.chatfire.cn/`,兼容 OpenAI `/v1/videos`。
- 模型:`doubao-seedance-1-0-pro-fast_480p`(豆包 Seedance,480p fast),¥0.03/秒。
- 凭证:`.env` → `CHATFIRE_API_KEY`(已 gitignore)。⚠️ key 曾入对话,建议 dev 完轮换。
- v1:Seedance 适配器(G2-F2)走 chatfire 直连 HTTP;日后切 ai4j VideoService(见上 TODO)。

## 待接(m1 之后 / 需凭证)
- **Kling 适配器(G2-F3)**:需可灵开放平台 API 凭证。
- **图片模型选定**:三视图走 ai4j Image service,具体图模型(chatfire 上的 gpt-image / nano-banana / 即梦图)m1 先定一个最低成本。
