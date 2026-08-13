package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentBuilder;
import io.github.lnyocly.ai4j.agent.AgentResult;
import io.github.lnyocly.ai4j.agent.AgentSession;
import io.github.lnyocly.ai4j.agent.Agents;
import io.github.lnyocly.ai4j.agent.memory.InMemoryAgentMemory;
import io.github.lnyocly.ai4j.agent.session.AgentSessionMetadata;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStoreConfig;
import io.github.lnyocly.ai4j.agent.skill.AgentSkillResolver;
import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.agent.tool.StaticToolRegistry;
import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.platform.anthropic.chat.AnthropicMessagesService;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import io.github.lnyocly.zhiying.infrastructure.agent.skill.Ai4jSkillCatalogAdapter;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Multi-user ReAct gateway with host-mediated ask_user function call.
 */
@Component
public class StudioReactAgentGateway implements AgentRuntimePort {

    private final DataSource dataSource;
    private final StudioLlmProperties llmProperties;
    private final ProviderResolver providerResolver;
    private final ObjectMapper objectMapper;
    private final SkillCatalogPort skillCatalog;
    private final AgentSkillResolver skillResolver;

    private AgentSessionStore sessionStore;
    private final ConcurrentHashMap<String, Agent> agentsByRoute = new ConcurrentHashMap<>();

    public StudioReactAgentGateway(DataSource dataSource, StudioLlmProperties llmProperties,
                                   ProviderResolver providerResolver, ObjectMapper objectMapper) {
        this(dataSource, llmProperties, providerResolver, objectMapper, null);
    }

    @Autowired
    public StudioReactAgentGateway(DataSource dataSource, StudioLlmProperties llmProperties,
                                   ProviderResolver providerResolver, ObjectMapper objectMapper,
                                   Ai4jSkillCatalogAdapter skillCatalog) {
        this.dataSource = dataSource;
        this.llmProperties = llmProperties;
        this.providerResolver = providerResolver;
        this.objectMapper = objectMapper;
        this.skillCatalog = skillCatalog;
        this.skillResolver = skillCatalog == null ? null : skillCatalog.agentSkillResolver();
    }

    @PostConstruct
    void init() {
        this.sessionStore = new JdbcAgentSessionStore(
                JdbcAgentSessionStoreConfig.builder()
                        .dataSource(dataSource)
                        .tableName("ai4j_agent_session")
                        .initializeSchema(false)
                        .build()
        );
        Configuration configuration = new Configuration();
        AnthropicConfig anthropicConfig = new AnthropicConfig();
        anthropicConfig.setApiHost("https://api.anthropic.com/");
        anthropicConfig.setApiKey("");
        configuration.setAnthropicConfig(anthropicConfig);
        // messages service constructed inside Agents.react().anthropicMessages(...)
    }

    /**
     * Whether a catalog entry can actually be driven: the protocol needs a builder branch
     * and the provider needs a key. Callers should refuse the session rather than let every
     * turn degrade into the dial-tone fallback.
     */
    public String unsupportedReason(String providerId, String protocolWire) {
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        if (protocol == null) {
            return "unknown protocol: " + protocolWire;
        }
        if (!protocol.hasAgentGateway()) {
            return "protocol has no agent runtime yet: " + protocol.wireName();
        }
        if (resolveEndpoint(providerId) == null) {
            return "no configured provider: " + providerId;
        }
        return null;
    }

