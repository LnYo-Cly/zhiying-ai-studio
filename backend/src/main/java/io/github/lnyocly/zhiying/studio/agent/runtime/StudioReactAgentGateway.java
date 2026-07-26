package io.github.lnyocly.zhiying.studio.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentResult;
import io.github.lnyocly.ai4j.agent.AgentSession;
import io.github.lnyocly.ai4j.agent.Agents;
import io.github.lnyocly.ai4j.agent.memory.InMemoryAgentMemory;
import io.github.lnyocly.ai4j.agent.session.AgentSessionMetadata;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStoreConfig;
import io.github.lnyocly.ai4j.agent.tool.StaticToolRegistry;
import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.platform.anthropic.chat.AnthropicMessagesService;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.studio.agent.llm.StudioLlmProperties;
import jakarta.annotation.PostConstruct;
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
public class StudioReactAgentGateway {

    private final DataSource dataSource;
    private final StudioLlmProperties llmProperties;
    private final ObjectMapper objectMapper;

    private AgentSessionStore sessionStore;
    private final ConcurrentHashMap<String, Agent> agentsByRoute = new ConcurrentHashMap<>();

    public StudioReactAgentGateway(DataSource dataSource, StudioLlmProperties llmProperties, ObjectMapper objectMapper) {
        this.dataSource = dataSource;
        this.llmProperties = llmProperties;
        this.objectMapper = objectMapper;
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

    public AgentResult chat(
            String ai4jSessionId,
            String userId,
            String workspaceId,
            String modelId,
            String userText
    ) throws Exception {
        ProviderRoute route = resolveRoute(modelId);
        Agent agent = agentsByRoute.computeIfAbsent(route.cacheKey(), key -> buildAgent(route));

        AgentSession session;
        AgentSessionSnapshot existing = sessionStore.load(ai4jSessionId);
        if (existing != null) {
            session = agent.resumeSession(ai4jSessionId);
        } else {
            Map<String, Object> attrs = new LinkedHashMap<>();
            attrs.put("userId", userId);
            attrs.put("workspaceId", workspaceId);
            attrs.put("modelId", modelId);
            attrs.put("providerId", route.providerId());
            attrs.put("protocol", route.protocol());
            long now = System.currentTimeMillis();
            AgentSessionMetadata metadata = new AgentSessionMetadata(ai4jSessionId, now, now, attrs);
            AgentSessionSnapshot bootstrap = new AgentSessionSnapshot(metadata, null, null);
            session = agent.newSession(bootstrap);
        }

        Object owner = session.getMetadata("userId");
        if (owner != null && !userId.equals(String.valueOf(owner))) {
            throw new IllegalStateException("ai4j session owner mismatch");
        }
        session.putMetadata("userId", userId);
        session.putMetadata("workspaceId", workspaceId);

        try {
            AgentResult result = session.run(userText);
            session.save();
            return result;
        } catch (AskUserNeededException ask) {
            // Persist partial memory so resume keeps context.
            try {
                session.save();
            } catch (Exception ignored) {
                // still surface ask-user to host
            }
            throw ask;
        }
    }

    private Agent buildAgent(ProviderRoute route) {
        return Agents.react()
                .anthropicMessages(route.apiKey(), route.baseUrl())
                .model(route.modelId())
                .systemPrompt(
                        "你是知影创作工作台的 Root 创作 Agent。"
                                + "服务短剧/分镜/资产一致性；回答简洁可执行。"
                                + "可用工具：ask_user、workspace_get_summary、workspace_propose_ops、list_models、request_generation。"
                                + "缺关键选择时用 ask_user；改画布只用 workspace_propose_ops 提议，不要谎称已改。"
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

    private ProviderRoute resolveRoute(String modelId) {
        String id = modelId == null ? "" : modelId.toLowerCase(Locale.ROOT);
        StudioLlmProperties.Provider minimax = llmProperties.getMinimax();
        StudioLlmProperties.Provider glm = llmProperties.getGlm();
        if (id.contains("glm")) {
            requireKey(glm.getApiKey(), "glm");
            return new ProviderRoute(
                    "glm",
                    modelId,
                    "anthropic_messages",
                    normalizeHost(glm.getBaseUrl()),
                    glm.getApiKey()
            );
        }
        requireKey(minimax.getApiKey(), "minimax");
        return new ProviderRoute(
                "minimax",
                modelId == null || modelId.isBlank() ? "minimax-m3" : modelId,
                "anthropic_messages",
                normalizeHost(minimax.getBaseUrl()),
                minimax.getApiKey()
        );
    }

    private static void requireKey(String key, String name) {
        if (key == null || key.isBlank()) {
            throw new IllegalStateException("missing API key for provider: " + name);
        }
    }

    private static String normalizeHost(String baseUrl) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return "https://api.anthropic.com/";
        }
        return baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    private record ProviderRoute(String providerId, String modelId, String protocol, String baseUrl, String apiKey) {
        String cacheKey() {
            return providerId + "|" + modelId + "|" + baseUrl;
        }
    }
}
