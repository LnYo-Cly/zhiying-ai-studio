package io.github.lnyocly.zhiying.domain.agent.model;

import java.util.Map;

public final class AgentTurnContext {
    private static final ThreadLocal<AgentTurnContext> CURRENT = new ThreadLocal<>();
    private final String userId;
    /** 回合所属项目（agent_session.project_id）；未绑定画布项目的会话为 null。 */
    private final String projectId;
    private final String workspaceId;
    private final String sessionId;
    private final Map<String, Object> workspaceSnapshot;
    private final ApprovalGrant approvalGrant;
    private final AgentPermissionMode permissionMode;
    private final boolean opening;

    public AgentTurnContext(String userId, String workspaceId, String sessionId, Map<String, Object> workspaceSnapshot) {
        this(userId, null, workspaceId, sessionId, workspaceSnapshot, null, null, false);
    }

    public AgentTurnContext(String userId, String workspaceId, String sessionId,
                            Map<String, Object> workspaceSnapshot, ApprovalGrant approvalGrant) {
        this(userId, null, workspaceId, sessionId, workspaceSnapshot, approvalGrant, null, false);
    }

    public AgentTurnContext(String userId, String workspaceId, String sessionId,
                             Map<String, Object> workspaceSnapshot, ApprovalGrant approvalGrant,
                             AgentPermissionMode permissionMode) {
        this(userId, null, workspaceId, sessionId, workspaceSnapshot, approvalGrant, permissionMode, false);
    }

    public AgentTurnContext(String userId, String workspaceId, String sessionId,
                            Map<String, Object> workspaceSnapshot, ApprovalGrant approvalGrant,
                            AgentPermissionMode permissionMode, boolean opening) {
        this(userId, null, workspaceId, sessionId, workspaceSnapshot, approvalGrant, permissionMode, opening);
    }

    /**
     * 带项目 id 的回合上下文（Y3-PR3）：项目记忆的租户边界只从这里取，
     * 模型入参里没有 projectId（设计 §4.4）。
     */
    public AgentTurnContext(String userId, String projectId, String workspaceId, String sessionId,
                            Map<String, Object> workspaceSnapshot, ApprovalGrant approvalGrant,
                            AgentPermissionMode permissionMode, boolean opening) {
        this.userId = userId;
        this.projectId = projectId;
        this.workspaceId = workspaceId;
        this.sessionId = sessionId;
        this.workspaceSnapshot = workspaceSnapshot == null ? Map.of() : workspaceSnapshot;
        this.approvalGrant = approvalGrant;
        this.permissionMode = permissionMode == null ? AgentPermissionMode.DEFAULT : permissionMode;
        this.opening = opening;
    }

    public static void set(AgentTurnContext context) { CURRENT.set(context); }
    public static AgentTurnContext get() { return CURRENT.get(); }
    public static void clear() { CURRENT.remove(); }
    public String getUserId() { return userId; }
    public String getProjectId() { return projectId; }
    public String getWorkspaceId() { return workspaceId; }
    public String getSessionId() { return sessionId; }
    public Map<String, Object> getWorkspaceSnapshot() { return workspaceSnapshot; }

    /** Session-scoped tool permission mode; the executor enforces read-only on write tools. */
    public AgentPermissionMode getPermissionMode() { return permissionMode; }

    /** First turn on an empty canvas (host-marked): batch proposes must declare their episode. */
    public boolean isOpening() { return opening; }

    /**
     * Present only on the turn that resumes an APPROVAL wait: which tool was decided,
     * the exact arguments that were approved/denied, and the delivered payload.
     */
    public ApprovalGrant getApprovalGrant() { return approvalGrant; }

    /**
     * One durable approval decision carried into the resumed turn. {@code arguments}
     * is the parsed tool-call arguments map from the wait payload; a retried call is
     * the approved invocation only when tool name and arguments both match.
     */
    public record ApprovalGrant(String toolName, Map<String, Object> arguments,
                                boolean approved, Map<String, Object> delivery,
                                String callId, String effectiveArgumentsJson) {
        /** Pre-batch construction used by compatibility hosts/tests. */
        public ApprovalGrant(String toolName, Map<String, Object> arguments,
                             boolean approved, Map<String, Object> delivery) {
            this(toolName, arguments, approved, delivery, null, null);
        }
    }
}
