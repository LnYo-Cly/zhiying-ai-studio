package io.github.lnyocly.zhiying.trigger.http.portal;

import io.github.lnyocly.zhiying.api.portal.dto.AnnouncementResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.SaveAnnouncementRequestDTO;
import io.github.lnyocly.zhiying.cases.portal.IPortalAnnouncementAdminCase;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Admin CRUD for portal announcements. Auth is enforced by {@code SaTokenSecurityConfig}
 * for all {@code /api/v1/admin/**} routes (staff/admin only), mirroring the other admin
 * controllers.
 */
@RestController
@RequestMapping("/api/v1/admin/announcements")
public class AnnouncementAdminController {

    private final IPortalAnnouncementAdminCase service;

    public AnnouncementAdminController(IPortalAnnouncementAdminCase service) {
        this.service = service;
    }

    @GetMapping
    public List<AnnouncementResponseDTO> list() {
        return service.list();
    }

    @PostMapping
    public AnnouncementResponseDTO save(@RequestBody SaveAnnouncementRequestDTO request) {
        return service.save(request);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable String id) {
        return Map.of("ok", service.delete(id));
    }
}
