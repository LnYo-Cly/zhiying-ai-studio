package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionPageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class AgentApprovalAdminCaseImpl implements IAgentApprovalAdminCase {

    private static final int MAX_PAGE_SIZE = 100;

    private final AgentApprovalResolutionRepository resolutions;
    private final ObjectMapper objectMapper;

    public AgentApprovalAdminCaseImpl(AgentApprovalResolutionRepository resolutions,
                                      ObjectMapper objectMapper) {
        this.resolutions = resolutions;
        this.objectMapper = objectMapper;
    }

    @Override
    public AgentApprovalResolutionPageResponseDTO listResolutions(String userId, String sessionId,
                                                                  String runId, String verdict,
                                                                  int page, int pageSize) {
        int size = pageSize <= 0 ? 20 : Math.min(pageSize, MAX_PAGE_SIZE);
        int current = page <= 0 ? 1 : page;
        int offset = (current - 1) * size;
        List<AgentApprovalResolutionItemResponseDTO> items = resolutions
                .list(userId, sessionId, runId, verdict, offset, size).stream()
                .map(this::toItem).toList();
        long total = resolutions.count(userId, sessionId, runId, verdict);
        return new AgentApprovalResolutionPageResponseDTO(items, total, current, size);
    }

    private AgentApprovalResolutionItemResponseDTO toItem(AgentApprovalResolutionEntity row) {
        return new AgentApprovalResolutionItemResponseDTO(
                row.getWaitId(), row.getSessionId(), row.getUserId(), row.getRunId(),
                row.getResumeRunId(), row.getToolName(), row.getCallId(),
                readMap(row.getArgumentsJson()), row.getVerdict(), row.getNote(), row.getTaskId(),
                row.getOpsApplied(), row.getOpsSkipped(), readList(row.getSkippedKindsJson()),
                row.getDecidedBy(), row.getWaitCreatedAt(), row.getResolvedAt());
    }

    private Map<String, Object> readMap(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(raw, new TypeReference<>() { });
        } catch (Exception exception) {
            return Map.of();
        }
    }

    private List<String> readList(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        try {
            return objectMapper.readValue(raw, new TypeReference<>() { });
        } catch (Exception exception) {
            return List.of();
        }
    }
}
