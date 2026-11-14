package io.github.lnyocly.zhiying.api.agent.dto;

import jakarta.validation.Valid;

import java.util.List;

/** Side-effect-free preflight/quote for a generation APPROVAL wait. */
public record ApprovalQuoteRequestDTO(
        @Valid List<ApprovalItemRequestDTO> items
) {
}
