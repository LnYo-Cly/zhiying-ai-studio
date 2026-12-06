package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionPageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentPendingApprovalItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentPendingApprovalPageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class AgentApprovalAdminCaseImpl implements IAgentApprovalAdminCase {

    private static final int MAX_PAGE_SIZE = 100;

    private final AgentApprovalResolutionRepository resolutions;
    private final AgentRunRepository runs;
    private final ObjectMapper objectMapper;

    public AgentApprovalAdminCaseImpl(AgentApprovalResolutionRepository resolutions,
                                      AgentRunRepository runs,
                                      ObjectMapper objectMapper) {
        this.resolutions = resolutions;
        this.runs = runs;
        this.objectMapper = objectMapper;
    }

    @Override
    public AgentApprovalResolutionPageResponseDTO listResolutions(String userId, String sessionId,
                                                                  String runId, String verdict,
                                                                  int page, int pageSize) {
        int size = pageSize <= 0 ? 20 : Math.min(pageSize, MAX_PAGE_SIZE);
        int current = page <= 0 ? 1 : page;
        long rawOffset = (long) (current - 1) * size;
        long total = resolutions.count(userId, sessionId, runId, verdict);
        if (rawOffset > Integer.MAX_VALUE) {
            return new AgentApprovalResolutionPageResponseDTO(List.of(), total, current, size);
        }
        List<AgentApprovalResolutionItemResponseDTO> items = resolutions
                .list(userId, sessionId, runId, verdict, (int) rawOffset, size).stream()
                .map(this::toItem).toList();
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

    @Override
    public AgentPendingApprovalPageResponseDTO listPending(int page, int pageSize) {
        int size = pageSize <= 0 ? 20 : Math.min(pageSize, MAX_PAGE_SIZE);
        int current = page <= 0 ? 1 : page;
        long rawOffset = (long) (current - 1) * size;
        long total = runs.countByStatus("waiting_approval");
        if (rawOffset > Integer.MAX_VALUE) {
            return new AgentPendingApprovalPageResponseDTO(List.of(), total, current, size);
        }
        List<AgentPendingApprovalItemResponseDTO> items = runs
                .listByStatus("waiting_approval", (int) rawOffset, size).stream()
                .map(this::toPending).toList();
        return new AgentPendingApprovalPageResponseDTO(items, total, current, size);
    }

    /** The parked run's result_json carries the wait identity the owner's decision targets. */
    private AgentPendingApprovalItemResponseDTO toPending(AgentRunEntity run) {
        Map<String, Object> parked = readMap(run.getResultJson());
        return new AgentPendingApprovalItemResponseDTO(
                run.getId(), run.getSessionId(), run.getUserId(),
                strOrNull(parked.get("waitId")), strOrNull(parked.get("toolName")),
                strOrNull(parked.get("callId")), run.getStartedAt());
    }

    private static String strOrNull(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value);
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
