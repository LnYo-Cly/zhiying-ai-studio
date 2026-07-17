# 集成 / API 配置(证据层 · 非规范)

> 2026-07-17。外部服务事实 + 凭证位置。模型能力见 `ai-stack-capabilities.md`。

## ai4j —— 用户自有并持续维护的 Java AI SDK(核心依赖)
- 用户说明:这是用户本人维护的 SDK；后续新能力会优先快速同步到该项目，知影后端实现前必须重新确认最新 ai4j 文档/代码。
- 仓库:https://github.com/LnYo-Cly/ai4j ;坐标 `io.github.lnyo-cly:ai4j`(Spring 用 `ai4j-spring-boot-starter`,多模块用 `ai4j-bom`);本地当前源码版本为 v2.4.0，最终本地安装版本由用户在后端接入前确认;JDK8+。
- 当前源码已有 service:**Chat / Responses / Embedding / Rerank / Audio / Image / Realtime / Video** + RAG / 统一 VectorStore(Pinecone/Qdrant/pgvector/Milvus)/ MCP / Agent Runtime / ChatMemory / Tool Call / 联网增强。
- starter 同时提供 Boot 2 `spring.factories` 和 Boot 3 `AutoConfiguration.imports` 自动配置入口；POM 中的 Boot 2.3.12 是 starter 构建基线，不是消费方只能使用 Boot 2 的限制。
- 平台:OpenAI(及兼容,如 chatfire)/ Zhipu / DeepSeek / Moonshot / Hunyuan / Lingyi / Ollama / MiniMax / Baichuan / Doubao / Jina。
- Video service 当前由 `IVideoService`/`OpenAiVideoService` 提供，支持 OpenAI 兼容的 `/v1/videos`；知影只保留 `ai4j.version` 属性，等待用户最终本地安装版本后启用 starter profile。
- **m1 用法**:三视图图片生成和视频生成都经 **ai4j service**;Chat/Embedding/RAG 留给 m2+(拆镜 / 世界书)。

## 视频生成 provider — chatfire(由 ai4j 配置管理)
- 端点:`https://api.chatfire.cn/`,兼容 OpenAI `/v1/videos`；知影业务层不直接发 HTTP。
- 模型:`doubao-seedance-1-0-pro-fast_480p`(豆包 Seedance,480p fast),¥0.03/秒。
- 凭证:`.env` → `CHATFIRE_API_KEY`(已 gitignore)。⚠️ key 曾入对话,建议 dev 完轮换。
- v1:Seedance 适配器通过 ai4j VideoService 调用配置好的 provider；Kling 使用同一模型中立边界。

## 待接(m1 之后 / 需凭证)
- **Kling 适配器(G2-F3)**:需可灵开放平台 API 凭证。
- **图片模型选定**:三视图走 ai4j Image service,具体图模型(chatfire 上的 gpt-image / nano-banana / 即梦图)m1 先定一个最低成本。
