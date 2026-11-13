package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Y3-PR3 / G6 触发点契约（设计 §4.2）：只有成功回合投递项目记忆抽取；
 * 截断回合、失败回合（含 dial-tone 兜底）都不投递；投递载荷不含 reasoning 原文。
 */
class StudioAgentTurnRunnerMemoryTest {

    private static final String REASONING = "内部思维链：先想角色再想镜头";

    private final AgentSessionRepository sessions = mock(AgentSessionRepository.class);
    private final AgentMessageRepository messages = mock(AgentMessageRepository.class);
    private final AgentRunRepository runs = mock(AgentRunRepository.class);
    private final AgentAskUserRepository asks = mock(AgentAskUserRepository.class);
    private final AgentDialTonePort dialTone = mock(AgentDialTonePort.class);
    private final AgentRuntimePort gateway = mock(AgentRuntimePort.class);
    private final RecordingMemory memory = new RecordingMemory();

    private final StudioAgentTurnRunner runner = new StudioAgentTurnRunner(sessions, messages, runs, asks,
            dialTone, gateway, null, new StudioAgentPayloadMapper(new ObjectMapper()),
            new AgentRunEventBus(), new AgentAttachmentContext(null, null, null), memory);

    @Test
    void succeededTurnDispatchesUserAssistantAndToolSummaryButNoReasoning() throws Exception {
        when(gateway.chat(any(), any())).thenAnswer(invocation -> {
            Consumer<AgentRuntimePort.AgentStreamEvent> listener = invocation.getArgument(1);
            listener.accept(new AgentRuntimePort.AgentStreamEvent("reasoning.delta", Map.of("text", REASONING)));
            listener.accept(new AgentRuntimePort.AgentStreamEvent("tool.started",
                    Map.of("callId", "c1", "toolName", "canvas_get_state")));
            listener.accept(new AgentRuntimePort.AgentStreamEvent("tool.finished",
                    Map.of("callId", "c1", "toolName", "canvas_get_state", "ok", true)));
            return result("主角叫林澈，雨夜侦探。");
        });
        AgentRunEntity run = succeedableRun();

        runner.run(session(), run, new SendMessageRequestDTO("写一个雨夜侦探", null, "req_1"), 0, List.of());

        assertEquals(1, memory.requests.size());
        AgentProjectMemoryExtractionPort.Request sent = memory.requests.get(0);
        assertEquals("写一个雨夜侦探", sent.userText());
        assertEquals("主角叫林澈，雨夜侦探。", sent.assistantText());
        assertEquals("canvas_get_state", sent.toolSummary());
        assertEquals("prj_a", sent.projectId());
        assertEquals("run_1", sent.runId());
        assertFalse(sent.userText().contains(REASONING));
        assertFalse(sent.assistantText().contains(REASONING));
        assertFalse(sent.toolSummary().contains(REASONING));
        assertEquals("succeeded", run.getStatus());
    }

    @Test
    void truncatedTurnDoesNotDispatch() throws Exception {
        // max_tokens：截断终态（E4）在投递前就 return。
        when(gateway.chat(any(), any())).thenReturn(
                new AgentRuntimePort.AgentResult("半句话", 2, 10L, 20L, "max_tokens"));
        AgentRunEntity run = succeedableRun();

        runner.run(session(), run, new SendMessageRequestDTO("写一个雨夜侦探", null, "req_1"), 0, List.of());

        assertTrue(memory.requests.isEmpty());
        assertEquals("failed", run.getStatus());
        assertEquals(AgentTurnOutcome.TRUNCATED_CODE, run.getErrorCode());
    }

    @Test
    void failedTurnDoesNotDispatchEvenWhenDialToneRecovers() throws Exception {
        when(gateway.chat(any(), any())).thenThrow(new IllegalStateException("provider 500"));
        when(dialTone.chat(anyString(), anyString(), anyString(), any()))
                .thenReturn(new AgentDialTonePort.ChatResult("兜底回复", "provider_a", "model_a",
                        "anthropic_messages", 1, 2, true));
        AgentRunEntity run = succeedableRun();

        runner.run(session(), run, new SendMessageRequestDTO("写一个雨夜侦探", null, "req_1"), 0, List.of());

        assertTrue(memory.requests.isEmpty());
        assertEquals("succeeded", run.getStatus());
    }

    @Test
    void sessionWithoutProjectIsNotExtracted() throws Exception {
        when(gateway.chat(any(), any())).thenReturn(result("主角叫林澈。"));
        AgentSessionEntity session = session();
        session.setProjectId(null);
        AgentRunEntity run = succeedableRun();

        runner.run(session, run, new SendMessageRequestDTO("写一个雨夜侦探", null, "req_1"), 0, List.of());

        assertTrue(memory.requests.isEmpty());
    }

    private AgentRunEntity succeedableRun() {
        AgentRunEntity run = new AgentRunEntity();
        run.setId("run_1");
        run.setSessionId("ses_1");
        run.setUserId("user_1");
        run.setStatus("running");
        when(runs.finish(run)).thenReturn(1);
        when(runs.findById("run_1")).thenReturn(run);
        when(messages.listBySession(anyString(), anyString())).thenReturn(List.of());
        return run;
    }

    private static AgentSessionEntity session() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("ses_1");
        session.setUserId("user_1");
        session.setProjectId("prj_a");
        session.setWorkspaceId("prj_a");
        session.setProviderId("provider_a");
        session.setModelId("model_a");
        session.setProtocol("anthropic_messages");
        session.setAi4jSessionId("ai4j_ses_1");
        session.setCreatedAt(Instant.now());
        return session;
    }

    private static AgentRuntimePort.AgentResult result(String text) {
        return new AgentRuntimePort.AgentResult(text, 2, 10L, 20L);
    }

    private static final class RecordingMemory implements AgentProjectMemoryExtractionPort {
        private final List<Request> requests = new ArrayList<>();

        @Override
        public void submit(Request request) {
            requests.add(request);
        }
    }
}
