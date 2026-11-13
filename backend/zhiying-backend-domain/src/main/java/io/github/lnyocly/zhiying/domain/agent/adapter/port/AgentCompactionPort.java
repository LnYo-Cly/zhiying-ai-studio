package io.github.lnyocly.zhiying.domain.agent.adapter.port;

/**
 * 宿主端口：上下文压缩的摘要模型调用（Y3-PR2 / G6）。
 *
 * <p>走端口而不是让策略自己 new 一个模型客户端，是为了让
 * {@code LlmUsageRecordingAspect} 在端口切面上自动记账到 {@code llm_usage_daily}：
 * 摘要是一次真实的 LLM 请求，必须计入用量；但<b>不扣用户积分</b>（裁决 #6）——
 * 压缩是平台为避免撞窗口付的成本。
 *
 * <p>凭据由调用方（{@code StudioCompactPolicy}）通过现有 route 解析取得后传入：
 * 摘要模型可以是会话同模型，也可以是配置指定的目录内模型，两者都不绕过 BYOK/渠道逻辑。
 */
public interface AgentCompactionPort {

    /**
     * 一次非流式摘要请求。
     *
     * @param request 已解析好的路由 + 提示词；apiKey 由 route 解析产生，不落库、不打日志
     * @return 摘要文本与本次 token 用量
     */
    Result chat(Request request) throws Exception;

    record Request(String userId,
                   String providerId,
                   String modelId,
                   String protocol,
                   String baseUrl,
                   String apiKey,
                   String systemPrompt,
                   String userText) {
    }

    record Result(String text, String providerId, String modelId, String protocol,
                  Integer inputTokens, Integer outputTokens) {
    }
}
