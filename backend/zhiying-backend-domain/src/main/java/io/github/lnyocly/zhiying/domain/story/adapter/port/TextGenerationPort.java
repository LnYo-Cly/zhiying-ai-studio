package io.github.lnyocly.zhiying.domain.story.adapter.port;

import java.util.List;
import java.util.Map;

public interface TextGenerationPort {
    ChatResult chat(String modelId, String userText, List<Map<String, String>> history) throws Exception;

    record ChatResult(
            String text,
            String providerId,
            String modelId,
            String protocol,
            Integer inputTokens,
            Integer outputTokens,
            boolean live
    ) {
    }
}