    /**
     * DB provider takes precedence over yml. Yml/env fallback is only allowed when admin has
     * no row for this id; disabled/unusable DB rows hard-stop.
     */
    private Endpoint resolveEndpoint(String providerId) {
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(providerId);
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

    @Override
    public AgentRuntimePort.AgentResult chat(AgentRuntimePort.ChatRequest request) {
        ProviderRoute route = resolveRoute(request.providerId(), request.modelId(), request.protocol());
        Agent agent = agentsByRoute.computeIfAbsent(route.cacheKey(), key -> buildAgent(route));
        List<String> selectedSkillNames = request.selectedSkillNames() == null
                ? List.of() : List.copyOf(request.selectedSkillNames());

        AgentSession session;
        AgentSessionSnapshot existing = sessionStore.load(request.ai4jSessionId());
        if (existing != null) {
            session = agent.resumeSession(request.ai4jSessionId());
        } else {
            Map<String, Object> attrs = new LinkedHashMap<>();
            attrs.put("userId", request.userId());
            attrs.put("workspaceId", request.workspaceId());
            attrs.put("sessionId", request.sessionId());
            attrs.put("modelId", request.modelId());
            attrs.put("providerId", route.providerId());
            attrs.put("protocol", route.protocol());
            long now = System.currentTimeMillis();
            AgentSessionMetadata metadata = new AgentSessionMetadata(request.ai4jSessionId(), now, now, attrs);
            AgentSessionSnapshot bootstrap = new AgentSessionSnapshot(metadata, null, null);
            session = agent.newSession(bootstrap);
        }

        Object owner = session.getMetadata("userId");
        if (owner != null && !request.userId().equals(String.valueOf(owner))) {
            throw new IllegalStateException("ai4j session owner mismatch");
        }
        session.putMetadata("userId", request.userId());
        session.putMetadata("workspaceId", request.workspaceId());

        try {
            AgentRequest agentRequest = AgentRequest.builder()
                    .input(request.userText())
                    .selectedSkills(selectedSkillNames)
                    .build();
            io.github.lnyocly.ai4j.agent.AgentResult result = session.run(agentRequest);
            session.save();
            return new AgentRuntimePort.AgentResult(
                    result.getOutputText(),
                    result.getSteps(),
                    result.getInputTokens(),
                    result.getOutputTokens()
            );
        } catch (AgentRuntimePort.AgentUserInputRequiredException ask) {
            // Persist partial memory so resume keeps context.
            try {
                session.save();
            } catch (Exception ignored) {
                // still surface ask-user to host
            }
            throw ask;
        } catch (Exception ex) {
            throw new IllegalStateException("agent runtime failed", ex);
        }
    }

    private Agent buildAgent(ProviderRoute route) {
        AgentBuilder transport = switch (route.protocol()) {
            case ANTHROPIC_MESSAGES -> Agents.react().anthropicMessages(route.apiKey(), route.baseUrl());
            case OPENAI_CHAT_COMPLETIONS -> Agents.react().openAiChat(route.apiKey(), route.baseUrl());
            default -> throw new IllegalStateException("no agent transport for protocol: " + route.protocol().wireName());
        };
        AgentBuilder builder = transport;
        if (skillResolver != null) builder.skillResolver(skillResolver);
        return builder
                .model(route.modelId())
                .systemPrompt(
                        "你是知影创作工作台的 Root 创作 Agent，服务短剧/分镜/资产一致性。"
                                + "你的核心职责是帮用户把创意落地为画布操作和生成任务，而不是长篇大论。"
                                + "\n\n工具使用规则（优先级从高到低）："
                                + "\n1. 用户明确要求生成（包含「生成」「视频」「图片」「调用 request_generation」等关键词）时"
                                + "→ 立即调用 request_generation，不要先给建议或规划。用户已经给了参数就直接执行。"
                                + "\n2. 用户要求添加/修改/删除画布元素时 → 调用 workspace_propose_ops 提议操作。"
                                + "\n3. 缺少关键参数无法安全执行时 → 调用 ask_user 给出选项让用户选择。"
                                + "\n4. 只有在用户要求创意建议、剧本规划等纯文本场景 → 才用文字回复。"
                                + "\n\n禁止：用户要求生成时回长文本建议；谎称已执行操作（工具只提议，由宿主应用）。"
                                + "\n可用工具：ask_user、workspace_get_summary、workspace_propose_ops、list_models、request_generation。"
                )
                .instructions(
                        "Use workspace_get_summary before proposing ops when a snapshot exists. "
                                + "Prefer ask_user when a missing choice blocks a safe action. "
                                + "Keep final answers concise."
                )
                .toolRegistry(new StaticToolRegistry(HostStudioToolExecutor.allToolSpecs()))
                .toolExecutor(new HostStudioToolExecutor(objectMapper))
                .memorySupplier(InMemoryAgentMemory::new)
                .sessionStore(sessionStore)
                .maxOutputTokens(1024)
                .build();
    }

    /** Routes off the catalog's providerId/protocol; the model id is never pattern-matched. */
    private ProviderRoute resolveRoute(String providerId, String modelId, String protocolWire) {
        String reason = unsupportedReason(providerId, protocolWire);
        if (reason != null) {
            throw new IllegalStateException(reason);
        }
        Endpoint endpoint = resolveEndpoint(providerId);
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        return new ProviderRoute(
                providerId,
                modelId,
                protocol,
                normalizeHost(endpoint.baseUrl(), protocol),
                endpoint.apiKey()
        );
    }

    private static String normalizeHost(String baseUrl, ModelProtocol protocol) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return protocol == ModelProtocol.OPENAI_CHAT_COMPLETIONS
                    ? "https://api.openai.com/v1/"
                    : "https://api.anthropic.com/";
        }
        return baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    private record ProviderRoute(String providerId, String modelId, ModelProtocol protocol, String baseUrl, String apiKey) {
        String cacheKey() {
            return providerId + "|" + protocol.wireName() + "|" + modelId + "|" + baseUrl;
        }
    }
}
