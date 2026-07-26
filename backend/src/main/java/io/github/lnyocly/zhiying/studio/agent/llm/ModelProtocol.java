package io.github.lnyocly.zhiying.studio.agent.llm;

/**
 * Provider wire protocols supported by ai4j agent model clients.
 * Catalog stores the protocol; runtime selects the matching client:
 * - anthropic_messages -> MessagesModelClient / Agents.react().anthropicMessages(...)
 * - openai_chat_completions -> ChatModelClient / openAiChat(...)
 * - openai_responses -> ResponsesModelClient
 */
public enum ModelProtocol {
    ANTHROPIC_MESSAGES("anthropic_messages"),
    OPENAI_CHAT_COMPLETIONS("openai_chat_completions"),
    OPENAI_RESPONSES("openai_responses"),
    PROVIDER_NATIVE("provider_native");

    private final String wireName;

    ModelProtocol(String wireName) {
        this.wireName = wireName;
    }

    public String wireName() {
        return wireName;
    }

    public static ModelProtocol fromWire(String value) {
        if (value == null || value.isBlank()) {
            return ANTHROPIC_MESSAGES;
        }
        for (ModelProtocol protocol : values()) {
            if (protocol.wireName.equalsIgnoreCase(value)) {
                return protocol;
            }
        }
        return ANTHROPIC_MESSAGES;
    }
}
