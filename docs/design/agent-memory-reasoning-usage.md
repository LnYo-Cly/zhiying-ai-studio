# Agent 上下文压缩、跨会话记忆、思考等级与用量展示设计

> 状态：设计已裁决（2026-11-13，owner 采纳 §8 全部推荐项），**未实现**。本文是路线 Y3（矩阵 G6 / G7 / G8 / E3）的落地依据。
> 读者：负责拆实现 PR 的工程师，以及逐条裁决 §8 未决点的 owner。
> 范围：G6（上下文压缩 + 跨会话记忆 + `memory_search`）、G7/E3（思考等级）、G8（用量展示）。
> 不在本文：E4（截断终态）与附件图片（Y3-1）；只在 §3.5 说明接口边界，不重复设计。
> 硬约束：模型中立（核心流程不认识任何厂商私有字段）；仓库将公开（不出现私有主机、密钥、内网地址）；
> 面向企业团队（多租户隔离、用户可查看/可删除）。

本文所有 `文件:行号` 都在写作时用 `grep -n` / `sed -n` 对照工作树原文核对过；核对命令见 §9。
ai4j 的结论来自本地 Maven 仓库的 `ai4j-agent-2.8.1-sources.jar` / `ai4j-2.8.1-sources.jar` / `ai4j-harness-2.8.1-sources.jar`
（版本由 `backend/pom.xml:33-37` 声明，坐标 `io.github.lnyo-cly:ai4j*`，均为公开构件）。

---

## 0. 结论速览

| 主题 | 结论 | 落地包 |
|---|---|---|
| 现状：会话落库 | 两层：业务表 `agent_session` / `agent_message` / `agent_run`（`V7`，`V16` 改名）；ai4j 运行态快照整行 JSON 存 `ai4j_agent_session.snapshot_json`（`V8`） | — |
| 现状：`InMemoryAgentMemory` | **每轮新建对象**，内容由 `ai4j_agent_session` 快照恢复；不存在按会话常驻的 Java 对象 | — |
| 现状：历史回灌 | 靠 ai4j 快照里的 memory items 回灌；**没有任何输入长度上限**（无 `contextProjector`、无 `contextBudget`、无 `compactPolicy`） | — |
| 现状：推理展示 | `reasoning.delta` → `parts_json` 的 `reasoning` part → 前端 `Reasoning` 组件，已可见可折叠 | — |
| 现状：用量 | 后台有 per-call 汇总，但**缓存字段恒为 0**；前端只有一个「上次请求输入 Token」上下文环；`ai-elements/context.tsx` 全仓无引用 | — |
| G6 压缩 | 用 ai4j `CompactPolicy` 接口，但**触发器自己实现成按 token 估算**；摘要调用走宿主端口计费；**不要直接用 `LlmCompactPolicy` 的失败兜底** | PR2 |
| G6 记忆 | **项目级**（project/workspace 内跨会话共享），PostgreSQL `pg_trgm` 检索，v1 不引入 pgvector；新增 `memory_search` 工具；用户可列出/删除 | PR3 |
| E3/G7 思考等级 | 4 档 `OFF/LOW/MEDIUM/HIGH`；能力声明放 `ai_model_catalog.metadata_json.reasoning`；按协议映射 `reasoning_effort` / `thinking`；不支持即不发参数 | PR4 |
| G8 用量 | 每回合在消息尾部、每会话在会话头部展示 input/output/cache read/cache write，并展示本回合扣的积分；**不展示 USD** | PR1 |
| 依赖顺序 | PR1（用量落库）→ PR4（思考等级）→ PR2（压缩）→ PR3（记忆）；PR2/PR3 可换序，均依赖 PR1 的计量 | §7 |

---

## 1. 现状核对（代码证据）

### 1.1 会话如何落库（V7）

会话是**双写**结构：业务可读的脸在 `agent_session` / `agent_message` / `agent_run`，模型真正读的上下文在 ai4j 的整行快照表。

**业务表**（迁移 `V7__create_agent_sessions.sql`，`V16` 统一改名）：

| 表 | 定义 | 关键点 |
|---|---|---|
| `agent_session` | `V7__create_agent_sessions.sql:3-27`（原名 `zy_agent_sessions`，`V16__rename_tables_by_domain.sql:17`） | 唯一索引 `(user_id, workspace_id) where status='active'`（`:22-24`）：一个用户在一个画布只有一个活跃会话；`ai4j_session_id` 列（`:13`）是通向 ai4j 快照的外键 |
| `agent_message` | `V7__create_agent_sessions.sql:29-42`（`V16:18`） | `content_json` + `parts_json`（`V28__agent_trace_span_and_message_parts.sql:3-4` 补列）+ `token_input` / `token_output`（`V7:35-36`） |
| `agent_run` | `V7__create_agent_sessions.sql:44-61`（`V16:19`） | 回合状态机；`result_json` 存 `ai4jSessionId`、`runtime` 等 |
| `agent_user_question` | `V7__create_agent_sessions.sql:63-77`（`V16:20`） | `ask_user` 持久化 |
| `agent_memory_snapshot` | `V7__create_agent_sessions.sql:79-89`（`V16:21`） | **建了表但全仓无写入/读取代码**：`grep -rn "agent_memory_snapshot\|memory_snapshot" backend` 只命中这两个迁移文件 |

**写入路径**：

