package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.compact.CompactPolicy;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMemorySnapshotDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMessageDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Y3-PR2 / G6 压缩接线：把 {@code zhiying.agent.compact.*} 配置、审计 DAO 与摘要端口聚成一个
 * Spring bean，再按回合产出 {@link StudioCompactPolicy}。
 *
 * <p>为什么要按回合新建策略：{@code StudioAgentFactory} 按 route 记忆 {@code Agent}
 * （同一实例被不同用户、不同会话复用），而压缩要写带 {@code session_id}/{@code user_id}
 * 的审计行、还要按会话取上一回合的实测基线。策略因此挂在每回合的 {@code AgentContext} overlay 上
 * （{@code AgentReasoningOverlay.open}），而不是 build 时挂到共享的 Agent 上——
 * 注入点仍是 ai4j 的 {@code AgentContext.compactPolicy}（{@code AgentBuilder.java:377-379}）。
 */
@Component
public class StudioCompactionSupport {

    private final AgentCompactionPort port;
    private final IAgentMessageDao messages;
    private final IAgentMemorySnapshotDao snapshots;
    private final IModelCatalogDao catalog;
    private final ObjectMapper json;
    private final StudioCompactPolicy.Settings settings;

    public StudioCompactionSupport(AgentCompactionPort port,
                                   IAgentMessageDao messages,
                                   IAgentMemorySnapshotDao snapshots,
                                   IModelCatalogDao catalog,
                                   ObjectMapper json,
                                   @Value("${zhiying.agent.compact.default-context-tokens:32000}")
                                   int defaultContextTokens,
                                   @Value("${zhiying.agent.compact.model:}") String compactModel,
                                   @Value("${zhiying.agent.compact.keep-recent-items:8}") int keepRecentItems,
                                   @Value("${zhiying.agent.compact.keep-recent-turns:2}") int keepRecentTurns,
                                   @Value("${zhiying.agent.compact.max-items:200}") int maxItems,
                                   @Value("${zhiying.agent.compact.max-summarize-items:60}") int maxSummarizeItems,
                                   @Value("${zhiying.agent.compact.max-summarize-chars:24000}") int maxSummarizeChars) {
        this.port = port;
        this.messages = messages;
        this.snapshots = snapshots;
        this.catalog = catalog;
        this.json = json;
        this.settings = new StudioCompactPolicy.Settings(defaultContextTokens, compactModel,
                keepRecentItems, keepRecentTurns, maxItems, maxSummarizeItems, maxSummarizeChars);
    }

    /** 一回合一个策略实例：会话身份（审计行）与估算基线都随回合走。 */
    CompactPolicy policy(AgentRuntimePort.ChatRequest request, StudioCompactPolicy.RouteResolver routes) {
        return new StudioCompactPolicy(request, settings, routes, port, catalog, messages, snapshots, json);
    }
}
