package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.portal.dto.AdminPublicationResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.ReviewPublicationRequestDTO;
import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalRepository;
import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class PortalPublicationAdminCaseImpl implements IPortalPublicationAdminCase {
    private static final Set<String> REVIEWABLE = Set.of("queued", "reviewing");
    private static final int MAX_LIMIT = 100;

    private final PortalRepository portalRepository;

    public PortalPublicationAdminCaseImpl(PortalRepository portalRepository) {
        this.portalRepository = portalRepository;
    }

    @Override
    public List<AdminPublicationResponseDTO> list(String status, int limit) {
        int pageSize = Math.min(Math.max(limit <= 0 ? 50 : limit, 1), MAX_LIMIT);
        String filter = blankToNull(status);
        if (filter != null && !Set.of("queued", "reviewing", "published", "rejected").contains(filter)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_STATUS", "不支持的发布状态筛选", false);
        }
        return portalRepository.listForAdmin(filter, pageSize).stream().map(this::toDto).toList();
    }

    @Override
    public AdminPublicationResponseDTO review(String id, ReviewPublicationRequestDTO request) {
        if (id == null || id.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_ID", "缺少 publication id", false);
        }
        if (request == null || request.decision() == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_DECISION", "缺少 decision", false);
        }
        String decision = request.decision().trim().toLowerCase();
        if (!decision.equals("approve") && !decision.equals("reject")) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_DECISION", "decision 仅支持 approve/reject", false);
        }
        PortalPublication current = portalRepository.findPublicationById(id);
        if (current == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "PUBLICATION_NOT_FOUND", "作品发布单不存在", false);
        }
        if (!REVIEWABLE.contains(current.status())) {
            throw new ApiProblem(HttpStatus.CONFLICT, "NOT_REVIEWABLE",
                    "当前状态不可审核：" + current.status(), false);
        }
        Instant now = Instant.now();
        String nextStatus;
        String workId = current.workId();
        String rejectionCode = null;
        String rejectionMessage = null;
        Instant publishedAt = current.publishedAt();
        if (decision.equals("approve")) {
            nextStatus = "published";
            if (workId == null || workId.isBlank()) {
                workId = "work_" + UUID.randomUUID().toString().replace("-", "");
            }
            publishedAt = now;
        } else {
            nextStatus = "rejected";
            rejectionMessage = blankToNull(request.rejectionMessage());
            if (rejectionMessage == null) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "REJECTION_MESSAGE_REQUIRED", "拒绝时必须填写原因", false);
            }
            if (rejectionMessage.length() > 500) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "REJECTION_MESSAGE_TOO_LONG", "拒绝原因过长", false);
            }
            rejectionCode = blankToNull(request.rejectionCode());
            if (rejectionCode == null) {
                rejectionCode = "admin_rejected";
            }
        }
        int updated = portalRepository.updatePublicationReview(
                id, current.status(), nextStatus, workId, rejectionCode, rejectionMessage, publishedAt, now);
        if (updated != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "REVIEW_RACE", "审核状态已变更，请刷新后重试", true);
        }
        PortalPublication saved = portalRepository.findPublicationById(id);
        if (saved == null) {
            throw new ApiProblem(HttpStatus.INTERNAL_SERVER_ERROR, "REVIEW_PERSIST_FAILED", "审核结果未落库", false);
        }
        return toDto(saved);
    }

    private AdminPublicationResponseDTO toDto(PortalPublication p) {
        return new AdminPublicationResponseDTO(
                p.id(), p.ownerUserId(), p.projectId(), p.workType(), p.title(), p.description(),
                p.videoAssetId(), p.coverAssetId(), p.processVisibility(), p.tipMinimumCredits(),
                p.status(), p.workId(), p.rejectionCode(), p.rejectionMessage(), p.authorDisplayName(),
                p.publishedAt(), p.createdAt(), p.updatedAt());
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String t = value.trim();
        return t.isEmpty() ? null : t;
    }
}
