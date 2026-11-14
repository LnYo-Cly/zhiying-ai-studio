package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentMessageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentRunResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentSessionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentUsageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AskUserAnswerRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.OpenSessionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageResponseDTO;

import java.util.List;
import java.util.Map;

public interface IStudioAgentCase {
    List<ModelCatalogItemResponseDTO> listModels(String modality);

    AgentSessionResponseDTO openSession(OpenSessionRequestDTO request);

    List<AgentSessionResponseDTO> listSessions(String workspaceId);

    AgentSessionResponseDTO getSession(String sessionId);

    AgentSessionResponseDTO archiveSession(String sessionId);

    /** 归档恢复：archived 会话切回 active（归档不应是单行道）。 */
    AgentSessionResponseDTO restoreSession(String sessionId);

    /** Rename session title (owned session only). */
    AgentSessionResponseDTO renameSession(String sessionId, String title);

    List<AgentMessageResponseDTO> listMessages(String sessionId);

    /** 会话累计用量（Y3-PR1，属主限定）：totals + lastTurn。 */
    AgentUsageResponseDTO getUsage(String sessionId);

    SendMessageResponseDTO sendMessage(String sessionId, SendMessageRequestDTO request);

    AgentRunResponseDTO getRun(String runId);

    /**
     * Latest open run for the session (running/queued/waiting_user), or null.
     * Used by clients to reattach SSE / questionnaire after refresh.
     */
    AgentRunResponseDTO findLatestOpenRun(String sessionId);

    /** Soft-cancel an in-flight run (running/queued). Emits run.cancelled on the SSE bus. */
    AgentRunResponseDTO cancelRun(String runId);

    Map<String, Object> getRunEventBundle(String runId);

    List<Map<String, Object>> listPendingAskUser(String sessionId);

    SendMessageResponseDTO answerAskUser(String askUserId, AskUserAnswerRequestDTO request);

    /** Open durable APPROVAL waits for the session (approval cards). */
    List<Map<String, Object>> listPendingApprovals(String sessionId);

    /** Deliver the user's decision into the durable APPROVAL wait; resumes the execution. */
    Map<String, Object> deliverApproval(String sessionId, String waitId, ApprovalDecisionRequestDTO request);

    /** Preflight + server-side quote for per-item generation edits; no side effects. */
    Map<String, Object> quoteApproval(String sessionId, String waitId,
                                      io.github.lnyocly.zhiying.api.agent.dto.ApprovalQuoteRequestDTO request);

    /** The session's OPEN async-operation wait ({waitId, taskId, executionId}), or null. */
    Map<String, Object> listPendingAsync(String sessionId);

    /**
     * Generation-poller wake: the task reached a terminal state; deliver its result
     * into the parked ASYNC_OPERATION wait so the same execution resumes.
     * @return true when an agent wait owned this taskId (delivered or already resolved).
     */
    boolean deliverAsyncOperationResult(String taskId, Map<String, Object> taskResult);

    /** Zombie sweep: reconcile runs stranded between wait delivery and resume. */
    int sweepStaleRuns();
}
