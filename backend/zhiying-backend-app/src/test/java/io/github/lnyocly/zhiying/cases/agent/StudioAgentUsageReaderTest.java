package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentUsageResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Y3-PR1 usage endpoint: owner gate, per-bucket sums, credit attribution from
 * billing_credit_ledger (ref_type=agent_turn, ref_id=run id) and honest nulls
 * when a provider never reported a cache bucket.
 */
class StudioAgentUsageReaderTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private final AtomicReference<String> currentUserId = new AtomicReference<>("user-1");
    private final AtomicReference<AgentSessionEntity> session = new AtomicReference<>();
    private final AtomicReference<List<AgentMessageEntity>> rows = new AtomicReference<>(List.of());
    private final AtomicReference<Map<String, Long>> deducted = new AtomicReference<>(Map.of());

    private StudioAgentUsageReader reader() {
        AgentSessionRepository sessions = proxy(AgentSessionRepository.class, (method, args) ->
                "findById".equals(method) ? session.get() : null);
        AgentMessageRepository messages = proxy(AgentMessageRepository.class, (method, args) ->
                "listBySession".equals(method) ? rows.get() : null);
        CreditLedgerRepository ledger = proxy(CreditLedgerRepository.class, (method, args) ->
                "sumDeductedByRefs".equals(method)
                        ? deducted.get().entrySet().stream()
                            .filter(entry -> ((List<?>) args[1]).contains(entry.getKey()))
                            .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue))
                        : null);
        return new StudioAgentUsageReader(
                () -> currentUserId.get(), sessions, messages,
                new CreditCaseImpl(null, ledger), new StudioAgentPayloadMapper(MAPPER));
    }

    @Test
    void rejectsSessionOwnedByAnotherUser() {
        session.set(ownedSession("user-2"));

        ApiProblem problem = assertThrows(ApiProblem.class, () -> reader().usage("ses_1"));

        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("SESSION_NOT_FOUND", problem.code());
    }

    @Test
    void sumsBucketsAndCreditsWhileKeepingUnreportedCacheNull() {
        session.set(ownedSession("user-1"));
        rows.set(List.of(
                assistant("msg_1", "run_1", 12340, 812, 9120, null, 40),
                assistant("msg_2", "run_2", 100, 20, null, null, null)));
        deducted.set(Map.of("run_1", 1L, "run_2", 2L));

        AgentUsageResponseDTO usage = reader().usage("ses_1");

        assertEquals("ses_1", usage.sessionId());
        assertEquals(12440L, usage.totals().inputTokens());
        assertEquals(832L, usage.totals().outputTokens());
        assertEquals(9120L, usage.totals().cacheReadTokens());
        assertNull(usage.totals().cacheCreationTokens());
        assertEquals(40L, usage.totals().reasoningTokens());
        assertEquals(2L, usage.totals().turns());
        assertEquals(3L, usage.totals().creditsCharged());

        assertEquals("run_2", usage.lastTurn().runId());
        assertEquals(100L, usage.lastTurn().inputTokens());
        assertEquals(20L, usage.lastTurn().outputTokens());
        assertNull(usage.lastTurn().cacheReadTokens());
        assertEquals(2L, usage.lastTurn().creditsCharged());
    }

    private static AgentSessionEntity ownedSession(String userId) {
        AgentSessionEntity entity = new AgentSessionEntity();
        entity.setId("ses_1");
        entity.setUserId(userId);
        return entity;
    }

    private static AgentMessageEntity assistant(String id, String runId, Integer input, Integer output,
                                                Integer cacheRead, Integer cacheCreation, Integer reasoning) {
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId(id);
        entity.setSessionId("ses_1");
        entity.setUserId("user-1");
        entity.setRole("assistant");
        entity.setContentJson("{\"text\":\"hi\",\"runId\":\"" + runId + "\"}");
        entity.setTokenInput(input);
        entity.setTokenOutput(output);
        entity.setCacheReadTokens(cacheRead);
        entity.setCacheCreationTokens(cacheCreation);
        entity.setReasoningTokens(reasoning);
        entity.setCreatedAt(Instant.now());
        return entity;
    }

    @SuppressWarnings("unchecked")
    private static <T> T proxy(Class<T> type, Handler handler) {
        return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] { type },
                (proxy, method, args) -> handler.call(method.getName(), args));
    }

    private interface Handler {
        Object call(String method, Object[] args);
    }
}
