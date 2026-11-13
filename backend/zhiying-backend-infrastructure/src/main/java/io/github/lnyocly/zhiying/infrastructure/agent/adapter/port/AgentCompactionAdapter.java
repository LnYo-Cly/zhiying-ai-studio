package io.github.lnyocly.zhiying.infrastructure.agent.adapter.port;

import io.github.lnyocly.ai4j.agent.model.AgentModelClient;
import io.github.lnyocly.ai4j.agent.model.AgentModelResult;
import io.github.lnyocly.ai4j.agent.model.AgentPrompt;
import io.github.lnyocly.ai4j.agent.model.ChatModelClient;
import io.github.lnyocly.ai4j.agent.model.MessagesModelClient;
import io.github.lnyocly.ai4j.agent.util.AgentInputItem;
import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.anthropic.chat.AnthropicMessagesService;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IChatService;
import io.github.lnyocly.ai4j.service.IMessagesService;
import io.github.lnyocly.ai4j.service.PlatformType;
import io.github.lnyocly.ai4j.service.factory.AiService;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import okhttp3.OkHttpClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * {@link AgentCompactionPort} 的 ai4j 实现（Y3-PR2 / G6）。
 *
 * <p>与 {@code AgentDialToneAdapter} 同款：真正的调用落在宿主端口上，因此
 * {@code LlmUsageRecordingAspect} 的端口切面自动记账。协议分发用 ai4j 的
 * {@link AgentModelClient}（与 ReAct 运行时同一组客户端实现），baseUrl/apiKey 由调用方
 * 按现有 route 解析结果传入——这里不猜供应商、不读 yml、不碰渠道表。
 */
@Component
public class AgentCompactionAdapter implements AgentCompactionPort {

    private final IChatService chatService;
    private final IMessagesService messagesService;

    public AgentCompactionAdapter(@Value("${zhiying.agent.compact.timeout-seconds:45}") long timeoutSeconds) {
        long timeout = Math.max(1, timeoutSeconds);
        // 摘要请求是回合内的同步调用：没有超时会挂住整轮对话。
        OkHttpClient http = new OkHttpClient.Builder()
                .connectTimeout(Math.min(timeout, 30), TimeUnit.SECONDS)
                .readTimeout(timeout, TimeUnit.SECONDS)
                .callTimeout(timeout, TimeUnit.SECONDS)
                .build();
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(new OpenAiConfig());
        AnthropicConfig anthropicConfig = new AnthropicConfig();
        anthropicConfig.setApiHost("https://api.anthropic.com/");
        anthropicConfig.setApiKey("");
        configuration.setAnthropicConfig(anthropicConfig);
        configuration.setOkHttpClient(http);
        this.chatService = new AiService(configuration).getChatService(PlatformType.OPENAI);
        this.messagesService = new AnthropicMessagesService(configuration);
    }

    @Override
    public Result chat(Request request) throws Exception {
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(request.protocol());
        if (protocol == null || !protocol.hasAgentGateway()) {
            throw new IllegalStateException("no compaction transport for protocol: " + request.protocol());
        }
        AgentModelClient client = switch (protocol) {
            case ANTHROPIC_MESSAGES ->
                    new MessagesModelClient(messagesService, request.baseUrl(), request.apiKey());
            case OPENAI_CHAT_COMPLETIONS ->
                    new ChatModelClient(chatService, request.baseUrl(), request.apiKey());
            default -> throw new IllegalStateException(
                    "no compaction transport for protocol: " + protocol.wireName());
        };
        AgentPrompt prompt = AgentPrompt.builder()
                .model(request.modelId())
                .systemPrompt(request.systemPrompt())
                .items(List.of(AgentInputItem.userMessage(request.userText())))
                .stream(false)
                .build();
        AgentModelResult result = client.create(prompt);
        String text = result == null || result.getOutputText() == null ? "" : result.getOutputText().trim();
        return new Result(text, request.providerId(), request.modelId(), protocol.wireName(),
                toInt(result == null ? null : result.getInputTokens()),
                toInt(result == null ? null : result.getOutputTokens()));
    }

    private static Integer toInt(Long value) {
        return value == null ? null : Math.toIntExact(value);
    }
}
