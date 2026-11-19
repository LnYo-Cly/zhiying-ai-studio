package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.agent.StudioAgentCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentSendRateLimitPort;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Agent 发消息限流（W2a 服务端防线）：窗口耗尽 → 429 AGENT_SEND_RATE_LIMITED，
 * 且不触碰会话/积分仓储（入口即拦）。
 */
class StudioAgentSendRateLimitTest {

    private static StudioAgentCaseImpl service(AgentSendRateLimitPort limit) {
        return new StudioAgentCaseImpl(() -> "user-1", null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, new ObjectMapper(), limit, null, null, null, null,
                null);
    }

    @Test
    void exhaustedWindowRejectsWith429() {
        ApiProblem ex = assertThrows(ApiProblem.class, () -> service(userId -> false)
                .sendMessage("ses_any", new SendMessageRequestDTO("hi", null, null)));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, ex.status());
        assertEquals("AGENT_SEND_RATE_LIMITED", ex.code());
    }

    @Test
    void allowedRequestProceedsPastRateLimit() {
        // 端口放行 → 继续走到会话校验等下游（repo 均为 null → 抛非 429 异常），证明限流没误拦。
        StudioAgentCaseImpl svc = service(userId -> true);
        RuntimeException ex = assertThrows(RuntimeException.class,
                () -> svc.sendMessage("ses_any", new SendMessageRequestDTO("hi", null, null)));
        org.junit.jupiter.api.Assertions.assertTrue(!(ex instanceof ApiProblem)
                        || ((ApiProblem) ex).status() != HttpStatus.TOO_MANY_REQUESTS,
                "放行请求不应被限流拦截: " + ex);
    }
}
