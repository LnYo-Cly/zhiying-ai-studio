package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentUsageResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Y3-PR1 session usage surface: sums the per-turn buckets already stored on
 * {@code agent_message} and attributes credits from {@code billing_credit_ledger}.
 *
 * <p>Credit口径 (verified against the writer): {@code StudioAgentTurnRunner} calls
 * {@code creditService.deduct(userId, chatCost, "agent_turn", run.getId())}, so
 * {@code ref_type='agent_turn'} and {@code ref_id=run id}; the ledger row type is
 * {@code deduct} with a negative amount. Refunds are written by
 * {@code CreditCaseImpl.refundDeduct} under {@code agent_turn_refund} with a positive
 * amount, and {@code sumDeductedByRefs} nets them out. Truncated/failed turns never
 * deduct, so they simply have no entry.
 */
final class StudioAgentUsageReader {

    static final String TURN_REF_TYPE = "agent_turn";

    private final CurrentUserPort currentUser;
    private final AgentSessionRepository sessions;
    private final AgentMessageRepository messages;
    private final CreditCaseImpl credits;
    private final StudioAgentPayloadMapper payloads;

    StudioAgentUsageReader(CurrentUserPort currentUser, AgentSessionRepository sessions,
                           AgentMessageRepository messages, CreditCaseImpl credits,
                           StudioAgentPayloadMapper payloads) {
        this.currentUser = currentUser;
        this.sessions = sessions;
        this.messages = messages;
        this.credits = credits;
        this.payloads = payloads;
    }

    AgentUsageResponseDTO usage(String sessionId) {
        String userId = currentUser.userId();
        AgentSessionEntity session = sessions.findById(sessionId);
        if (session == null || !userId.equals(session.getUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "SESSION_NOT_FOUND", "session not found", false);
        }
        List<AgentMessageEntity> rows = messages.listBySession(sessionId, userId);
        Map<String, Long> charged = creditsByRun(rows);

        long input = 0L, output = 0L, cacheRead = 0L, cacheCreation = 0L, reasoning = 0L, turns = 0L;
        boolean inputSeen = false, outputSeen = false, readSeen = false, creationSeen = false, reasoningSeen = false;
        AgentMessageEntity last = null;
        for (AgentMessageEntity row : rows) {
            if (!"assistant".equals(row.getRole()) || !hasUsage(row)) continue;
            turns++;
            input += orZero(row.getTokenInput()); inputSeen |= row.getTokenInput() != null;
            output += orZero(row.getTokenOutput()); outputSeen |= row.getTokenOutput() != null;
            cacheRead += orZero(row.getCacheReadTokens()); readSeen |= row.getCacheReadTokens() != null;
            cacheCreation += orZero(row.getCacheCreationTokens()); creationSeen |= row.getCacheCreationTokens() != null;
            reasoning += orZero(row.getReasoningTokens()); reasoningSeen |= row.getReasoningTokens() != null;
            last = row;
        }

        AgentUsageResponseDTO.Totals totals = new AgentUsageResponseDTO.Totals(
                inputSeen ? input : null, outputSeen ? output : null,
                readSeen ? cacheRead : null, creationSeen ? cacheCreation : null,
                reasoningSeen ? reasoning : null, turns, sum(charged));

        AgentUsageResponseDTO.LastTurn lastTurn = last == null ? null : new AgentUsageResponseDTO.LastTurn(
                runId(last), longOrNull(last.getTokenInput()), longOrNull(last.getTokenOutput()),
                longOrNull(last.getCacheReadTokens()), longOrNull(last.getCacheCreationTokens()),
                longOrNull(last.getReasoningTokens()),
                charged.getOrDefault(runId(last), 0L));

        return new AgentUsageResponseDTO(sessionId, totals, lastTurn);
    }

    /** run id -> 已扣积分；只查本会话消息上挂的 run，空集合不查库。 */
    Map<String, Long> creditsByRun(List<AgentMessageEntity> rows) {
        Set<String> runIds = new LinkedHashSet<>();
        for (AgentMessageEntity row : rows) {
            String id = runId(row);
            if (id != null) runIds.add(id);
        }
        if (runIds.isEmpty()) return Map.of();
        return credits.deductedByRefs(TURN_REF_TYPE, List.copyOf(runIds));
    }

    /** assistant content_json carries the host run id (written by StudioAgentTurnRunner). */
    String runId(AgentMessageEntity row) {
        Object raw = payloads.readJson(row.getContentJson()).get("runId");
        return raw == null || String.valueOf(raw).isBlank() ? null : String.valueOf(raw);
    }

    private static boolean hasUsage(AgentMessageEntity row) {
        return row.getTokenInput() != null || row.getTokenOutput() != null
                || row.getCacheReadTokens() != null || row.getCacheCreationTokens() != null
                || row.getReasoningTokens() != null;
    }

    private static long orZero(Integer value) {
        return value == null ? 0L : value.longValue();
    }

    private static Long longOrNull(Integer value) {
        return value == null ? null : value.longValue();
    }

    private static long sum(Map<String, Long> values) {
        long total = 0L;
        for (Long value : values.values()) total += value == null ? 0L : value;
        return total;
    }
}
