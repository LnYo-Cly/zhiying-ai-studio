package io.github.lnyocly.zhiying.infrastructure.agent.llm;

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

    /**
     * Whether {@code StudioReactAgentGateway} has a builder branch for this protocol.
     * Being in this enum is not enough — a catalog row can name a protocol the ReAct
     * runtime cannot drive, and opening a session on it would fail every turn.
     * Provider credentials are checked separately; this is only about the code path.
     */
    public boolean hasAgentGateway() {
        return this == ANTHROPIC_MESSAGES || this == OPENAI_CHAT_COMPLETIONS;
    }

    /** Lenient parse for display paths. Unknown values read as the default transport. */
    public static ModelProtocol fromWire(String value) {
        ModelProtocol parsed = fromWireOrNull(value);
        return parsed == null ? ANTHROPIC_MESSAGES : parsed;
    }

    /** Strict parse for routing decisions, where guessing would resurrect a silent fallback. */
    public static ModelProtocol fromWireOrNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        for (ModelProtocol protocol : values()) {
            if (protocol.wireName.equalsIgnoreCase(value)) {
                return protocol;
            }
        }
        return null;
    }
}
