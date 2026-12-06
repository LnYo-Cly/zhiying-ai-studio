package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.OpenSessionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentSendRateLimitPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;

import java.util.Map;
import java.util.Set;

/**
 * sendMessage 入场门禁（W2a 服务端防线）：
 * 每用户限流 → 审批/异步占用互斥 → BYOK 就绪 → 积分余额。
 * 全部命中返回本回合积分价；任一拦截抛 ApiProblem。
 */
final class StudioAgentSendAdmission {

    private final AgentSendRateLimitPort sendRateLimit;
    private final CurrentUserPort currentUser;
    private final AgentRuntimePort reactGateway;
    private final ModelCatalogRepository modelCatalog;
    private final UserProviderCredentialRepository userCredentials;
    private final CreditCaseImpl creditService;

    StudioAgentSendAdmission(AgentSendRateLimitPort sendRateLimit, CurrentUserPort currentUser,
                             AgentRuntimePort reactGateway, ModelCatalogRepository modelCatalog,
                             UserProviderCredentialRepository userCredentials,
                             CreditCaseImpl creditService) {
        this.sendRateLimit = sendRateLimit;
        this.currentUser = currentUser;
        this.reactGateway = reactGateway;
        this.modelCatalog = modelCatalog;
        this.userCredentials = userCredentials;
        this.creditService = creditService;
    }

    /** openSession 入口校验：workspaceId 必填；绑定 projectId 时强制校验项目成员权限防跨项目记忆越权。 */
    static String validateSessionProject(OpenSessionRequestDTO request, ProjectAccessGuard accessGuard) {
        if (request == null || request.workspaceId() == null || request.workspaceId().isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "workspaceId required", false);
        }
        String projectId = request.projectId() == null || request.projectId().isBlank()
                ? null : request.projectId().trim();
        if (projectId != null && accessGuard != null) {
            accessGuard.requireAccess(projectId, ProjectAccessGuard.ROLE_VIEWER);
        }
        return projectId;
    }

    /** sendMessage 入口校验：禁止空请求或无文本且无附件；返回非空文本供 JSON 落库。 */
    static String validateMessageText(SendMessageRequestDTO request) {
        if (request == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "request required", false);
        }
        String text = request.text() == null ? "" : request.text();
        if (text.isBlank() && (request.attachments() == null || request.attachments().isEmpty())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_MESSAGE", "text or attachments required", false);
        }
        return text;
    }

    /** 每用户限流先于一切校验：每条消息都是一个 LLM 回合 + 积分扣费，失控客户端先撞这面墙。 */
    void checkSendRate() {
        if (sendRateLimit != null && !sendRateLimit.tryAcquire(currentUser.userId())) {
            throw new ApiProblem(HttpStatus.TOO_MANY_REQUESTS, "AGENT_SEND_RATE_LIMITED",
                    "消息发送太频繁，请稍后再试", true);
        }
    }

    /** 会话级门禁 + 计费前置；返回本回合 chatCost。 */
    int checkSession(AgentSessionEntity session) {
        // A durable APPROVAL wait owns the execution: a fresh user message must never
        // be delivered into it. The wait resolves only through the approvals endpoint.
        if (!reactGateway.listPendingApprovals(session.getId()).isEmpty()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "APPROVAL_PENDING",
                    "an approval is pending; approve or reject it before sending messages", false);
        }
        // A durable ASYNC_OPERATION wait owns the execution: the generation task is
        // still running and the poller will deliver its terminal result. A fresh
        // user message must never be delivered into that wait.
        if (reactGateway.findOpenAsyncWait(session.getId()) != null) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ASYNC_PENDING",
                    "a generation is still running; wait for it to finish or cancel the run", false);
        }
        // 会话期间凭据被停用/删除 → 常驻条目回到未就绪态，计费前 fail-closed。
        StudioAgentByokGuard.requireReady(session.getUserId(), session.getModelId(), modelCatalog, userCredentials);
        // Chat turns cost credits (user-confirmed policy). The amount is small (1 per turn)
        // but without it, unlimited usage drains the API budget.
        int chatCost = modelCreditCost(session.getUserId(), session.getModelId());
        if (chatCost > 0 && creditService.balance(session.getUserId()) < chatCost) {
            throw new ApiProblem(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_CREDITS",
                    "积分不足，当前余额 " + creditService.balance(session.getUserId()) + "，需要 " + chatCost, false);
        }
        return chatCost;
    }

    private int modelCreditCost(String userId, String catalogModelId) {
        if (catalogModelId == null || catalogModelId.isBlank()) return 1;
        Map<String, Object> model = modelCatalog.findById(catalogModelId);
        if (model == null) return 1;
        // BYOK：模型全部可服务渠道走用户密钥 → 平台侧不计积分。
        if (ByokCatalogScope.userScoped(catalogModelId, modelCatalog.enabledRoutePlatformCodes(),
                byokPlatforms(userId))) {
            return 0;
        }
        Object cost = model.get("creditCost");
        return cost instanceof Number n ? n.intValue() : 1;
    }

    /** 用户已启用 BYOK 凭据覆盖的平台集（credentialReady/计费判据）；测试构造允许 repo 为空。 */
    Set<String> byokPlatforms(String userId) {
        return userCredentials == null ? Set.of() : userCredentials.enabledPlatformCodes(userId);
    }
}
