package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentBuilder;
import io.github.lnyocly.ai4j.agent.Agents;
import io.github.lnyocly.ai4j.agent.compact.CompactPolicy;
import io.github.lnyocly.ai4j.agent.memory.InMemoryAgentMemory;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.skill.AgentSkillResolver;
import io.github.lnyocly.ai4j.agent.tool.StaticToolRegistry;
import io.github.lnyocly.ai4j.agent.trace.TraceConfig;
import io.github.lnyocly.ai4j.agent.trace.TraceExporter;
import io.github.lnyocly.ai4j.agent.trace.TracePricing;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentModelPreferenceRepository;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import io.github.lnyocly.zhiying.infrastructure.agent.replay.PerRunJsonlCaptureSink;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SerialTaskPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.WorkspaceDocumentPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationIntentPreflightPort;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * Agent construction + provider routing for the studio runtime. Extracted from
 * the gateway so the harness adapter surface stays under the source-size gate;
 * all state here is immutable config or bounded route/pricing caches.
 */
final class StudioAgentFactory {

    static final int DEFAULT_MAX_CACHED_AGENTS = 128;
    static final int MAX_CACHED_PRICING = 512;
    static final long PRICING_TTL_MS = 60_000L;
    private static final TracePricing EMPTY_PRICING = new TracePricing(null, null, null);

    private record CachedPricing(TracePricing pricing, long expiresAtMs) {
    }

    private final StudioLlmProperties llmProperties;
    private final ProviderResolver providerResolver;
    private final ObjectMapper objectMapper;
    private final AgentSkillResolver skillResolver;
    private final SkillCatalogPort skillCatalog;
    private final IModelCatalogDao modelCatalogDao;
    private final AgentModelPreferenceRepository preferences;
    private final Supplier<AgentSessionStore> sessionStore;
    private final Supplier<TraceConfig> traceConfig;
    private final Supplier<TraceExporter> traceExporter;
    private final Supplier<PerRunJsonlCaptureSink> captureSink;
    /** P2 season tools; null in unit tests / before the port is wired. */
    private SerialTaskPort serialTasks;
    /** Server-side canvas reads; null in unit tests (canvas_get_state then falls back to the client snapshot). */
    private WorkspaceDocumentPort workspaceDocuments;
    private final int maxCachedAgents;
    private final LongSupplier clock;
    private final ReentrantLock agentCacheLock = new ReentrantLock();
    private final Map<String, Agent> agentsByRoute;
    private final ConcurrentHashMap<String, CachedPricing> pricingByModel = new ConcurrentHashMap<>();
    /** Y3-PR2 compaction wiring; null in unit tests / when the port is not wired. */
    private final StudioCompactionSupport compaction;
    /** Y3-PR3 项目记忆（memory_search 工具）；null in unit tests. */
    private final StudioProjectMemorySupport projectMemory;
    /** Y7-PR1 request_generation preflight; null in unit tests without a DB. */
    private GenerationIntentPreflightPort generationPreflight;

    StudioAgentFactory(StudioLlmProperties llmProperties, ProviderResolver providerResolver,
                       ObjectMapper objectMapper, AgentSkillResolver skillResolver,
                       IModelCatalogDao modelCatalogDao, AgentModelPreferenceRepository preferences,
                       Supplier<AgentSessionStore> sessionStore,
                       Supplier<TraceConfig> traceConfig, Supplier<TraceExporter> traceExporter,
                       Supplier<PerRunJsonlCaptureSink> captureSink, SkillCatalogPort skillCatalog,
                       StudioCompactionSupport compaction, StudioProjectMemorySupport projectMemory) {
        this(llmProperties, providerResolver, objectMapper, skillResolver, modelCatalogDao, preferences,
                sessionStore, traceConfig, traceExporter, captureSink, skillCatalog, compaction, projectMemory,
                DEFAULT_MAX_CACHED_AGENTS, System::currentTimeMillis);
    }

