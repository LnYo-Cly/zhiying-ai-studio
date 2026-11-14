package io.github.lnyocly.zhiying.api.agent.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;

/**
 * Decision payload for a durable APPROVAL wait. {@code decision} is "approve" or
 * "reject"; {@code workspaceSnapshot} is the post-apply canvas state the resumed
 * turn should see (optional; the host sends it after applying approved ops).
 *
 * {@code opsApplied}/{@code opsSkipped}/{@code skippedKinds} are the host-apply
 * receipt for an approved workspace_propose_ops batch: the frontend counts ops it
 * could not plan (e.g. removing an already-deleted clip) and reports them back so
 * the resolution and the resumed tool-call output carry the real apply outcome.
 */
public record ApprovalDecisionRequestDTO(
        @NotBlank String decision,
        String note,
        Map<String, Object> workspaceSnapshot,
        Integer opsApplied,
        Integer opsSkipped,
        List<String> skippedKinds,
        String quoteId,
        @Valid List<ApprovalItemRequestDTO> items
) {
    /** Backward-compatible shape for pre-batch callers/tests. */
    public ApprovalDecisionRequestDTO(String decision, String note, Map<String, Object> workspaceSnapshot,
                                      Integer opsApplied, Integer opsSkipped, List<String> skippedKinds) {
        this(decision, note, workspaceSnapshot, opsApplied, opsSkipped, skippedKinds, null, null);
    }
}
