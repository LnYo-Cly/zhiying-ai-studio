package io.github.lnyocly.zhiying.trigger.http.portal;

import io.github.lnyocly.zhiying.api.portal.dto.AdminPublicationResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.ReviewPublicationRequestDTO;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.cases.operations.IAuditLogCase;
import io.github.lnyocly.zhiying.cases.portal.IPortalPublicationAdminCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Admin review queue for portal publications. Auth enforced on /api/v1/admin/**.
 */
@RestController
@RequestMapping("/api/v1/admin/publications")
@RequiredArgsConstructor
public class PublicationAdminController {

    private final IPortalPublicationAdminCase service;
    private final IAuditLogCase auditLogCase;
    private final IIdentityCase identityCase;

    @GetMapping
    public List<AdminPublicationResponseDTO> list(
            @RequestParam(required = false) String status,
            @RequestParam(required = false, defaultValue = "50") int limit
    ) {
        return service.list(status, limit);
    }

    @PostMapping("/{id}/review")
    public AdminPublicationResponseDTO review(
            @PathVariable String id,
            @RequestBody ReviewPublicationRequestDTO request
    ) {
        AdminPublicationResponseDTO saved = service.review(id, request);
        auditLogCase.record(identityCase.currentUserId(), "admin.publication.review", id,
                request == null ? "ok" : request.decision());
        return saved;
    }
}
