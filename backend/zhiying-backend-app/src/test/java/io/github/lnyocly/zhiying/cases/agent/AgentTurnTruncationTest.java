package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y3-1 E4：上游结束原因决定 run 终态。长度上限截断 / 流式缺结束标记的回合不得记为
 * succeeded，也不得按成功扣费；已产出的正文必须保留。
 */
class AgentTurnTruncationTest {

    private final AgentSessionRepository sessions = mock(AgentSessionRepository.class);
    private final AgentMessageRepository messages = mock(AgentMessageRepository.class);
    private final AgentRunRepository runs = mock(AgentRunRepository.class);
    private final AgentAskUserRepository asks = mock(AgentAskUserRepository.class);
    private final AgentDialTonePort dialTone = mock(AgentDialTonePort.class);
    private final AgentRuntimePort gateway = mock(AgentRuntimePort.class);
    private final CreditCaseImpl credit = mock(CreditCaseImpl.class);
    private final AgentRunEventBus bus = new AgentRunEventBus();
    private final StudioAgentPayloadMapper payloads = new StudioAgentPayloadMapper(new ObjectMapper());

    private AgentRunEntity turn(String stopReason, String outputText) {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("s1");
        session.setUserId("u1");
        session.setWorkspaceId("w1");
        session.setProviderId("p1");
        session.setModelId("chat-model");
        session.setProtocol("openai_chat_completions");
        session.setAi4jSessionId("ai4j_s1");

        AgentRunEntity run = new AgentRunEntity();
        run.setId("r1");
        run.setSessionId("s1");
        run.setUserId("u1");
        run.setStatus("running");

        when(runs.finish(any())).thenReturn(1);
        when(messages.listBySession(anyString(), anyString())).thenReturn(List.of());
        when(gateway.chat(any(), any()))
                .thenReturn(new AgentRuntimePort.AgentResult(outputText, 1, 11L, 22L, stopReason));

        StudioAgentTurnRunner runner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                gateway, credit, payloads, bus, new AgentAttachmentContext(null, null, null), null);
        runner.run(session, run,
                new SendMessageRequestDTO("写一段分镜", null, "req_1", List.of(), null, null),
                5, List.of());
        return run;
    }

    private List<AgentRunEventBus.Entry> events(String runId) {
        List<AgentRunEventBus.Entry> collected = new ArrayList<>();
        bus.subscribe(runId, 0, collected::add);
        return collected;
    }

    private List<String> eventTypes(String runId) {
        return events(runId).stream().map(AgentRunEventBus.Entry::type).toList();
    }

    private AgentMessageEntity assistantMessage() {
        ArgumentCaptor<AgentMessageEntity> captured = ArgumentCaptor.forClass(AgentMessageEntity.class);
        verify(messages, atLeastOnce()).insert(captured.capture());
        return captured.getAllValues().stream()
                .filter(entity -> "assistant".equals(entity.getRole())).findFirst().orElseThrow();
    }

    @Test
    void lengthTruncatedTurnIsNotSucceeded() {
        AgentRunEntity run = turn("length", "前半段正文写到一半");

        assertEquals("failed", run.getStatus());
        assertEquals("AGENT_OUTPUT_TRUNCATED", run.getErrorCode());
        assertTrue(run.getErrorMessage().contains("长度上限"), run.getErrorMessage());
        assertTrue(eventTypes("r1").contains("run.failed"));
        assertFalse(eventTypes("r1").contains("run.succeeded"));
        verify(credit, never()).deduct(anyString(), anyInt(), anyString(), anyString());
        Map<String, Object> content = payloads.readJson(assistantMessage().getContentJson());
        assertEquals("前半段正文写到一半", content.get("text"));
        assertTrue(String.valueOf(content.get("warning")).contains("长度上限"), String.valueOf(content.get("warning")));
    }

    @Test
    void streamWithoutEndMarkerIsNotSucceeded() {
        AgentRunEntity run = turn(AgentRuntimePort.AgentResult.STOP_REASON_MISSING, "被掐断的半句");

        assertEquals("failed", run.getStatus());
        assertEquals("AGENT_OUTPUT_TRUNCATED", run.getErrorCode());
        verify(credit, never()).deduct(anyString(), anyInt(), anyString(), anyString());
        assertEquals("被掐断的半句", payloads.readJson(assistantMessage().getContentJson()).get("text"));
    }

    @Test
    void normalStopStaysSucceeded() {
        AgentRunEntity run = turn("stop", "完整回复");

        assertEquals("succeeded", run.getStatus());
        assertTrue(eventTypes("r1").contains("run.succeeded"));
        verify(credit).deduct("u1", 5, "agent_turn", "r1");
    }

    @Test
    void unknownStopReasonStaysSucceeded() {
        // 没有结束原因的协议（如 Anthropic 流式）不得被误判为截断。
        AgentRunEntity run = turn(null, "完整回复");

        assertEquals("succeeded", run.getStatus());
        Map<String, Object> result = payloads.readJson(run.getResultJson());
        assertEquals("完整回复", result.get("text"));
    }

    @Test
    void concurrentCancelBeforeFinishDoesNotChargeCreditsOrInsertMessage() {
        AgentSessionEntity session = newSession();
        AgentRunEntity run = newRun();
        when(runs.finish(any())).thenReturn(0);
        when(messages.listBySession(anyString(), anyString())).thenReturn(List.of());
        when(gateway.chat(any(), any()))
                .thenReturn(new AgentRuntimePort.AgentResult("已生成但并发取消", 1, 10L, 20L, "stop"));

        StudioAgentTurnRunner runner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                gateway, credit, payloads, bus, new AgentAttachmentContext(null, null, null), null);
        runner.run(session, run,
                new SendMessageRequestDTO("写一段分镜", null, "req_cancel_race", List.of(), null, null),
                5, List.of());

        verify(credit, never()).deduct(anyString(), anyInt(), anyString(), anyString());
        verify(messages, never()).insert(any());
        assertFalse(eventTypes("r1").contains("run.succeeded"));
    }

    @Test
    void cancelledRunSkipsDialToneFallbackAndGhostMessage() throws Exception {
        AgentSessionEntity session = newSession();
        AgentRunEntity run = newRun();
        AgentRunEntity cancelled = newRun();
        cancelled.setStatus("cancelled");
        when(runs.findById("r1")).thenReturn(cancelled);
        when(messages.listBySession(anyString(), anyString())).thenReturn(List.of());
        when(gateway.chat(any(), any())).thenThrow(new RuntimeException("stream aborted by cancel"));

        StudioAgentTurnRunner runner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                gateway, credit, payloads, bus, new AgentAttachmentContext(null, null, null), null);
        runner.run(session, run,
                new SendMessageRequestDTO("写一段分镜", null, "req_cancel_fb", List.of(), null, null),
                5, List.of());

        verify(dialTone, never()).chat(anyString(), anyString(), anyString(), any());
        verify(messages, never()).insert(any());
        verify(credit, never()).deduct(anyString(), anyInt(), anyString(), anyString());
    }

    @Test
    void concurrentCancelInFailRunSkipsGhostErrorMessage() throws Exception {
        AgentSessionEntity session = newSession();
        AgentRunEntity run = newRun();
        when(runs.finish(any())).thenReturn(0);
        when(sessions.findById("s1")).thenReturn(session);
        when(messages.listBySession(anyString(), anyString())).thenReturn(List.of());
        when(gateway.chat(any(), any())).thenThrow(new RuntimeException("react failed"));
        when(dialTone.chat(anyString(), anyString(), anyString(), any())).thenThrow(new RuntimeException("dialtone failed"));

        StudioAgentTurnRunner runner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                gateway, credit, payloads, bus, new AgentAttachmentContext(null, null, null), null);
        runner.run(session, run,
                new SendMessageRequestDTO("写一段分镜", null, "req_cancel_fail", List.of(), null, null),
                5, List.of());

        verify(messages, never()).insert(any());
        assertFalse(eventTypes("r1").contains("run.failed"));
    }

    private static AgentSessionEntity newSession() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("s1");
        session.setUserId("u1");
        session.setWorkspaceId("w1");
        session.setProviderId("p1");
        session.setModelId("chat-model");
        session.setProtocol("openai_chat_completions");
        session.setAi4jSessionId("ai4j_s1");
        return session;
    }

    private static AgentRunEntity newRun() {
        AgentRunEntity run = new AgentRunEntity();
        run.setId("r1");
        run.setSessionId("s1");
        run.setUserId("u1");
        run.setStatus("running");
        return run;
    }
}
