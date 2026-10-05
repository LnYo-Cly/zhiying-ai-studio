package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.model.AgentPermissionMode;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;

import java.util.HashMap;
import java.util.Map;

/**
 * Session metadata read/write for the permission mode, alongside selectedSkillIds in the
 * existing metadataJson column — no new table, no migration.
 */
final class StudioAgentPermission {
    private StudioAgentPermission() {
    }

    static AgentPermissionMode read(StudioAgentPayloadMapper payloads, AgentSessionEntity session) {
        Object raw = payloads.readJson(session.getMetadataJson()).get("permissionMode");
        return AgentPermissionMode.fromWire(raw == null ? null : String.valueOf(raw));
    }

    static String write(StudioAgentPayloadMapper payloads, AgentSessionEntity session, AgentPermissionMode mode) {
        Map<String, Object> metadata = new HashMap<>(payloads.readJson(session.getMetadataJson()));
        metadata.put("permissionMode", mode.wireValue());
        return payloads.writeJson(metadata);
    }
}
