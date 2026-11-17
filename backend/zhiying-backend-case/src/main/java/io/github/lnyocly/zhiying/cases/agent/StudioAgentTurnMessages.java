package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 单回合的消息装配与持久化：assistant content、fallback history、消息落库以及
 * {@code assistant.message} SSE 载荷映射。纯从 {@link StudioAgentTurnRunner} 拆出的
 * 同包 helper，行为不变。
 */
final class StudioAgentTurnMessages {

    private final AgentMessageRepository messages;
    private final StudioAgentPayloadMapper payloads;

    StudioAgentTurnMessages(AgentMessageRepository messages, StudioAgentPayloadMapper payloads) {
        this.messages = messages;
        this.payloads = payloads;
    }

    Map<String, Object> assistantContent(AgentSessionEntity session, AgentRunEntity run,
                                         String ai4jSessionId, AgentRuntimePort.AgentResult agentResult,
                                         String text, AgentTurnOutcome outcome) {
        Map<String, Object> assistantContent = new HashMap<>();
        assistantContent.put("text", text);
        assistantContent.put("live", true);
        assistantContent.put("runtime", "react");
        assistantContent.put("providerId", session.getProviderId());
        assistantContent.put("modelId", session.getModelId());
        assistantContent.put("protocol", session.getProtocol());
        assistantContent.put("ai4jSessionId", ai4jSessionId);
        // 用量接口/每回合积分徽标靠 runId 把消息对回 billing_credit_ledger。
        assistantContent.put("runId", run.getId());
        assistantContent.put("steps", agentResult.steps());
        // 截断提示跟着消息落盘：刷新/切会话后仍能看到「为什么半句话就停了」。
        if (outcome.truncated()) assistantContent.put("warning", outcome.message());
        return assistantContent;
    }

    List<Map<String, String>> fallbackHistory(AgentSessionEntity session) {
        List<Map<String, String>> history = new ArrayList<>();
        for (AgentMessageEntity prior : messages.listBySession(session.getId(), session.getUserId())) {
            Map<String, Object> content = payloads.readJson(prior.getContentJson());
            Object text = content.get("text");
            if (text == null) continue;
            if ("ask_user".equals(prior.getRole()) || "tool".equals(prior.getRole())
                    || "system".equals(prior.getRole())) {
                continue;
            }
            String role = "assistant".equals(prior.getRole()) ? "assistant" : "user";
            history.add(Map.of("role", role, "content", String.valueOf(text)));
        }
        return history;
    }

    AgentMessageEntity insert(AgentSessionEntity session, String role,
                              Map<String, Object> content, String partsJson,
                              Integer tokenIn, Integer tokenOut, Instant createdAt) {
        return insert(session, role, content, partsJson, tokenIn, tokenOut, null, null, null, createdAt);
    }

    AgentMessageEntity insert(AgentSessionEntity session, String role,
                              Map<String, Object> content, String partsJson,
                              Integer tokenIn, Integer tokenOut,
                              Integer cacheRead, Integer cacheCreation, Integer reasoning,
                              Instant createdAt) {
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId(payloads.id("msg"));
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRole(role);
        entity.setContentJson(payloads.writeJson(content));
        entity.setPartsJson(partsJson);
        entity.setTokenInput(tokenIn);
        entity.setTokenOutput(tokenOut);
        entity.setCacheReadTokens(cacheRead);
        entity.setCacheCreationTokens(cacheCreation);
        entity.setReasoningTokens(reasoning);
        entity.setCreatedAt(createdAt);
        messages.insert(entity);
        return entity;
    }

    /** SSE assistant.message 携带落库后的同一组用量；null 表示渠道未上报。 */
    static Map<String, Object> assistantMessageEvent(AgentMessageEntity message, String text,
                                                     long creditsCharged) {
        Map<String, Object> event = new HashMap<>();
        event.put("messageId", message.getId());
        event.put("text", text);
        event.put("tokenInput", message.getTokenInput());
        event.put("tokenOutput", message.getTokenOutput());
        event.put("cacheReadTokens", message.getCacheReadTokens());
        event.put("cacheCreationTokens", message.getCacheCreationTokens());
        event.put("reasoningTokens", message.getReasoningTokens());
        event.put("creditsCharged", creditsCharged);
        return event;
    }

    /** What the model sees when a resumed turn crashes before the runtime could continue. */
    static String approvalFallbackText(AgentTurnContext.ApprovalGrant grant) {
        return grant != null && grant.approved()
                ? "用户批准了工具调用「" + grant.toolName() + "」，请继续。"
                : "用户拒绝了工具调用「" + (grant == null ? "" : grant.toolName()) + "」。";
    }
}
