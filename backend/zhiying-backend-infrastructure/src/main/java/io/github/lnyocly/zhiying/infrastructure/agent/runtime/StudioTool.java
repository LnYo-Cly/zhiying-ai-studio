package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import java.util.Arrays;
import java.util.Optional;

/**
 * Host 工具的唯一注册表：名称 + 影响面。分发、只读拦截和提示词里的工具清单都从这里取。
 * harness_* 治理工具的 spec 归 ai4j，不在此表（白名单见 {@link HostStudioToolExecutor#HARNESS_TOOLS_ENABLED}）。
 */
enum StudioTool {
    ASK_USER("ask_user", Kind.CONTROL),
    CANVAS_GET_STATE("canvas_get_state", Kind.READ),
    CANVAS_READ_TEXT("canvas_read_text", Kind.READ),
    CANVAS_READ_STORYBOARD("canvas_read_storyboard", Kind.READ),
    SKILL_READ_FILE("skill_read_file", Kind.READ),
    MEMORY_SEARCH("memory_search", Kind.READ),
    WORKSPACE_PROPOSE_OPS("workspace_propose_ops", Kind.WRITE),
    LIST_MODELS("list_models", Kind.READ),
    REQUEST_GENERATION("request_generation", Kind.MEDIA),
    SERIAL_FAN_OUT("serial_fan_out", Kind.CONTROL),
    SERIAL_STATUS("serial_status", Kind.READ);

    /** 影响面：WRITE 改画布/世界书/时间线；MEDIA 提交收费生成。两者在 read_only 会话一律拦截，且必须走审批。 */
    enum Kind {
        CONTROL, READ, WRITE, MEDIA;

        boolean mutates() {
            return this == WRITE || this == MEDIA;
        }
    }

    final String toolName;
    final Kind kind;

    StudioTool(String toolName, Kind kind) {
        this.toolName = toolName;
        this.kind = kind;
    }

    static Optional<StudioTool> byName(String name) {
        return Arrays.stream(values()).filter(tool -> tool.toolName.equals(name)).findFirst();
    }
}
