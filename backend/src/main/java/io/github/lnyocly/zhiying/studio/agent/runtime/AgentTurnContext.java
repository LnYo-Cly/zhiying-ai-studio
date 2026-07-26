package io.github.lnyocly.zhiying.studio.agent.runtime;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Request-scoped context for Root Agent tools (workspace snapshot + proposed ops).
 */
public final class AgentTurnContext {

    private static final ThreadLocal<AgentTurnContext> CURRENT = new ThreadLocal<>();

    private final String userId;
    private final String workspaceId;
    private final String sessionId;
    private final Map<String, Object> workspaceSnapshot;
    private final List<Map<String, Object>> proposedOpBatches = new CopyOnWriteArrayList<>();

    public AgentTurnContext(String userId, String workspaceId, String sessionId, Map<String, Object> workspaceSnapshot) {
        this.userId = userId;
        this.workspaceId = workspaceId;
        this.sessionId = sessionId;
        this.workspaceSnapshot = workspaceSnapshot == null ? Map.of() : workspaceSnapshot;
    }

    public static void set(AgentTurnContext ctx) { CURRENT.set(ctx); }
    public static AgentTurnContext get() { return CURRENT.get(); }
    public static void clear() { CURRENT.remove(); }

    public String getUserId() { return userId; }
    public String getWorkspaceId() { return workspaceId; }
    public String getSessionId() { return sessionId; }
    public Map<String, Object> getWorkspaceSnapshot() { return workspaceSnapshot; }

    public void addProposedOps(Map<String, Object> batch) {
        if (batch != null) proposedOpBatches.add(batch);
    }

    public List<Map<String, Object>> getProposedOpBatches() {
        return new ArrayList<>(proposedOpBatches);
    }
}
