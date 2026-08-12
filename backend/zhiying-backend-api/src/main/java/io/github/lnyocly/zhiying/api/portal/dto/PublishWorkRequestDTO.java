package io.github.lnyocly.zhiying.api.portal.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PublishWorkRequestDTO(
        @NotBlank String schemaVersion,
        @NotBlank String projectId,
        @NotBlank String workType,
        @NotBlank @Size(max = 80) String title,
        @Size(max = 500) String description,
        @NotBlank String videoAssetId,
        @NotBlank String coverAssetId,
        @NotBlank String processVisibility,
        @Min(0) Integer tipMinimumCredits,
        @NotBlank String clientRequestId
) {
}
