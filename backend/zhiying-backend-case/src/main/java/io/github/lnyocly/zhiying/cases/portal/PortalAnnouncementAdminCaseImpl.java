package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.portal.dto.AnnouncementResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.SaveAnnouncementRequestDTO;
import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalAnnouncementRepository;
import io.github.lnyocly.zhiying.domain.portal.model.AnnouncementEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.DateTimeException;
import java.time.Instant;
import java.util.List;

@Service
public class PortalAnnouncementAdminCaseImpl implements IPortalAnnouncementAdminCase {

    private final PortalAnnouncementRepository announcements;

    public PortalAnnouncementAdminCaseImpl(PortalAnnouncementRepository announcements) {
        this.announcements = announcements;
    }

    @Override
    public List<AnnouncementResponseDTO> list() {
        return announcements.findAll().stream()
                .map(PortalAnnouncementAdminCaseImpl::toResponse)
                .toList();
    }

    @Override
    public AnnouncementResponseDTO save(SaveAnnouncementRequestDTO r) {
        if (r == null || isBlank(r.id()) || isBlank(r.label()) || isBlank(r.body())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "announcement.invalid",
                    "id, label and body are required", false);
        }
        // action pair constraint: normalize blank strings first so "route" + "" is rejected as 400 rather than DB CHECK 500.
        String actionType = blankToNull(r.actionType());
        String actionRef = blankToNull(r.actionRef());
        if ((actionType == null) != (actionRef == null)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "announcement.invalid_action",
                    "actionType and actionRef must both be null or both be set", false);
        }

        AnnouncementEntity e = new AnnouncementEntity();
        e.setId(r.id().trim());
        e.setLabel(r.label().trim());
        e.setBody(r.body());
        e.setActionType(actionType);
        e.setActionRef(actionRef);
        e.setExpiresAt(parseIso(r.expiresAt()));
        e.setDismissible(r.dismissible() == null || r.dismissible());
        e.setEnabled(r.enabled() == null || r.enabled());
        e.setSortOrder(r.sortOrder() == null ? 0 : r.sortOrder());
        Instant now = Instant.now();
        e.setCreatedAt(now);
        e.setUpdatedAt(now);

        announcements.upsert(e);
        AnnouncementEntity saved = announcements.findById(e.getId());
        if (saved == null) {
            // ponytail: defensive only — upsert on a PK cannot leave the row absent.
            throw new ApiProblem(HttpStatus.INTERNAL_SERVER_ERROR, "announcement.persist_failed",
                    "Announcement did not persist", false);
        }
        return toResponse(saved);
    }

    @Override
    public boolean delete(String id) {
        if (isBlank(id)) {
            return false;
        }
        return announcements.deleteById(id) > 0;
    }

    private static AnnouncementResponseDTO toResponse(AnnouncementEntity e) {
        return new AnnouncementResponseDTO(
                e.getId(), e.getLabel(), e.getBody(),
                e.getActionType(), e.getActionRef(),
                e.getExpiresAt() == null ? null : e.getExpiresAt().toString(),
                e.isDismissible(), e.isEnabled(), e.getSortOrder(),
                e.getCreatedAt(), e.getUpdatedAt());
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String blankToNull(String s) {
        return isBlank(s) ? null : s.trim();
    }

    private static Instant parseIso(String expiresAt) {
        if (isBlank(expiresAt)) {
            return null;
        }
        try {
            return Instant.parse(expiresAt);
        } catch (DateTimeException ex) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "announcement.invalid_expires_at",
                    "expiresAt must be an ISO-8601 instant or null", false);
        }
    }
}
