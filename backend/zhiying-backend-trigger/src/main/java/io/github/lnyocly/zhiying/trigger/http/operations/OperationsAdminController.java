package io.github.lnyocly.zhiying.trigger.http.operations;

import io.github.lnyocly.zhiying.api.operations.dto.AuditLogPageResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.FeatureFlagResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.SaveFeatureFlagRequestDTO;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.cases.operations.IAuditLogCase;
import io.github.lnyocly.zhiying.cases.operations.IFeatureFlagCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Admin surfaces for operations BC: audit query + feature-flag kill switches.
 * Auth is enforced by {@code SaTokenSecurityConfig} on {@code /api/v1/admin/**}.
 */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
public class OperationsAdminController {

    private final IAuditLogCase auditLogCase;
    private final IFeatureFlagCase featureFlagCase;
    private final IIdentityCase identityCase;

    @GetMapping("/audit-logs")
    public AuditLogPageResponseDTO listAuditLogs(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String actionPrefix,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) Integer days
    ) {
        return auditLogCase.list(q, actionPrefix, page, size, days);
    }

    @GetMapping("/feature-flags")
    public List<FeatureFlagResponseDTO> listFeatureFlags() {
        return featureFlagCase.listKnownFlags();
    }

    @PostMapping("/feature-flags")
    public FeatureFlagResponseDTO saveFeatureFlag(@RequestBody SaveFeatureFlagRequestDTO request) {
        boolean enabled = request.enabled() == null || request.enabled();
        String actor = identityCase.currentUserId();
        FeatureFlagResponseDTO saved = featureFlagCase.upsert(request.key(), enabled, actor);
        auditLogCase.record(actor, "admin.feature_flag.upsert", saved.key(), "ok",
                Map.of("enabled", saved.enabled()));
        return saved;
    }
}