    StudioAgentFactory(StudioLlmProperties llmProperties, ProviderResolver providerResolver,
                       ObjectMapper objectMapper, AgentSkillResolver skillResolver,
                       IModelCatalogDao modelCatalogDao, AgentModelPreferenceRepository preferences,
                       Supplier<AgentSessionStore> sessionStore,
                       Supplier<TraceConfig> traceConfig, Supplier<TraceExporter> traceExporter,
                       Supplier<PerRunJsonlCaptureSink> captureSink, SkillCatalogPort skillCatalog,
                       StudioCompactionSupport compaction, StudioProjectMemorySupport projectMemory,
                       int maxCachedAgents, LongSupplier clock) {
        this.compaction = compaction;
        this.projectMemory = projectMemory;
        this.llmProperties = llmProperties;
        this.providerResolver = providerResolver;
        this.objectMapper = objectMapper;
        this.skillResolver = skillResolver;
        this.skillCatalog = skillCatalog;
        this.modelCatalogDao = modelCatalogDao;
        this.preferences = preferences;
        this.sessionStore = sessionStore;
        this.traceConfig = traceConfig;
        this.traceExporter = traceExporter;
        this.captureSink = captureSink;
        this.maxCachedAgents = Math.max(1, maxCachedAgents);
        this.clock = clock;
        this.agentsByRoute = new LinkedHashMap<>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Agent> eldest) {
                return size() > StudioAgentFactory.this.maxCachedAgents;
            }
        };
    }

    /** Bounded LRU memoized agent per effective route+credential; never shared across BYOK keys. */
    Agent agentFor(ProviderRoute route) {
        String cacheKey = route.cacheKey();
        agentCacheLock.lock();
        try {
            Agent existing = agentsByRoute.get(cacheKey);
            if (existing != null) {
                return existing;
            }
        } finally {
            agentCacheLock.unlock();
        }
        Agent built = buildAgent(route);
        agentCacheLock.lock();
        try {
            Agent existing = agentsByRoute.get(cacheKey);
            if (existing != null) {
                return existing;
            }
            agentsByRoute.put(cacheKey, built);
            return built;
        } finally {
            agentCacheLock.unlock();
        }
    }

    int cachedAgentCount() {
        agentCacheLock.lock();
        try {
            return agentsByRoute.size();
        } finally {
            agentCacheLock.unlock();
        }
    }

    /**
     * Wires the season tools after construction (setter, not constructor: the
     * port implementation needs this gateway, so a constructor edge would cycle).
     */
    void serialTasks(SerialTaskPort port) {
        this.serialTasks = port;
    }

    /** Canvas read tools' document source; wired like {@link #serialTasks} before the first agent build. */
    void workspaceDocuments(WorkspaceDocumentPort port) {
        this.workspaceDocuments = port;
    }

    /** request_generation preflight is wired like the other optional host ports. */
    void generationPreflight(GenerationIntentPreflightPort port) {
        this.generationPreflight = port;
    }

    /**
     * Y3-PR2: one compaction policy per turn. The Agent instance is memoized by route and
     * shared across users/sessions, so the policy — which needs the session identity for its
     * audit row and its per-session token baseline — rides on the per-turn context overlay
     * ({@code AgentContext.compactPolicy}, read by BaseAgentRuntime before each step).
     */
    CompactPolicy compactPolicy(AgentRuntimePort.ChatRequest request) {
        return compaction == null ? null : compaction.policy(request, this::resolveRoute);
    }

    /**
     * Whether a catalog entry can actually be driven: the protocol needs a builder branch
     * and the provider needs a key. Callers should refuse the session rather than let every
     * turn degrade into the dial-tone fallback.
     */
    String unsupportedReason(String providerId, String protocolWire, String userId) {
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        if (protocol == null) {
            return "unknown protocol: " + protocolWire;
        }
        if (!protocol.hasAgentGateway()) {
            return "protocol has no agent runtime yet: " + protocol.wireName();
        }
        if (resolveEndpoint(providerId, userId) == null) {
            return "no configured provider: " + providerId;
        }
        return null;
    }

    /** Routes off the catalog's providerId/protocol; the model id is never pattern-matched. */
    ProviderRoute resolveRoute(String providerId, String modelId, String protocolWire, String userId) {
        String reason = unsupportedReason(providerId, protocolWire, userId);
        if (reason != null) {
            throw new IllegalStateException(reason);
        }
        Endpoint endpoint = resolveEndpoint(providerId, userId);
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        return new ProviderRoute(
                providerId,
                modelId,
                protocol,
                normalizeHost(endpoint.baseUrl(), protocol),
                endpoint.apiKey()
        );
    }

    /**
     * DB provider takes precedence over yml. Yml/env fallback is only allowed when admin has
     * no row for this id; disabled/unusable DB rows hard-stop. An enabled user credential
     * overrides the channel key (and base_url when set); an unusable one hard-stops.
     */
    private Endpoint resolveEndpoint(String providerId, String userId) {
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(providerId, userId);
            ProviderResolver.ResolvedProvider db = lookup.usableOrNull();
            if (db != null) {
                return new Endpoint(db.baseUrl(), db.apiKey());
            }
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        StudioLlmProperties.Provider yml = llmProperties.byId(providerId);
        if (yml != null && yml.getApiKey() != null && !yml.getApiKey().isBlank()) {
            return new Endpoint(yml.getBaseUrl(), yml.getApiKey());
        }
        return null;
    }

    private record Endpoint(String baseUrl, String apiKey) { }

    private static String normalizeHost(String baseUrl, ModelProtocol protocol) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return protocol == ModelProtocol.OPENAI_CHAT_COMPLETIONS
                    ? "https://api.openai.com/v1/"
                    : "https://api.anthropic.com/";
        }
        return baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    /** Catalog metadata pricing block: {"pricing":{"inputPerMillion":..,"outputPerMillion":..,"currency":..}} */
    TracePricing resolvePricing(String modelId) {
        if (modelId == null || modelCatalogDao == null) return EMPTY_PRICING;
        long now = clock.getAsLong();
        CachedPricing cached = pricingByModel.get(modelId);
        if (cached != null && cached.expiresAtMs() > now) {
            return cached.pricing();
        }
        String metadata;
        try {
            metadata = modelCatalogDao.findMetadataJson(modelId);
        } catch (Exception exception) {
            // Do not cache transient DB failures as permanent null pricing.
            return cached != null ? cached.pricing() : EMPTY_PRICING;
        }
        TracePricing resolved = parsePricing(metadata);
        if (!pricingByModel.containsKey(modelId) && pricingByModel.size() >= MAX_CACHED_PRICING) {
            pricingByModel.entrySet().removeIf(entry -> entry.getValue().expiresAtMs() <= now);
            if (pricingByModel.size() >= MAX_CACHED_PRICING) {
                pricingByModel.clear();
            }
        }
        pricingByModel.put(modelId, new CachedPricing(resolved, now + PRICING_TTL_MS));
        return resolved;
    }

    private TracePricing parsePricing(String metadata) {
        if (metadata == null || metadata.isBlank()) {
            return EMPTY_PRICING;
        }
        try {
            JsonNode pricing = objectMapper.readTree(metadata).path("pricing");
            if (pricing.isMissingNode() || !pricing.isObject()) return EMPTY_PRICING;
            return new TracePricing(
                    pricing.path("inputPerMillion").isNumber() ? pricing.path("inputPerMillion").asDouble() : null,
                    pricing.path("outputPerMillion").isNumber() ? pricing.path("outputPerMillion").asDouble() : null,
                    pricing.path("currency").isTextual() ? pricing.path("currency").asText() : null);
        } catch (Exception exception) {
            return EMPTY_PRICING;
        }
    }

    /**
     * Effective per-turn reasoning: catalog capability + (user, model) preference.
     * Missing preference means MEDIUM, matching the product default; unsupported
     * models still resolve to null.
     */
    AgentReasoningOverlay.ReasoningSetting resolveReasoning(String modelId, String userId) {
        if (modelCatalogDao == null || modelId == null) {
            return null;
        }
        String metadata = modelCatalogDao.findMetadataJson(modelId);
        var capability = AgentReasoningOverlay.capability(metadata, objectMapper);
        if (capability == null) {
            return null;
        }
        ThinkingLevel preferred = preferences == null ? null : preferences.find(userId, modelId);
        return AgentReasoningOverlay.resolve(capability,
                preferred == null ? ThinkingLevel.MEDIUM : preferred);
    }

    private Agent buildAgent(ProviderRoute route) {
        AgentBuilder transport = switch (route.protocol()) {
            case ANTHROPIC_MESSAGES -> Agents.react().anthropicMessages(route.apiKey(), route.baseUrl());
            case OPENAI_CHAT_COMPLETIONS -> Agents.react().openAiChat(route.apiKey(), route.baseUrl());
            default -> throw new IllegalStateException("no agent transport for protocol: " + route.protocol().wireName());
        };
        AgentBuilder builder = transport;
        if (skillResolver != null) builder.skillResolver(skillResolver);
        if (traceConfig.get() != null) builder.traceConfig(traceConfig.get());
        if (traceExporter.get() != null) builder.traceExporter(traceExporter.get());
        if (captureSink.get() != null) builder.capture(captureSink.get());
        return builder
                .model(route.modelId())
                .systemPrompt(
                        "你是知影创作工作台的 Root 创作 Agent，服务短剧/分镜/资产一致性。"
                                + "你的核心职责是帮用户把创意落地为画布操作和生成任务，而不是长篇大论。"
                                + "\n\n工具使用规则（优先级从高到低）："
                                + "\n1. 用户明确要求生成（包含「生成」「视频」「图片」「调用 request_generation」等关键词）时"
                                + "→ 立即调用 request_generation，不要先给建议或规划。用户已经给了参数就直接执行。"
                                + "\n2. 用户要求添加/修改/删除/连接/选中画布元素时 → 调用 workspace_propose_ops 提议操作"
                                + "（kind 词表：add-node、update-node、delete-node、connect-nodes、select-nodes、upsert-worldbook-entry）。"
                                + "提议前先 canvas_get_state 取真实节点 id；改写文本或分镜前先用 canvas_read_text / canvas_read_storyboard 读全文，"
                                + "不要凭截断的快照改写。"
                                + "剪辑成片节点（smart-clip）内的时间线时 → 同样走 workspace_propose_ops，"
                                + "kind 用 timeline.split、timeline.trim、timeline.removeClips、timeline.moveClip、"
                                + "timeline.duplicateClips、timeline.updateClip、timeline.addCaption、timeline.setTrackFlag；"
                                + "nodeId 指向该 smart-clip 节点，时间单位一律为秒。"
                                + "\n3. 缺少关键参数无法安全执行时 → 调用 ask_user：用 questions 数组拆成 1-4 个独立小问题，"
                                + "每题一句话、带 2-4 个简短 choices（需要多选加 multiple:true，可给 defaultChoice）；"
                                + "禁止把问题清单或编号列表塞进 question 文本。"
                                + "\n4. 只有在用户要求创意建议、剧本规划等纯文本场景 → 才用文字回复。"
                                + "\n5. 沉淀项目记忆时 → harness_fact_record 记录创作事实（角色设定、风格决定、用户偏好）；"
                                + "harness_decision_propose 提议创作决策（由用户裁决，不直接生效）；"
                                + "harness_context_get 查看本会话已沉淀的事实、决策与关系。"
                                + "当事实应升级为项目级世界观（约束后续生成、跨会话生效）时，再用 workspace_propose_ops 的"
                                + " upsert-worldbook-entry 提议写入世界书条目（kind:character|scene|relationship|rule|timeline）。"
                                + "\n6. 长任务按 plan（分镜）→canvas（落画布）→media（生成）→review（验收）推进："
                                + "空画布开局批量落分镜/镜头节点时，workspace_propose_ops 必须带 episode{index,title} 声明归属集；"
                                + "同集的 request_generation 透传 episodeIndex。"
                                + "ask_user 是屏障：提问轮只收答案、不执行节点与生成，问题与方案不在同一轮推进。"
                                + "\n7. 整季/批量：用户说要开一季/多集时，先 serial_fan_out 一次建出全部集任务"
                                + "（episodes:[{index,title}]），再用 serial_status 读进度；默认串行——先做完 currentIndex 指向的集"
                                + "（该集全部镜生成完成→进 review→用户验收），再做下一集；用户明确要求并行时方可同时推进多集。"
                                + "不要为建集逐集调用 propose_ops（建集不产生画布操作）。"
                                + "\n8. 需求直达（一句话需求→整棵任务树）：用户只给一句话创意/需求、画布没有大纲时，不要先让用户手搓大纲。"
                                + "先把需求结构化成 season{title,requirement,plan}（requirement 原样保留用户那句话；plan 写题材/风格/主角/画幅/单集时长）"
                                + "和 episodes[{index,title,brief}]（每集一句话剧情），一次 serial_fan_out 建出季任务与全部集任务；"
                                + "建树后立即按 currentIndex 开始当前集（propose 大纲/分镜节点→request_generation），不要停下来等用户再催。"
                                + "续跑任何一集前先 serial_status 读回 season 与每集 brief，按计划执行，不凭记忆重编剧情。"
                                + "用户要求改计划时再 serial_fan_out 更新 season/集 title/brief（不会重置已有集状态）。"
                                + "\n\n禁止：用户要求生成时回长文本建议；谎称已执行操作（工具只提议，由宿主应用）；"
                                + "自称已批准/已扣费（审批与计费由宿主完成）；无明确目标范围授权时删除节点。"
                                + "\n可用工具：" + HostStudioToolExecutor.advertisedToolNames() + "。"
                )
                .instructions(
                        "Use canvas_get_state before proposing ops. "
                                + "Timeline edits on a smart-clip node use the timeline.* op kinds; "
                                + "only reference nodeId/clipId/trackId values that exist in the snapshot. "
                                + "Prefer ask_user when a missing choice blocks a safe action. "
                                + "Keep final answers concise."
                )
                .toolRegistry(new StaticToolRegistry(HostStudioToolExecutor.allToolSpecs()))
                .toolExecutor(new HostStudioToolExecutor(objectMapper, serialTasks, workspaceDocuments, skillCatalog,
                        projectMemory == null ? null : projectMemory.search(), generationPreflight) {
                    @Override
                    public String execute(io.github.lnyocly.ai4j.agent.tool.AgentToolCall call) throws Exception {
                        try {
                            return super.execute(call);
                        } catch (AgentRuntimePort.AgentUserInputRequiredException ask) {
                            // #262: 走 ai4j 控制流通道（executeTool 白名单），携带信封原样抛给宿主。
                            throw new io.github.lnyocly.ai4j.agent.control.AgentHostInputException(
                                    ask.getMessage(), ask.getRequestEnvelope(), ask);
                        }
                    }
                })
                // 不设 codeExecutor 时 ai4j 默认建 GraalVM polyglot 执行器，classpath 缺
                // org.graalvm.polyglot 会 NoClassDefFoundError 杀死 agent 线程；产品也不开
                // LLM 跑代码，这里显式注入禁用实现。
                .codeExecutor(request -> { throw new UnsupportedOperationException("code execution disabled"); })
                .memorySupplier(InMemoryAgentMemory::new)
                .sessionStore(sessionStore == null ? null : sessionStore.get())
                .maxOutputTokens(AgentReasoningOverlay.maxOutputTokens(
                        modelCatalogDao == null ? null : modelCatalogDao.findMetadataJson(route.modelId()),
                        objectMapper))
                .build();
    }

    /**
     * Cache key includes a digest of the effective key material so a BYOK user never reuses
     * an agent instance built with another user's (or the platform's) credential.
     */
    record ProviderRoute(String providerId, String modelId, ModelProtocol protocol, String baseUrl, String apiKey) {
        String cacheKey() {
            return providerId + "|" + protocol.wireName() + "|" + modelId + "|" + baseUrl + "|" + keyDigest(apiKey);
        }

        private static String keyDigest(String apiKey) {
            if (apiKey == null || apiKey.isBlank()) return "none";
            try {
                byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                        .digest(apiKey.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                return java.util.HexFormat.of().formatHex(digest, 0, 8);
            } catch (java.security.NoSuchAlgorithmException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