- 建会话：`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentCaseImpl.java:197` 先 `sessions.findActive(userId, workspaceId)`，`:231-248` 组装实体、`:241` 生成 `ai4j_<sessionId>`、`:248` `sessions.insert(entity)`。
- DAO：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/dao/IAgentSessionDao.java:16-25`（按 `user_id + workspace_id + status='active'` 查）、`:48-57`（insert）、`:75-83`（回写 `ai4j_session_id`）。
- 消息：`StudioAgentTurnRunner.java:579-593` 组装 `AgentMessageEntity`（含 `tokenInput`/`tokenOutput`，`:589-590`）→ `IAgentMessageDao.java:15-23` insert；`IAgentMessageDao.java:25-34` 按 `(session_id, user_id)` 升序读回。

**ai4j 运行态快照**：

- 表：`V8__ai4j_agent_session_store.sql:2-5`，三列 `session_id / snapshot_json / updated_at`。
- 配置：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioReactAgentGateway.java:135-141` 用 `JdbcAgentSessionStore` + `tableName("ai4j_agent_session")`、`initializeSchema(false)`。
- 存储粒度：`ai4j-agent 2.8.1` 的 `io/github/lnyocly/ai4j/agent/session/JdbcAgentSessionStore.java:50-78` —— 一次 `save` 是 delete-then-insert 一整行 `snapshot_json`；快照内容见 `io/github/lnyocly/ai4j/agent/session/AgentSessionSnapshot.java:12-19`（metadata + memory + events + compactResult + sandbox + runId）。
- 保存时机：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioHarnessSliceSupport.java:77-79` 每轮 `runStreamResult` 后 `session.save()`；审批/异步暂停时 `:99-108` 也保存一次。
- 恢复载荷：`StudioHarnessSliceSupport.java:118-137` 只存 `ai4jSessionId/userId/workspaceId/sessionId/providerId/modelId/protocol/selectedSkillNames`，
  注释明确「session memory stays in ai4j_agent_session」（`:118`）——**harness 的 adapter state 不是上下文载体**。

结论：`V7` 是展示与治理的 SSoT，`V8` 是模型上下文的 SSoT；两者靠 `agent_session.ai4j_session_id` 关联。任何压缩/记忆设计都必须回答「改哪一层」，不能两处各存一份。

### 1.2 `InMemoryAgentMemory` 的生命周期：每轮新建，按快照恢复

证据链（从 zhiying 到 ai4j）：

1. `StudioAgentFactory.java:49` 用 `ConcurrentHashMap<String, Agent> agentsByRoute` 按 route 记忆 `Agent`；`:70-72` `computeIfAbsent`。
2. `StudioAgentFactory.java:253` `.memorySupplier(InMemoryAgentMemory::new)`：**Supplier**，不是实例。
3. `ai4j-agent 2.8.1` 的 `io/github/lnyocly/ai4j/agent/AgentBuilder.java:581-582` 在 `build()` 时先造一个 memory 挂到 baseContext；但 `Agent.java:118` 在 `newSession` 里执行 `memorySupplier.get()`——**每开一个 ai4j session 就新建一个 `InMemoryAgentMemory`**。
4. zhiying 每轮都开 session：`StudioReactAgentGateway.java:552-586`。有快照 → `:563-564` `agent.resumeSession(id)`；无快照 → `:575-576` `agent.newSession(bootstrap)`。
5. 恢复内容：`ai4j` `AgentSession.java:150-170` 的 `restore` 调 `memory.restore(snapshot.getMemory())`；`InMemoryAgentMemory.java:105-111` 把 items 与 summary 一起装回。
6. 落盘：`AgentSession.java:234-239` `save()` → `store.save(snapshot())`；`AgentSession.java:138-148` 的 `snapshot()` 序列化当前 memory。

所以准确的表述是：**Java 对象每轮新建；会话上下文按 `ai4j_agent_session.snapshot_json` 常驻**。由此有三个工程后果：

- 内存对象不共享 → 不会出现「A 用户看到 B 用户上下文」的内存串号；但也意味着**每轮都反序列化整份快照**，快照越大，单轮固定开销越大。
- `agentsByRoute` 以 `providerId|protocol|modelId|baseUrl|keyDigest` 为键（`StudioAgentFactory.java:263-277`），同一 route 的 `Agent` 被不同会话复用；因为 memory 是 supplier 每次新建，复用是安全的——这一点在改造时不能破坏（不要把 memory 提升为 `Agent` 字段）。
- 现在没有任何压缩动作，`snapshot_json` 只增不减。

### 1.3 历史消息如何回灌给模型，以及有无长度上限

**回灌路径（真实生效的那条）**：

1. `AgentSession.restore` 把 `snapshot.memory.items` 装回 memory（`AgentSession.java:150-157`）。
2. 每步建 prompt 时取 `memory.getItems()`：`ai4j` `BaseAgentRuntime.java:634` → `BaseAgentRuntime.java:681-690` 的 `projectItems`。
3. 只有当 `context.getContextProjector() != null` 时才裁剪（`BaseAgentRuntime.java:681-690`）；zhiying 从未设置该字段——全仓 `grep -rn "contextProjector\|contextBudget" backend` 无命中；`AgentBuilder.java:659-666` 是唯一的注入点。
4. 也没有压缩策略：全仓 `grep -rn "compactPolicy\|CompactPolicy" backend` 无命中；`BaseAgentRuntime.java:204-206` 的 `autoCompactIfNecessary` 因此是空转。
5. 唯一的输出上限来自 `StudioAgentFactory.java:255` `.maxOutputTokens(1024)`；`AgentOptions.java:15-16` 的默认值是 `maxSteps=0`（不限步）、墙钟 300s；`AgentOptions.java:17` 的 token 预算是 `-1`（不限）。

**另一条只在失败时生效的路径**：`StudioAgentTurnRunner.java:563-577` 的 `buildFallbackHistory` 把 `agent_message` 逐条转成 `{role, content}` 喂给 dial-tone 兜底模型（`StudioAgentTurnRunner.java:424-438`）。它同样**没有条数/token 上限**，只是把 `ask_user/tool/system` 跳过（`:569-572`）。

结论：**当前上下文长度没有任何上限**。会话越长，单轮 input token 单调增长；撞到模型窗口时是「provider 报错 → 整轮降级到 dial-tone」，而不是「先压缩再请求」。这是 G6 必须解决的第一性问题，也是 G8 需要把增长暴露给用户的理由。

### 1.4 推理内容如何展示（`AgentPartsCollector`）

链路：

1. ai4j 流事件 `MODEL_REASONING` → `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/Ai4jAgentEventBridge.java:37` 映射为 `reasoning.delta`（`text` 取 `event.getMessage()`，`:53-56`）。
2. `StudioAgentTurnRunner.java:221-243` 把事件转发 SSE 并交给 collector（`:241-242`）。
3. `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/AgentPartsCollector.java:19-32` 分派：`case "reasoning.delta" -> appendText("reasoning", ...)`（`:24`）；`:62-76` 相邻同类型 part 追加，`state=done`。
4. 落库：`StudioAgentTurnRunner.java:178-184` 把 `collector.parts()` 写入 `agent_message.parts_json`。
5. 前端：`web/lib/zhiying/studio-agent/run-stream-reducer.ts:45-46` 增量归并 `reasoning` part；`web/components/agent/agent-message-parts.tsx:72-77` 用 `@/components/ai-elements/reasoning` 渲染「思考中… / 已思考」折叠块。

事实：**推理内容已经可见**，而且落库（`parts_json`）。这意味着 E3 的「思考等级」只需要控制**发不发/发多少**推理，共用的展示面不用重做；同时也意味着推理文本会随消息长期留存，§4.5 的删除/留存策略要把它算进去。

### 1.5 后台用量聚合与前端是否接真实数据

**聚合链路**：

1. 采集：`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/LlmUsageRecordingAspect.java:36-40` 在三个端口切面（`AgentRuntimePort.chat` / `AgentDialTonePort.chat` / `TextGenerationPort.chat`）；`:71-89` 从返回值取 token；`:108-110` 组装 `LlmUsageEvent`。
2. **缓存字段是空的**：同一文件 `:25` 注释「TTFT and cache tokens are reserved (null)」，`:110` 实参第 9 位传 `null`；`LlmUsagePort.java:32` 标注 `cacheTokens // reserved`。
3. 落库：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/operations/monitor/LlmUsageAdapter.java:24-42` 同时写内存环（`LlmUsageStore.java:14-17`，容量 1000，重启即丢）和 `llm_usage_daily`（`V27__llm_usage_daily.sql:4-17`，其中 `cache_tokens` 的列注释就是 `reserved (TODO: wire cache tokens)`，`:12`）。
4. 查询：`LlmUsageAdapter.java:57-67` → DTO `LlmUsageAggregateResponseDTO.java:10-22` → 控制器 `LlmUsageController.java:18-19,36-43`（`/api/v1/admin/llm-usage/**`，仅管理员）。
5. 管理端页面：`web/app/admin/usage/page.tsx:95-148` 展示日期/用户/模型/请求数/入 token/出 token/平均耗时/最大耗时/错误；**没有缓存列**（`grep -n "cache\|缓存" web/app/admin/usage/page.tsx` 无命中），尽管类型里有 `cacheTokens`（`web/lib/zhiying/admin/ops-monitor.ts:127,168`）。

**用户侧真实数据**：

- 每回合：`AgentMessageResponseDTO.java:15-17` 下发 `tokenInput` / `tokenOutput`；前端类型 `web/lib/zhiying/studio-agent/types.ts:110-111`；SSE 的 `assistant.message` 也带（`StudioAgentTurnRunner.java:197-201`），但 reducer 只接 `tokenInput`（`web/lib/zhiying/studio-agent/run-stream-reducer.ts:93`）。
- 上下文环：`web/components/agent/agent-context-meter.tsx:3-6`（注释即口径）→ `:46-49` 计算百分比 → 挂载在 `web/components/agent/agent-panel-composer.tsx:289`；数据源是 `web/components/agent/agent-panel.tsx:37` 的「最近一条 assistant 消息的 `tokenInput`」。
- `web/components/ai-elements/context.tsx` **没有被任何页面引用**（全仓 `grep -rn "ai-elements/context" web` 无命中；组件内 `:201-209` 用 `tokenlens` 算 USD，与本仓积分体系无关）。矩阵里「是否接真实数据待核」的答案是：**该组件未接，用户侧现役的是自研 `agent-context-meter`**。

**三个口径缺陷**（都影响 G8，不是新需求）：

1. 缓存命中永远显示 0，因为采集层就传 `null`。
2. 会话级总量没有接口，前端只有「上一条消息」的输入量。
3. 回合扣费（`StudioAgentTurnRunner.java:188-190`，`creditService.deduct(..., "agent_turn", runId)`）与展示的 token 完全脱钩，用户看不到「这一轮扣了多少积分」。

### 1.6 缺口清单（对照 Goal 的 8 个问题）

| Goal 问题 | 现状 | 缺口 |
|---|---|---|
| 会话落库（V7） | 双层落库，见 §1.1 | 无（本文只依赖） |
| `InMemoryAgentMemory` 生命周期 | 每轮新建 + 快照恢复，见 §1.2 | 快照只增不减 |
| 历史回灌与上限 | 快照 items 回灌，无上限，见 §1.3 | 缺触发与压缩 |
| 推理内容展示 | 已落 `parts_json` 并渲染，见 §1.4 | 缺「思考等级」控制 |
| 用量聚合来源 | per-call 汇总 + 日聚合，见 §1.5 | 缓存缺失、无会话级 |
| 前端 `context.tsx` | **未引用** | 口径与组件二选一，见 §6 |
| 思考等级 | 无 | 全新，见 §5 |
| 跨会话记忆 | 只有会话内快照 + 会话级 harness facts | 全新，见 §4 |

---

## 2. ai4j 扩展点调研（2.8.1）

### 2.1 依赖与产物

- `backend/pom.xml:33-37`：`ai4j.version=2.8.2-SNAPSHOT`、`ai4j-agent.version=2.8.1`、`ai4j-starter.version=2.8.1`（`:34` 注释说明 2.8.2-SNAPSHOT 的 parent 未 install，因此 agent 侧锁 2.8.1）。
- `backend/pom.xml:55-57`：`io.github.lnyo-cly:ai4j` / `ai4j-agent` / `ai4j-harness` 三个构件。
- 本文的 ai4j 行号来自 `ai4j-agent-2.8.1-sources.jar` 与 `ai4j-2.8.1-sources.jar`（以及 `ai4j-harness-2.8.1-sources.jar`）解包后的源码，包路径 `io/github/lnyocly/ai4j/...`。

### 2.2 记忆与压缩接口：哪些直接用，哪些要自己写

| 能力 | ai4j 现成 | 证据 | 结论 |
|---|---|---|---|
| 记忆 SPI | `AgentMemory`（add/restore/snapshot/clear） | `agent/memory/AgentMemory.java:5-54` | **直接用** |
| 内存实现 | `InMemoryAgentMemory`（含 summary 拼接） | `agent/memory/InMemoryAgentMemory.java:10-130`（`getItems` 把 summary 置顶：`:82-90`） | 现状已用；对象生命周期见 §1.2 |
| JDBC 记忆 | `JdbcAgentMemory` + `JdbcAgentMemoryConfig`（按 `sessionId` 分行，表 `ai4j_agent_memory`） | `agent/memory/JdbcAgentMemory.java:17-48`、`JdbcAgentMemoryConfig.java:14-33` | **不采用**：zhiying 已用 `JdbcAgentSessionStore` 整份快照，切换会变成两套会话真相 |
| 压缩 SPI | `CompactPolicy`（`shouldCompact` + `compact`） | `agent/compact/CompactPolicy.java:5-16` | **直接用**（触发器自己实现，见 §3.1） |
| 机械压缩 | `StructuredSummaryCompactPolicy`（按 `maxItems` 截断 + 文本摘要，不调模型） | `agent/compact/StructuredSummaryCompactPolicy.java:25-45` | 可选兜底，但摘要信息量低 |
| LLM 压缩 | `LlmCompactPolicy`（保留最近 N 条，旧条目交摘要模型，要求 JSON 结构） | `agent/compact/LlmCompactPolicy.java:32-102` | **方法可借，类不要直接用**：失败兜底会丢历史，见 §3.2 |
| 压缩接入点 | `AgentBuilder.compactPolicy(...)`；每步请求前自动判定 | `AgentBuilder.java:377-379`、`runtime/BaseAgentRuntime.java:204-206`、`:358-384` | **直接用**：zhiying 只需在 `StudioAgentFactory.buildAgent` 加一行 |
| 手动压缩 | `AgentSession.compact(policy)` | `agent/AgentSession.java:172-192` | 可用于「用户点一下压缩」 |
| 上下文裁剪 | `ContextProjector` + `ContextBudget`（`maxItems` / `maxApproxChars` / 工具结果微压缩 / 旧推理裁剪） | `agent/context/ContextBudget.java:12-48`、`agent/context/DefaultContextProjector.java:9-123`、`BaseAgentRuntime.java:681-690` | **可选第二道闸**；它不是压缩，是丢弃，不能替代摘要 |
| 检索工具 | `RagTool`（把 `RagService` 包成 agent tool，schema 只有 `query`，过滤由服务端绑定） | `agent/rag/RagTool.java:43-90`（`filter` 注释 `:39-41`） | **不直接用**：构造需要 `embeddingModel`（`:79-84`），会把 §4.3 的向量依赖提前引入；但它的「租户过滤不进模型入参」原则要照抄 |

### 2.3 reasoning effort / thinking 能否透传，在哪些模型上有效

**能透传，且三条协议各有一条通道**：

| 协议 | ai4j 落点 | 证据 |
|---|---|---|
| `openai_chat_completions` | `reasoning_effort`（String） | `agent/model/ChatModelClient.java:133-135` → `platform/openai/chat/entity/ChatCompletion.java:90-92` |
| `anthropic_messages` | 顶层 `thinking`（Object，原样展开） | `agent/model/MessagesModelClient.java:115-128`（`:118-124`）→ `platform/anthropic/chat/entity/AnthropicChatCompletion.java:22,58-62` |
| `openai_responses` | `reasoning`（Object） | `agent/model/ResponsesModelClient.java:129-130` → `platform/openai/response/entity/ResponseRequest.java:48` |

入口在 `AgentBuilder.reasoning(Object)`（`AgentBuilder.java:530-532`），最终进 `AgentContext.reasoning`（`AgentContext.java:85`）与 `AgentPrompt.reasoning`（`agent/model/AgentPrompt.java:38`）。另有 `AgentBuilder.extraBody(Map)`（`:574-577`）作为兜底透传。

**「在哪些模型上有效」的诚实答案**：

- 协议层能发 ≠ 上游接受。`reasoning_effort` 是 OpenAI 协议字段，`thinking` 是 Anthropic 协议字段；OpenAI 兼容中转（本仓经 `openai_chat_completions` 接入的模型）**可能直接 400**。
- 因此**不能按协议推断能力**，必须按模型声明（§5.2）。默认「不支持 → 不发参数」，只有目录显式声明才发——这是本文唯一的 fail-closed 点。
- 本仓库当前 `ModelProtocol.hasAgentGateway()` 只放行 `anthropic_messages` 与 `openai_chat_completions`（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/llm/ModelProtocol.java:32-34`），`openai_responses` 没有 ReAct 网关，**E3 一期只需覆盖前两条**。
- 具体哪些模型真生效，本文不做断言（未实测）；验收方式见 §7 PR4：用目录里 2 个真实模型各发一次带参数的请求，观察是否 400 且 `reasoning.delta` 是否出现。

### 2.4 token 用量，包括缓存命中

**ai4j 已经给出全部字段**：

- `agent/AgentResult.java:34-60`：`inputTokens` / `outputTokens` / `totalTokens` / `uncachedInputTokens` / `cacheReadInputTokens` / `cacheWriteInputTokens` / `cacheCreationInputTokens` / `reasoningTokens`，以及 `inputCost` / `cacheReadInputCost` / `cacheCreationInputCost` / `outputCost` / `totalCost` / `currency`。
- 归一化逻辑：`agent/model/ModelUsage.java:26-170` 同时识别 OpenAI 的 `prompt_tokens_details.cached_tokens`（`:120-124`）与 Anthropic 的 `cache_read_input_tokens` / `cache_creation_input_tokens`（`:82-92,125-131`）。
- 跨步累加：`runtime/AgentUsageAccumulator.java:14-77`。

**zhiying 丢掉了缓存与成本**：`StudioHarnessSliceSupport.java:95-98` 只把 `outputText/steps/inputTokens/outputTokens` 四项装进本仓的 `AgentRuntimePort.AgentResult`（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/agent/adapter/port/AgentRuntimePort.java:151` 就是四字段 record）。所以 §1.5 的「缓存恒为 0」不是采集端不会算，而是**投影时被裁掉了**。

另有一条已经落库的旁路：trace span 的 `metrics` 里带 `promptTokens/completionTokens/cacheReadInputTokens/...`（`agent/trace/AgentTraceListener.java:606-645`），由 `JdbcAgentTraceExporter.java:59` 写进 `agent_trace_span.metrics`（`V28__agent_trace_span_and_message_parts.sql:8-26`）。它与 `agent_message` 用 `run_id` 可关联，但它是排障面（管理员），不适合直接当用户侧数据源；本文只用它做交叉核对。

### 2.5 一句话结论

压缩与记忆 SPI **直接可用**；缓存用量**字段齐全但被本仓裁掉**；思考等级**协议通道齐全、能力判定必须自己建**；`memory_search` 与记忆存储**ai4j 没有现成可用的项目级实现，要自己写**（`RagTool` 是向量路线，见 §4.3）。

---

## 3. G6 上下文压缩

### 3.1 触发条件：按 token 估算，条数只做兜底

**选 token，不选条数**。理由：条数与上下文长度不相关（一条消息可以带整段分镜文本，也可以是「嗯」）；而 §1.3 已证明现在唯一的失败模式是「input 超窗口 → provider 报错」。

触发规则（在每步请求前，对应 ai4j `BaseAgentRuntime.java:204-206` 的调用点）：

```
budget = catalog.context_window_tokens (ai_model_catalog.context_window_tokens)
         ?? 默认 32000（可配 zhiying.agent.compact.default-context-tokens）
threshold = budget * 0.75
estimate = 上次 assistant 消息的 tokenInput（provider 实测）
           + 新增消息的字符数 / 2.5（中文为主的保守估算，仅用于增量）
shouldCompact = estimate > threshold
                或 memory.items.size() > max-items（默认 200，防估算失真）
```

要点：

- **优先用 provider 实测值做基线**：`agent_message.token_input` 已经是「上一次请求模型报告的输入量」（`V7:35`；写入见 `StudioAgentTurnRunner.java:182-183`），比任何本地分词都准。只有基线缺失（新会话第一轮）才退回纯字符估算。
- **估算系数不追求精确**：它只决定「提不提前压」，压早了浪费一次摘要调用，压晚了会 400。用 2.5 字符/token 而非 4，是因为中文与代码块混排时 4 会系统性低估。
- **条数上限是兜底**：只有当估算明显失真（如工具结果超长被截断）时才靠它救场；不把它当主触发器。
- **不要把 `ContextBudget` 当压缩**：`DefaultContextProjector` 是直接丢条目（`DefaultContextProjector.java:49-104`），丢了就找不回；它最多作为压缩之后的第二道保险，且默认关闭。

### 3.2 压缩方式：摘要模型调用、计费、失败处理

**实现方式**：自己实现 `CompactPolicy`（不直接用 `LlmCompactPolicy`），保留其「保留最近 N 条 + 旧条目交摘要模型 + 结构化 JSON」的方法：

- 保留窗口：最近 8 条 items（或最近 2 个 user 轮），保证「上一轮在干什么」不丢。
- 切点对齐 user 消息：照抄 `LlmCompactPolicy.java:104-130` 的 `findTurnBoundaryCut`，不能把 assistant/tool 结果和它的前因切开。
- 摘要输出结构：沿用 `LlmCompactPolicy.java:34-41` 的键（goal/completed/pending/decisions/errors/testResults/openQuestions），但**提示词要按创作场景改写**（角色、风格、已确认的生成参数、未完成的镜头），不能照搬「coding agent summarizer」。

**必须自己写、不能直接用 `LlmCompactPolicy` 的原因**（真实缺陷，不是风格问题）：

`LlmCompactPolicy.java:149-157` 在摘要模型抛异常时返回 `StructuredSummary.unavailable(...)`，随后 `:86-101` 仍然用 `toKeep + 这句占位摘要` **替换整份 memory**。也就是说：**摘要失败 = 旧历史被静默删除，只留一句「摘要不可用」**。对一个长会话创作工具，这是不可接受的数据损失。

自研策略的失败语义：

```
try 摘要调用
  ├─ 成功 → 生成新 snapshot（toKeep + summary）
  └─ 失败/超时/空输出 → 返回 null 或原 snapshot → 本轮不压缩，不丢任何条目
       └─ 同时记一条 compaction_failed 事件（可见性见 §3.4）
```

ai4j 的自动压缩本身会兜住异常（`BaseAgentRuntime.java:373-383` catch 后继续用未压缩 memory），但**它兜不住「策略自己把条目丢了」**——所以失败判定必须在策略内部。

**计费**：

- 摘要调用是一次真实的 LLM 请求，必须**走宿主端口**（新增 `AgentCompactionPort`，实现里用 `AgentDialToneAdapter` 同款方式调 ai4j），这样 `LlmUsageRecordingAspect.java:36-40` 的切面能自动记账到 `llm_usage_daily`。
- **不额外扣用户积分**：压缩是平台为「不撞窗口」付的基础设施成本；如果按次扣点，用户会为了省积分而拒绝压缩，反而更容易失败。这条要写进 §8 未决点由 owner 确认。
- 摘要模型选择：默认用该会话同模型（避免再引入一套凭据解析），可配 `zhiying.agent.compact.model` 指向目录里的廉价 chat 模型；无论哪个，都必须经过 route 解析（`StudioAgentFactory.java:107-121`），不能绕过 BYOK/渠道逻辑。

**预算护栏**：一次压缩最多摘要 N 条（默认 60），单次摘要输入上限（默认 24k 字符）；超限就分批或直接跳过并记录。避免「为了省上下文而先烧一次巨大请求」。

### 3.3 摘要存在哪里，与 V7 会话表的关系

**运行态 SSoT 不变**：摘要写进 `AgentMemory.setSummary(...)`（`AgentMemory.java:31-33`；`InMemoryAgentMemory.java:97-99`），随 `snapshot()` 进入 `ai4j_agent_session.snapshot_json`（`AgentSessionSnapshot.java:12-19` 的 `memory.summary` 字段），下一次 `resumeSession` 时由 `restore` 装回（`AgentSession.java:150-157`）。

**可见性/审计另存一份**：启用 `agent_memory_snapshot`（`V7:79-89` 已建、当前全仓无引用）。每次压缩成功写一行：

| 列 | 内容 |
|---|---|
| `id` | `memsnap_<ulid>` |
| `session_id` | 外键 → `agent_session.id`，`on delete cascade` 已具备（`V7:81`） |
| `user_id` | 冗余，便于按用户删除（`V7:82`） |
| `snapshot_json` | `{ "reason": "token_threshold", "estimateTokens": 41000, "threshold": 48000, "keptItems": 8, "summarizedItems": 42, "modelId": "...", "summary": "...", "tokensIn": 1234, "tokensOut": 220 }` |
| `summary` | 纯文本摘要（便于列表查询与前端展示） |
| `created_at` | 写入时间 |

关系：`agent_session 1 — N agent_memory_snapshot`；**ai4j 快照仍是模型实际读的那份**，`agent_memory_snapshot` 只服务于「用户能看到压了什么、什么时候压的」与排障。两者不一致时以 ai4j 快照为准（它是运行态）。

**不建议**把摘要写进 `agent_message`：消息是「用户看到的时间线」，压缩不是一条对话消息；混进去会让导出/回放语义变脏。前端用独立的 `compaction` 事件渲染分隔条（§3.4）。

### 3.4 压缩对用户是否可见：可见，但不打断

- **会话流里插一条分隔条**（不是消息）：`—— 已压缩 42 条历史，保留最近 8 条 ——`，点击展开摘要全文与「压缩前约 41k tokens / 压缩后约 6k tokens」。
- **SSE 事件**：复用 ai4j 的 `MEMORY_COMPRESS`（`BaseAgentRuntime.java:378-379` 已经 publish，payload 是 `CompactResult`）。`Ai4jAgentEventBridge.java:34-51` 现在丢弃它（`default -> null`），需要新增映射为 `memory.compacted`，并在 `AgentPartsCollector` 里落一个 `compaction` part（或在 `agent_memory_snapshot` 落库后由 case 层发事件）。
- **失败也可见**：`memory.compaction_failed` 以一条轻提示出现（「本轮上下文过长，自动压缩未成功，建议新建会话」），避免用户以为「模型变笨了」。
- **不做**：不弹出模态、不要求用户确认。压缩是自动行为，打断创作流成本更高。

### 3.5 与 E4 的边界

E4 处理「流式响应缺结束标记 → 不能把截断正文当成功」（矩阵 §6.5 的 E4 行，`StudioAgentTurnRunner.java:172-202` 当前不检查结束原因）。本文的压缩不改变结束原因判定，也不读 `finish_reason`；两者唯一交集是：压缩后请求变短，可能让原本被截断的回合不再截断——**这是副作用，不是修复**。E4 由 Y3-1 交付，本文不实现。

---

## 4. G6 跨会话记忆与 `memory_search`

### 4.1 粒度：项目级（v1 只做项目级）

**推荐：项目级**。理由：

1. 产品是「资产驱动创作」，同一项目的角色/风格/禁忌跨会话复用才有价值；跨项目复用会把 A 剧的设定污染到 B 剧。
2. 仓里已有项目级记忆面：世界书（`ProjectWorkspaceCaseImpl.java:111-116` 校验并写入 `worldbook` 文档）与会话内 `harness_fact_record`。但后者是**会话作用域**：ai4j `FactRecord.scopeKey`（`ai4j-harness` `FactRecord.java:19`）在 zhiying 里被绑定为会话（`StudioHarnessSliceSupport.HARNESS_ID` + `newRunRequest` 的 `scopeKey=request.sessionId()`，`StudioReactAgentGateway.java:300-306`），跨会话读不到。
3. 企业团队场景下，项目成员共享项目记忆符合直觉；个人偏好应走 §5.5 的偏好表，不要混进「记忆」。

**用户级记忆**（跨项目「我是谁/我的风格」）放二期，且必须独立开关与独立删除入口；v1 不做，避免一上来就处理「个人记忆 vs 团队共享」的权限矩阵。

**与既有世界书的分工**：

| | 世界书 `worldbook.entries` | 新项目记忆 `agent_project_memory` |
|---|---|---|
| 谁写 | 用户 + Agent 提议（`upsert-worldbook-entry`，需审批） | 系统在回合结束后自动抽取（+ 用户手动增删） |
| 强度 | 硬设定，进 prompt 的「世界书设定」段（`StudioAgentTurnRunner.java:512-534`） | 软记忆，按需检索，不默认全量注入 |
| 上限 | 快照上限（超出注明截断，`:529-533`） | 按项目配额（默认 500 条） |
| 用途 | 约束生成 | 找回「上次说过什么」 |

不要用新记忆表替代世界书：世界书是**约束**，记忆是**检索**。

### 4.2 写入时机

**回合成功结束后异步写**（不阻塞 SSE，不影响扣费）：

1. 触发点：`StudioAgentTurnRunner.java:186-202` run 置 `succeeded` 之后，投递一个 `MemoryExtractionJob`（线程池/队列，失败只记日志）。
2. 输入：本轮 user 文本 + assistant 最终文本 + 本轮工具调用摘要（不含 reasoning 原文，避免把思维链当记忆）。
3. 抽取：一次廉价模型调用（同 §3.2 的端口与计费口径），要求输出 JSON 数组 `[{kind, text, confidence}]`；`kind ∈ {character, scene, style, decision, preference, fact}`。
4. 去重：同项目内 `text` 归一化后完全相同的直接丢弃；相似度去重留到二期（避免 v1 引入 embedding）。
5. 置信度门槛：`confidence < 0.6` 不落库；每轮最多落 5 条，防止记忆被灌水。
6. 幂等：以 `run_id` 为抽取批次键；插入前按 `(project_id, text_hash)` 查重（唯一索引见 §4.3），重复投递天然写不进去。这里的 hash 只用于去重索引，不参与任何安全判断。

**为什么不是「实时写」**：抽取要调模型，放在 turn 内会拉长首字延迟并让一次失败拖垮整轮；异步失败最坏是「这轮没记住」，可接受。

**为什么不只靠工具**：只靠 `memory_record` 工具会让模型在长对话里忘记记；自动抽取保证基线，用户手动补充走设置页（§4.5）。

### 4.3 存储选型：PostgreSQL 全文检索 vs pgvector

| 方案 | 依赖成本 | 中文效果 | 运维 | 结论 |
|---|---|---|---|---|
| `tsvector` + GIN（内置 FTS） | 0 新依赖；但官方 `postgres:17` 镜像不带中文分词器，`simple` 配置对中文按整段切，等于不可用 | 差（需 `zhparser`/`pg_jieba` 扩展，镜像要换或编译） | 中 | 不选 |
| `pg_trgm` + GIN + `ILIKE`/相似度 | 0 新镜像：`pg_trgm` 是 PostgreSQL contrib，官方镜像可用 `CREATE EXTENSION` 开启（本仓当前没有任何 `CREATE EXTENSION`，`grep -rn "extension\|tsvector\|pg_trgm" backend/**/migration/*.sql` 无命中） | 好：三元组对中文子串/错字容忍，不依赖分词 | 低 | **v1 选它** |
| `pgvector` + 向量检索 | 需要换镜像为 `pgvector/pgvector:pg17`（当前 `backend/docker-compose.yml:5` 是 `postgres:17`）或自装扩展；还需要 embedding 模型（新增供应商依赖、按量计费、换模型要全量重嵌入） | 语义最好 | 高 | 二期，接口预留 |

**推荐**：v1 用 `pg_trgm`：

```sql
create extension if not exists pg_trgm;
create table agent_project_memory (
  id            varchar(40) primary key,
  project_id    varchar(64) not null,
  workspace_id  varchar(64) not null,
  user_id       varchar(40) not null references identity_user(id) on delete cascade,
  kind          varchar(24) not null,
  text          text        not null,
  confidence    numeric(3,2) not null default 0.60,
  source_run_id varchar(40),
  source_session_id varchar(40) references agent_session(id) on delete set null,
  text_hash     varchar(64) not null,
  deleted_at    timestamptz,
  created_at    timestamptz not null,
  updated_at    timestamptz not null
);
create unique index agent_project_memory_dedup_idx
  on agent_project_memory (project_id, text_hash) where deleted_at is null;
create index agent_project_memory_trgm_idx
  on agent_project_memory using gin (text gin_trgm_ops);
create index agent_project_memory_project_idx
  on agent_project_memory (project_id, created_at desc) where deleted_at is null;
```

检索 SQL 用 `similarity(text, :q)` 排序 + `text % :q` 走索引；`%` 阈值用 `set_limit(0.2)` 会话级设置。**这里不建向量列**，二期的迁移只加 `embedding vector(1536)` 与 HNSW 索引，不改表结构语义。

**为什么不用 ai4j `RagTool`**：它要求 `RagService` + `embeddingModel`（`RagTool.java:74-85`），等于把 pgvector 与 embedding 供应商一起拉进 v1；而 v1 的词法检索用一个 40 行的工具就能覆盖「找回上次说的设定」。

### 4.4 检索工具 `memory_search` 的定义

在 `HostStudioToolExecutor`（现有工具 spec 与执行入口都在这里；`StudioTool.java:1-42` 只是画布 op 枚举，不在此处加）新增一个工具：

```json
{
  "name": "memory_search",
  "description": "检索本项目已沉淀的跨会话记忆（角色设定、风格决定、历史决策）。输入查询词，返回最相关的若干条记忆。只在需要回忆『之前定过什么』时调用。",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string", "description": "检索词，用项目里的原词（角色名、风格名）" },
      "kind":  { "type": "string", "enum": ["character","scene","style","decision","preference","fact"], "description": "可选，限定类别" },
      "limit": { "type": "integer", "minimum": 1, "maximum": 10, "default": 5 }
    },
    "required": ["query"]
  }
}
```

返回：

```json
{
  "items": [
    { "id": "mem_01J...", "kind": "character", "text": "林澈：雨夜侦探，惯用左手，不抽烟", "updatedAt": "2026-11-10T09:12:00Z", "score": 0.71 }
  ],
  "total": 1
}
```

实现约束（安全面，必须在服务端做）：

- **租户边界不进模型入参**：`project_id` 从 `AgentTurnContext`（`StudioAgentTurnRunner.java:145-149` 已注入 `userId/workspaceId/sessionId`）取，模型的 schema 里没有这个字段——照抄 `RagTool.java:39-41` 的原则。
- **权限**：先校验当前用户是该项目成员（复用现有成员校验，`V41__project_members.sql`），再查。
- **只读**：工具不提供写入；写入只有 §4.2 的抽取与用户设置页。
- **空结果**：返回 `{"items": [], "total": 0}`，不抛错——「没记过」是正常答案。
- **截断**：单条 `text` 最长 500 字符入库；返回时不再二次截断（入库已限长）。

**是否要第二个工具 `memory_record`？** v1 不加：自动抽取已覆盖基线，多一个写工具就多一条「模型写脏数据」的路径。用户手动补充走设置页（§4.5）。这条列入 §8 未决点。

### 4.5 隐私与删除

- **可见**：项目设置 →「Agent 记忆」列表，展示 `kind / text / 来源会话 / 时间 / 置信度`，支持按类别筛选与全文搜索。
- **可删**：单条删除 = 软删（`deleted_at`），检索与列表立即不可见；物理清理由定时任务在 30 天后执行。项目 owner 可「清空本项目记忆」。
- **可关**：项目级开关（`studio_project_workspace` 新列 `agent_memory_enabled boolean not null default true`）；关闭后不抽取、不检索，已有记忆保留但不可见。
- **账号删除**：`agent_project_memory.user_id` 外键 `on delete cascade`，随 `identity_user` 删除（与 `V7` 各表一致）。
- **导出**：记忆随项目数据导出（与画布同一份导出包），满足企业「数据可带走」。
- **推理文本**：§1.4 说明 reasoning 已落 `parts_json`；如果项目关闭记忆，**不改变** reasoning 的落库（那是消息的一部分），但记忆抽取明确排除 reasoning 文本。

### 4.6 多租户隔离

| 层 | 隔离键 | 强制点 |
|---|---|---|
| 会话 | `user_id + workspace_id` | 现有唯一索引（`V7:22-24`）、DAO 查询条件（`IAgentSessionDao.java:22,43`） |
| 记忆写入 | `project_id + user_id` | 抽取任务从 `AgentTurnContext` 取，不接受模型入参 |
| 记忆读取 | `project_id` + 成员校验 | `memory_search` 服务端注入 |
| 管理端 | 无跨租户聚合 | 管理端 usage 只按 `user_id` 维度（`LlmUsageController.java:36-43`），不读记忆正文 |

**明确不做**：不做跨项目的「全局用户记忆」检索；不在管理端提供「看某个项目记忆正文」的入口（企业客户会把它当隐私事故）。管理端最多看条数与命中次数。

---

## 5. E3 / G7 思考等级

### 5.1 模型中立的等级枚举

```java
public enum ThinkingLevel { OFF, LOW, MEDIUM, HIGH }
```

- 4 档，与 matrix E3 的「关闭…极限」对齐但收窄：不设 `AUTO`（模型自选会让「我选的是高」变得不可解释），不设 `EXTREME`（多数上游没有第 5 档，映射只能靠猜）。
- 语义：`OFF` = 明确不请求推理；`LOW/MEDIUM/HIGH` = 相对强度，不承诺具体 token 数（具体数由模型能力的映射表给）。
- 存库用字符串枚举名，前端展示用中文标签（关闭 / 低 / 中 / 高）。

### 5.2 模型能力声明：放在模型目录的哪个字段

**放 `ai_model_catalog.metadata_json.reasoning`**，不新增列。理由：

- `metadata_json` 已经是目录的扩展位（`V7__create_agent_sessions.sql:106`），且已经透传到前端 `ModelCatalogItemResponseDTO.java:19` 与 `web/lib/zhiying/studio-agent/types.ts:202`；再加一列要动 DAO 的三处 select（`IModelCatalogDao.java:15-20,79-103,105-123`）。
- 现有同类能力（`pricing` / `opsTags` / `providerBrandId`）都走 metadata，保持一致。

Schema（写入前用 JSON Schema 校验，admin 保存时拒绝脏数据）：

```json
{
  "reasoning": {
    "supported": true,
    "levels": ["low", "medium", "high"],
    "dialect": "openai_reasoning_effort",
    "budgetTokens": { "low": 1024, "medium": 4096, "high": 16384 },
    "maxOutputTokensFloor": 20480
  }
}
```

字段语义：

| 字段 | 说明 |
|---|---|
| `supported` | 唯一开关。缺省/false → 前端隐藏选择器，后端一律不发参数 |
| `levels` | 该模型实际接受的档位；`OFF` 不需要列（不发参数即关闭） |
| `dialect` | `openai_reasoning_effort`（发 `reasoning_effort`）/ `anthropic_thinking`（发 `thinking:{type,budget_tokens}`）；与协议解耦，允许同一协议下不同模型走不同方言 |
| `budgetTokens` | 仅 `anthropic_thinking` 需要；`OFF` 不列 |
| `maxOutputTokensFloor` | 该模型开思考时要求的最小输出预算；用于 §5.6 的校验 |

**为什么 dialect 不直接等于 protocol**：`anthropic_messages` 协议下也可能有中转只接受 `reasoning_effort`；把方言写成模型属性，比写死协议分支更容易修。

### 5.3 映射到各家参数

| 等级 | `openai_reasoning_effort` | `anthropic_thinking` |
|---|---|---|
| OFF | 不设置该字段（不是 `"none"`） | 不发 `thinking` |
| LOW | `"low"` | `{"type":"enabled","budget_tokens":1024}` |
| MEDIUM | `"medium"` | `{"type":"enabled","budget_tokens":4096}` |
| HIGH | `"high"` | `{"type":"enabled","budget_tokens":16384}` |

实现落点（读能力在工厂，套用在每轮开 session 处）：

```
StudioAgentFactory.resolveReasoning(modelId, userId)          // 目录能力 + 偏好表，进程内缓存
  → ReasoningSetting { dialect, level, budgetTokens } 或 null

StudioReactAgentGateway.openAi4jSession(slice, requireExisting)   // 每轮
  ├─ setting == null → 保持现状：resumeSession(id) / newSession(bootstrap)
  └─ setting != null → 用 overlay context：
        AgentContext overlay = slice.agent().getContext().toBuilder()   // Agent.java:76-78
             .reasoning("low"|"medium"|"high")                  // openai_reasoning_effort
             .extraBody(Map.of("thinking", Map.of("type","enabled","budget_tokens",N)))  // anthropic_thinking
             .build();
        有快照 → agent.newSession(snapshot, overlay)           // Agent.java:138-146，等价 resumeSession + overlay
        无快照 → agent.newSessionWithContext(overlay)          // Agent.java:97-99
```

注意：`builder.reasoning(Object)` 对 `anthropic` 也会走 `MessagesModelClient.java:118-124` 的兜底（把 reasoning 塞进 `thinking`），但**只用一条路径**：`anthropic_thinking` 用 `extraBody` 显式构造对象，不依赖 `reasoning` 的隐式转换，避免两边同时设置时出现 `extra.containsKey("thinking")` 的分支歧义（`MessagesModelClient.java:122`）。

**每个 `Agent` 是按 route 缓存的**（`StudioAgentFactory.java:49,70-72`），而思考等级是「用户 × 模型」偏好，**不能进 route cacheKey**（否则每个等级都缓存一个 Agent，且切换等级会重建连接池）。两种做法：

- A（推荐）：等级不改 Agent，改为**每轮构造 `AgentContext` 覆盖**——ai4j 的 `Agent.newSessionWithContext(AgentContext)`（`Agent.java:97-99`）与 `Agent.newSession(snapshot, context)`（`Agent.java:138-146`）允许用 overlay 覆盖 reasoning/extraBody；zhiying 在 `openAi4jSession` 处用带 reasoning 的 context。
- B：把等级放进 cacheKey。实现最省事，但 Agent 数量 = 用户数 × 模型数 × 4，不可取。

选 A 的实现风险：`Agent.newSession` 会从 `memorySupplier.get()` 重新取 memory、再 `restore(snapshot)`（`Agent.java:113-127`），overlay 只换 context 不换 memory 与 sessionStore——正好符合需要；但 overlay 必须基于 `agent.getContext()`（`Agent.java:76-78`）构造，才能保留事件发布器与工具执行器。PR4 加一个单测锁住「overlay 不改 memory 生命周期、不丢 listener」。

### 5.4 不支持的模型如何降级

顺序：

1. `supported != true` → 前端不渲染选择器；后端不发参数；用户此前存的等级**保留在库里**（换回支持模型时自动恢复）。
2. 支持但当前等级不在 `levels` 里 → **向下取最近档**（`HIGH → MEDIUM → LOW → OFF`）；不向上取（向上可能超预算）。
3. 该模型 `maxOutputTokensFloor` 高于当前输出上限 → 见 §5.6，按上限反推可用档位（例如输出上限 4096 时 `HIGH` 不可用，降到 `MEDIUM`）。
4. 上游返回 400 且错误信息指向未知参数 → **本轮重试一次不带参数**，并写一条 admin 可见的告警（「模型 X 拒绝 reasoning 参数」）；**不自动改目录**，`supported` 由人确认后修改，避免一次网络抖动把它永久降级。

**不做**：不静默吞掉 400 继续当成功——那会让用户以为「高」生效了。

### 5.5 偏好按账号 + 模型记住，存在哪里

新增小表（不复用 `agent_session.metadata_json`：会话会被归档/重建，偏好必须跨会话）：

```sql
create table agent_model_preference (
  user_id      varchar(40) not null references identity_user(id) on delete cascade,
  model_id     varchar(64) not null,
  thinking_level varchar(16) not null default 'MEDIUM',
  updated_at   timestamptz not null,
  primary key (user_id, model_id),
  constraint agent_model_preference_level_check
    check (thinking_level in ('OFF','LOW','MEDIUM','HIGH'))
);
```

- 读：会话打开/切换模型时读一次，返回给前端渲染；每轮发请求前读缓存（进程内 Caffeine/Map，key=`userId|modelId`，TTL 60s）。
- 写：`PUT /api/v1/studio/agent/preferences/thinking`（body `{modelId, level}`），校验 `level ∈ 模型 levels ∪ {OFF}`。
- 默认值：`MEDIUM`，但**只有模型 supported 时才生效**；不支持的模型即使存了 MEDIUM 也不发参数。
- 为什么不做成 `identity_user` 的列：偏好是 `(user, model)` 二元组，列存不下；也不放 `metadata_json`（没有这个列，且后续还会有别的按模型偏好）。

### 5.6 与 `maxOutputTokens(1024)` 的冲突（必须一起改）

`StudioAgentFactory.java:255` 把输出上限写死 1024。Anthropic 协议要求 `thinking.budget_tokens` 小于 `max_tokens`（上游约束，本仓未实测 400 的具体文案）；OpenAI 的推理模型也会把推理 token 计入输出预算。因此：

- 开思考的模型，输出上限必须 ≥ `budgetTokens + 回答预算`。建议：`maxOutputTokens = capability.maxOutputTokensFloor`（缺省 8192）覆盖现有 1024；未声明能力的模型保持 1024 不变。
- 目录里补 `maxOutputTokensFloor` 的模型清单由 admin 维护；PR4 的验收要包含「HIGH + 输出上限不足 → 自动降档」的用例。
- 这条是 E3 的隐藏前置：只加选择器不改上限，HIGH 一定 400。

---

## 6. G8 用量展示

### 6.1 用户侧展示在哪里

| 位置 | 内容 | 数据源 |
|---|---|---|
| 每条 assistant 消息底部（hover/展开） | `输入 12,340 · 输出 812 · 缓存命中 9,120 · 缓存写入 0` | `agent_message` 新列 |
| 消息底部的积分徽标 | `本回合 -1 积分`（BYOK 或免费模型不显示） | `billing_credit_ledger`（`ref_type='agent_turn'`，`V10__provider_credits_admin.sql:63-74`） |
| 会话头部（现有上下文环旁） | `本会话累计：输入 210k · 输出 12k · 缓存命中 160k` + 上下文窗口占用 | 新会话级聚合接口 |
| 上下文环（保留） | 上一轮输入 token / 模型窗口 | `agent-context-meter.tsx`（现状） |

**不要**把 `ai-elements/context.tsx` 接上：它按 USD 计价（`web/components/ai-elements/context.tsx:201-209`，数据来自 `:15` 的 `tokenlens`），与本仓「积分 + 目录定价」两套口径冲突；且它的 `usedTokens/maxTokens` 语义与自研环重复。**删除它是更干净的选择**：`tokenlens` 只被这一个文件引用（`grep -rn "tokenlens" web` 只命中 `context.tsx:15` 与 `web/package.json:52`），删除组件即可同时移除该依赖。写进 PR1 的删除清单，评审时再确认一次。

### 6.2 数据从后端哪里来，接口草案

**字段扩展（最小改动）**：

1. `AgentRuntimePort.AgentResult`（`AgentRuntimePort.java:151`）从 4 字段扩到：

```java
record AgentResult(String outputText, Integer steps,
                   Long inputTokens, Long outputTokens,
                   Long cacheReadInputTokens, Long cacheCreationInputTokens,
                   Long reasoningTokens, Long totalTokens) {}
```

2. `StudioHarnessSliceSupport.java:95-98` 的投影把 ai4j `AgentResult` 的新字段透传（ai4j 侧已具备，见 §2.4）。
3. `agent_message` 加三列（新迁移，不动 `V7`）：

```sql
alter table agent_message
  add column cache_read_tokens     int,
  add column cache_creation_tokens int,
  add column reasoning_tokens      int;
```

4. `StudioAgentTurnRunner.java:180-184` 写入新列；`AgentMessageResponseDTO.java:16-17` 增补同名字段；`AgentPartsCollector` 不动。
5. `LlmUsageRecordingAspect.java:108-110` 把 `cacheTokens` 从 `null` 改成 `a.cacheReadInputTokens() + a.cacheCreationInputTokens()`：`llm_usage_daily.cache_tokens` 只有一个列（`V27:12`），管理端看总和；用户侧仍按读/写两列展示（数据在 `agent_message`）。

**接口草案**：

```
GET /api/v1/studio/agent/sessions/{sessionId}/usage
→ 200
{
  "sessionId": "ses_...",
  "totals": {
    "inputTokens": 210344,
    "outputTokens": 12190,
    "cacheReadTokens": 160220,
    "cacheCreationTokens": 0,
    "reasoningTokens": 5321,
    "turns": 18,
    "creditsCharged": 18
  },
  "lastTurn": { "runId": "run_...", "inputTokens": 12340, "outputTokens": 812,
                "cacheReadTokens": 9120, "cacheCreationTokens": 0, "creditsCharged": 1 }
}
```

- 实现：`select sum(token_input), sum(token_output), sum(cache_read_tokens), ... from agent_message where session_id=? and user_id=?`；`creditsCharged` 从 `billing_credit_ledger` 按 `ref_type='agent_turn' and ref_id in (该会话的 run_id)` 求和（`V10__provider_credits_admin.sql:69` 已定义 `ref_type` 口径）。
- 鉴权：会话属主（`IAgentSessionDao.findById` + `userId` 比对，`StudioAgentCaseImpl` 现有模式）。
- 每回合数据不再单独开接口：`GET .../messages` 已经返回每条消息的 token 字段（`AgentMessageResponseDTO.java:15-17`），补列后自然带出。
- SSE 的 `assistant.message` 同步补 `tokenOutput/cacheReadTokens/cacheCreationTokens`（`StudioAgentTurnRunner.java:197-201`），让流式结束即可显示，不用等刷新。

### 6.3 缓存命中

- 展示「缓存命中（cache read）」与「缓存写入（cache creation）」两个数，不合并成「缓存」一个数：Anthropic 的写缓存是**更贵**的，合并会误导成本判断。
- 口径文案固定为「服务商报告的缓存命中 token」，不承诺省钱比例（各家计价不同，且本仓积分是目录定价，不由 token 推导）。
- 若模型/渠道不返回缓存字段 → 显示 `—`，不显示 0（沿用 `agent-context-meter.tsx:5` 的「无测量值不补零」原则）。

### 6.4 与积分扣费的关系：展示折算积分吗

- **展示「本回合扣了多少积分」，不展示 USD**。积分是产品内唯一计价单位（`ai_model_catalog.credit_cost`，`StudioAgentSendAdmission.java:78-89`）。
- **不按 token 实时折算积分**：现有扣费是「每回合固定 `creditCost`」（`StudioAgentTurnRunner.java:188-190`），与 token 无关；如果展示「本回合 token × 单价 = X 积分」，会和实际扣费对不上。要展示就展示**实际扣费**，并注明「按次计费，与 token 无关」。
- 未来的「按 token 计费」如果要做，是计费改造（另立任务），不是 G8 的展示改动；本文只要求接口留出 `creditsCharged` 字段。
- BYOK：`modelCreditCost` 返回 0（`StudioAgentSendAdmission.java:82-86`），前端不显示积分徽标。

### 6.5 管理端

- `llm_usage_daily.cache_tokens` 开始有值后，`web/app/admin/usage/page.tsx:95-148` 增加「缓存命中」列（当前无此列），数据已由 `LlmUsageAggregateResponseDTO.java:18` 下发。
- 管理端**不展示**用户侧的记忆正文；只展示 token/请求/错误。

---

## 7. 分期与拆包

四个 PR，按依赖排序。每个 PR 都能独立回滚；PR1 是其余三个的计量基础。

### PR1 — G8 用量落库与展示（最小、先做）

- 范围：§6 的字段扩展（`AgentResult` 扩字段、`agent_message` 三列、DTO/SSE/前端消息底部与会话头部）、`LlmUsageRecordingAspect` 补缓存、删除未引用的 `ai-elements/context.tsx`（及 `tokenlens` 若无他用）。
- 依赖：无。
- 验收证据：
  - `mvn test -f backend/pom.xml` 通过，且新增单测：`AgentResult` 投影保留 cache 字段；`agent_message` 插入/读取新列；usage 聚合接口返回合计。
  - `npm run build --prefix web` + `npm run lint --prefix web` 通过；`agent-context-meter` 与消息尾部用量快照测试。
  - 手工：一轮真实对话后，`select token_input, cache_read_tokens from agent_message order by created_at desc limit 1` 有非空缓存值（若渠道不返回则为空，页面显示 `—`）。

### PR2 — G6 上下文压缩

- 范围：§3 的 `CompactPolicy` 实现（token 触发、失败不丢条目、切点对齐）、`StudioAgentFactory` 注入 `compactPolicy`、摘要调用端口与计量、`agent_memory_snapshot` 写入、`memory.compacted` 事件与分隔条 UI。
- 依赖：PR1（触发基线用 `token_input`；摘要调用计量复用同一套字段）。
- 验收证据：
  - 单测：估算器在「中文 2.5 字符/token」下的边界；`shouldCompact` 在 0.75 阈值两侧；摘要失败时 memory 条目数不变（这是防回归的核心用例）。
  - 集成测试：构造 120 条 items 的会话，跑一轮，断言 `agent_memory_snapshot` 新增一行且 `ai4j_agent_session.snapshot_json` 的 summary 非空、items 数下降。
  - 手工：长会话触发一次压缩，前端出现分隔条且展开可见摘要。

### PR3 — G6 跨会话记忆与 `memory_search`

- 范围：§4 的建表与 `pg_trgm` 扩展、抽取任务、`memory_search` 工具、设置页列表/删除/开关、导出接入。
- 依赖：PR1（抽取调用的用量计量）；与 PR2 无代码依赖，可并行。
- 验收证据：
  - 迁移在空库与既有库各跑一次（Flyway）。
  - 单测：`memory_search` 的租户注入（模型传 `projectId` 被忽略）、空结果、limit 上限、软删后不可见。
  - 集成测试：A 项目写入记忆后，B 项目会话检索不到；删除用户后记忆级联消失。
  - 手工：两轮不同会话在同一项目里，第二轮能检索到第一轮沉淀的设定。

### PR4 — E3/G7 思考等级

- 范围：§5 的枚举、目录能力 schema + admin 校验、请求映射（overlay context）、偏好表与接口、Composer 选择器、`maxOutputTokens` 按能力覆盖。
- 依赖：无（可与 PR1 并行，但会改 `StudioAgentFactory`，建议排在 PR1 之后减少冲突）。
- 验收证据：
  - 单测：`OFF` 不发参数；`supported=false` 不发参数；`HIGH` 在 `levels=[low,medium]` 时降到 `medium`；`budgetTokens` ≥ `maxOutputTokens` 时降档。
  - 契约测试：mock 模型客户端，断言 `AgentPrompt.reasoning` / `extraBody.thinking` 的实际取值（OpenAI 方言与 Anthropic 方言各一例）。
  - 手工：对两个真实模型各发一次 `HIGH`，记录是否 400、是否出现 `reasoning.delta`（**未实测的模型能力不得写进目录 `supported=true`**）。

### 可合并/可拆的边界

- PR2 与 PR3 都改 `memory` 相关表与前端设置页，但一个动 `agent_memory_snapshot`、一个动 `agent_project_memory`，文件不重叠，可并行。
- PR4 与 PR1 都改 `StudioAgentFactory`/`AgentResult`：如果并行，PR4 只加 overlay 与能力读取，不改 `AgentResult` 结构，冲突面可控。

---

## 8. 未决点清单

> 裁决（2026-11-13）：owner 采纳下表 16 项的全部推荐选项，作为 PR1–PR4 的实现依据；二期项（#1 C、#7 B 默认化、#15 B、#16 B）不在本轮范围。

| # | 问题 | 选项 | 推荐（已采纳） | 理由 |
|---|---|---|---|---|
| 1 | 记忆粒度 | A 项目级；B 用户级；C 两者 | **A（v1）**，C 放二期 | 创作设定跨项目复用会串味；用户级要额外的个人/团队权限矩阵 |
| 2 | 记忆存储 | A `pg_trgm`；B 内置 FTS + 中文分词；C `pgvector` | **A** | 官方镜像零改动；中文分词要换镜像/编译；向量要 embedding 供应商与重嵌入成本 |
| 3 | 压缩触发 | A token 估算；B 消息条数；C 两者（token 主 + 条数兜底） | **C** | 条数与长度不相关；纯 token 估算在工具结果异常时会失真 |
| 4 | 压缩失败语义 | A 保留原 memory；B 丢弃旧条目留占位摘要（ai4j `LlmCompactPolicy` 现状） | **A** | B 是静默数据丢失，长会话不可接受 |
| 5 | 压缩是否可见 | A 完全静默；B 分隔条 + 可展开摘要；C 弹窗确认 | **B** | 静默会让用户误判模型变笨；弹窗打断创作 |
| 6 | 压缩调用是否扣积分 | A 不扣，只计 usage；B 按次扣；C 按 token 扣 | **A** | 压缩是平台为避免 400 的成本；扣费会激励用户拒绝压缩 |
| 7 | 摘要模型 | A 同会话模型；B 目录里的廉价模型；C 固定平台模型 | **A 为默认，B 作为可配项** | 同会话模型零额外凭据解析；但高端模型做摘要太贵，留 `zhiying.agent.compact.model` 配置口 |
| 8 | 思考等级档数 | A 3 档；B 4 档（关/低/中/高）；C 5 档含极限 | **B** | 4 档能映射到主流三档 + 关闭；第 5 档多数上游无对应，只能猜 |
| 9 | 能力声明位置 | A `metadata_json.reasoning`；B 新增列；C 独立能力表 | **A** | 已透传前端与 admin；新增列要动三处 select；独立表对单模型单能力过重 |
| 10 | 偏好存储 | A 新表 `(user_id, model_id)`；B 会话 metadata；C 前端 localStorage | **A** | 跨会话、跨设备；会话会被归档；localStorage 换设备即丢 |
| 11 | 缓存用量落点 | A `agent_message` 按回合落（读/写/推理）；B 只写 trace span；C 只写日聚合 | **A（+C 同步补）** | 每回合展示必须按消息；日聚合是管理端；trace 是排障面 |
| 12 | `ai-elements/context.tsx` | A 接真实数据；B 删除，保留自研环 | **B** | 语义重复；USD 口径与本仓积分冲突 |
| 13 | 积分展示口径 | A 只展示 token；B token + 实际扣费积分；C 展示 USD 估算 | **B**，不做 C | 实际扣费可核对；USD 估算会与实际账单不符 |
| 14 | `memory_record` 工具 | A v1 不加；B 加 | **A** | 自动抽取已覆盖基线；写工具多一条脏数据路径 |
| 15 | 记忆关闭开关粒度 | A 项目级；B 用户级；C 两者 | **A（v1）** | 企业客户按项目授权；用户级开关与个人记忆一期做 |
| 16 | 压缩后是否裁剪 reasoning 历史 | A 不裁剪（保留在 parts）；B 压缩时丢弃旧 reasoning | **A（v1）**，B 作为二期可配 | reasoning 是消息展示的一部分；丢弃会让历史消息「缺一段」；但要注意留存成本 |

---

## 9. 证据与核对方法

本文的仓库引用用以下命令核对（在工作树根执行，PowerShell 需先设 UTF-8）：

```powershell
[Console]::OutputEncoding=[Text.Encoding]::UTF8
# 单点核对（示例）
Select-String -Path 'backend\zhiying-backend-infrastructure\src\main\java\io\github\lnyocly\zhiying\infrastructure\agent\runtime\StudioAgentFactory.java' -Pattern 'memorySupplier|maxOutputTokens'
# 全仓否定性结论（示例：确认没有压缩/裁剪）
Select-String -Path (Get-ChildItem 'backend' -Recurse -Include '*.java' -File | ForEach-Object FullName) -Pattern 'compactPolicy|contextProjector|contextBudget'
```

ai4j 的行号来自解包后的 sources jar（`ai4j-agent-2.8.1-sources.jar` 等），路径形如
`io/github/lnyocly/ai4j/agent/compact/LlmCompactPolicy.java:149-157`；这些不是本仓文件，`test -f` 不适用，
核对方式是解包后 `Select-String` 同名符号。本文引用的本仓路径清单（每个都应存在）：

- `backend/pom.xml`
- `backend/docker-compose.yml`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V7__create_agent_sessions.sql`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V8__ai4j_agent_session_store.sql`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V10__provider_credits_admin.sql`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V16__rename_tables_by_domain.sql`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V27__llm_usage_daily.sql`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V28__agent_trace_span_and_message_parts.sql`
- `backend/zhiying-backend-app/src/main/resources/db/migration/V41__project_members.sql`
- `backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/agent/adapter/port/AgentRuntimePort.java`
- `backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/operations/adapter/port/LlmUsagePort.java`
- `backend/zhiying-backend-api/src/main/java/io/github/lnyocly/zhiying/api/agent/dto/AgentMessageResponseDTO.java`
- `backend/zhiying-backend-api/src/main/java/io/github/lnyocly/zhiying/api/agent/dto/ModelCatalogItemResponseDTO.java`
- `backend/zhiying-backend-api/src/main/java/io/github/lnyocly/zhiying/api/operations/dto/LlmUsageAggregateResponseDTO.java`
- `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentCaseImpl.java`
- `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentTurnRunner.java`
- `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/AgentPartsCollector.java`
- `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentSendAdmission.java`
- `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/LlmUsageRecordingAspect.java`
- `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/studio/ProjectWorkspaceCaseImpl.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioTool.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioAgentFactory.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioReactAgentGateway.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioHarnessSliceSupport.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/Ai4jAgentEventBridge.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/llm/ModelProtocol.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/dao/IAgentSessionDao.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/dao/IAgentMessageDao.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/dao/IModelCatalogDao.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/trace/JdbcAgentTraceExporter.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/operations/monitor/LlmUsageAdapter.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/operations/monitor/LlmUsageStore.java`
- `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/operations/dao/ILlmUsageDao.java`
- `backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/http/agent/StudioAgentController.java`
- `backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/http/operations/LlmUsageController.java`
- `web/app/admin/usage/page.tsx`
- `web/components/agent/agent-context-meter.tsx`
- `web/components/agent/agent-message-parts.tsx`
- `web/components/agent/agent-panel.tsx`
- `web/components/agent/agent-panel-composer.tsx`
- `web/components/ai-elements/context.tsx`
- `web/lib/zhiying/admin/ops-monitor.ts`
- `web/lib/zhiying/studio-agent/types.ts`
- `web/lib/zhiying/studio-agent/run-stream-reducer.ts`
