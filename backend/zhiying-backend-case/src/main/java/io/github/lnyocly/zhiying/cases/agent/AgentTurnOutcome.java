package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.Locale;

/**
 * 一次 agent 回合的终态判定（契约 §10.3）：模型自己的结束标记决定 success / truncated。
 *
 * <p>截断走既有失败路径——run=failed、不扣费、已产出的正文保留；只有正常结束才记
 * succeeded 并按成功计费。结束原因缺失（协议不上报，如 Anthropic 流式）不等于截断。
 */
final class AgentTurnOutcome {

    static final String TRUNCATED_CODE = "AGENT_OUTPUT_TRUNCATED";
    static final String LENGTH_MESSAGE = "回复因长度上限被截断，已保留已生成部分。";
    static final String MISSING_MARKER_MESSAGE = "回复未收到结束标记，可能被截断，已保留已生成部分。";

    private static final AgentTurnOutcome SUCCEEDED = new AgentTurnOutcome(null, null);

    private final String errorCode;
    private final String message;

    private AgentTurnOutcome(String errorCode, String message) {
        this.errorCode = errorCode;
        this.message = message;
    }

    /** {@code stopReason} 见 {@link AgentRuntimePort.AgentResult#stopReason()}。 */
    static AgentTurnOutcome of(String stopReason) {
        if (stopReason == null || stopReason.isBlank()) return SUCCEEDED;
        String reason = stopReason.toLowerCase(Locale.ROOT);
        if (AgentRuntimePort.AgentResult.STOP_REASON_MISSING.equals(reason)) {
            return new AgentTurnOutcome(TRUNCATED_CODE, MISSING_MARKER_MESSAGE);
        }
        if (reason.contains("length") || reason.contains("max_tokens") || reason.contains("max_output_tokens")) {
            return new AgentTurnOutcome(TRUNCATED_CODE, LENGTH_MESSAGE);
        }
        return SUCCEEDED;
    }

    boolean truncated() {
        return errorCode != null;
    }

    String errorCode() {
        return errorCode;
    }

    String message() {
        return message;
    }
}
