package io.github.lnyocly.zhiying.domain.agent.adapter.port;

/**
 * Studio Agent 发消息限流口：每用户固定窗口配额。
 * 窗口内还有额度 → true；超限 → false（调用方回 429）。
 */
public interface AgentSendRateLimitPort {

    boolean tryAcquire(String userId);
}
