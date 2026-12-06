package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentEvidencePageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class AgentEvidenceAdminCaseImpl implements IAgentEvidenceAdminCase {

    /** The harness ledger is small (task reviews only); read a bounded window and filter in memory. */
    private static final int EVIDENCE_SCAN_LIMIT = 500;
    private static final int MAX_PAGE_SIZE = 100;

    private final AgentRuntimePort runtime;

    public AgentEvidenceAdminCaseImpl(AgentRuntimePort runtime) {
        this.runtime = runtime;
    }

    @Override
    public AgentEvidencePageResponseDTO list(String taskId, String kind, int page, int pageSize) {
        int size = pageSize <= 0 ? 20 : Math.min(pageSize, MAX_PAGE_SIZE);
        int current = page <= 0 ? 1 : page;
        String taskFilter = blankToNull(taskId);
        String kindFilter = blankToNull(kind);
        List<AgentEvidencePageResponseDTO.AgentEvidenceItemDTO> matches = runtime
                .listEvidence(EVIDENCE_SCAN_LIMIT).stream()
                .filter(item -> matchesTask(item, taskFilter))
                .filter(item -> matchesKind(item, kindFilter))
                .map(this::toItem)
                .toList();
        long offset = (long) (current - 1) * size;
        int from = (int) Math.min(offset, matches.size());
        int to = Math.min(from + size, matches.size());
        return new AgentEvidencePageResponseDTO(new java.util.ArrayList<>(matches.subList(from, to)),
                matches.size(), current, size);
    }

    private static boolean matchesTask(Map<String, Object> item, String filter) {
        if (filter == null) {
            return true;
        }
        Object task = item.get("taskId");
        return task != null && String.valueOf(task).contains(filter);
    }

    private static boolean matchesKind(Map<String, Object> item, String filter) {
        if (filter == null) {
            return true;
        }
        Object kind = item.get("kind");
        return kind != null && String.valueOf(kind).equals(filter);
    }

    private AgentEvidencePageResponseDTO.AgentEvidenceItemDTO toItem(Map<String, Object> item) {
        return new AgentEvidencePageResponseDTO.AgentEvidenceItemDTO(
                strOrNull(item.get("evidenceId")),
                strOrNull(item.get("taskId")),
                strOrNull(item.get("executionId")),
                strOrNull(item.get("kind")),
                strOrNull(item.get("summary")),
                strOrNull(item.get("actorKind")),
                strOrNull(item.get("actorId")),
                item.get("createdAtEpochMs") instanceof Number number ? number.longValue() : 0L);
    }

    private static String strOrNull(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
