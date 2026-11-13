package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort;
import org.aspectj.lang.ProceedingJoinPoint;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y3-PR2：压缩摘要是一次真实 LLM 请求，必须经宿主端口自动记账到 {@code llm_usage_daily}
 * （不扣用户积分，裁决 #6）。切面漏接这个端口时摘要用量会整段消失。
 */
class LlmUsageRecordingAspectCompactionTest {

    private static AgentCompactionPort.Request request() {
        return new AgentCompactionPort.Request("user_1", "provider_a", "model_a", "anthropic_messages",
                "https://host/", "key", "system", "text");
    }

    @Test
    void recordsCompactionUsageFromThePortRequest() throws Throwable {
        LlmUsagePort port = mock(LlmUsagePort.class);
        CurrentUserPort currentUser = () -> "session_user";
        LlmUsageRecordingAspect aspect = new LlmUsageRecordingAspect(port, currentUser);
        ProceedingJoinPoint pjp = mock(ProceedingJoinPoint.class);
        when(pjp.getArgs()).thenReturn(new Object[]{request()});
        when(pjp.proceed()).thenReturn(new AgentCompactionPort.Result("摘要", "provider_a", "model_a",
                "anthropic_messages", 1200, 300));

        aspect.aroundLlmCall(pjp);

        ArgumentCaptor<LlmUsagePort.LlmUsageEvent> captor =
                ArgumentCaptor.forClass(LlmUsagePort.LlmUsageEvent.class);
        verify(port).record(captor.capture());
        LlmUsagePort.LlmUsageEvent event = captor.getValue();
        assertEquals("user_1", event.userId());
        assertEquals("provider_a", event.providerId());
        assertEquals("model_a", event.modelId());
        assertEquals(1200L, event.inputTokens());
        assertEquals(300L, event.outputTokens());
        assertEquals("ok", event.status());
        assertNull(event.cacheTokens());
    }

    @Test
    void failedCompactionIsRecordedAsErrorWithTheRoute() throws Throwable {
        LlmUsagePort port = mock(LlmUsagePort.class);
        LlmUsageRecordingAspect aspect = new LlmUsageRecordingAspect(port, () -> "session_user");
        ProceedingJoinPoint pjp = mock(ProceedingJoinPoint.class);
        when(pjp.getArgs()).thenReturn(new Object[]{request()});
        when(pjp.proceed()).thenThrow(new IllegalStateException("upstream 500"));

        try {
            aspect.aroundLlmCall(pjp);
        } catch (IllegalStateException expected) {
            assertEquals("upstream 500", expected.getMessage());
        }

        ArgumentCaptor<LlmUsagePort.LlmUsageEvent> captor =
                ArgumentCaptor.forClass(LlmUsagePort.LlmUsageEvent.class);
        verify(port).record(captor.capture());
        assertEquals("error", captor.getValue().status());
        assertEquals("model_a", captor.getValue().modelId());
    }
}
