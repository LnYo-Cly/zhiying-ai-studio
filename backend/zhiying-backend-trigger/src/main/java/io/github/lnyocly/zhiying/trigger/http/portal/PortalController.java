package io.github.lnyocly.zhiying.trigger.http.portal;

import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.CursorPageResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetDeliveryResponseDTO;
import io.github.lnyocly.zhiying.cases.portal.IPortalCase;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.List;

@RestController
@RequestMapping("/api/v1/portal")
public class PortalController {
    private final IPortalCase portal;

    public PortalController(IPortalCase portal) {
        this.portal = portal;
    }

    @GetMapping("/summary")
    public PortalOverviewResponseDTO summary() {
        return portal.summary();
    }

    @GetMapping("/works")
    public CursorPageResponseDTO<PortalOverviewResponseDTO.WorkCardResponseDTO> works(
            @RequestParam(required = false) String categoryId,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) String cursor,
            @RequestParam(defaultValue = "12") int limit) {
        return portal.works(categoryId, query, cursor, limit);
    }

    @GetMapping("/skills")
    public CursorPageResponseDTO<PortalOverviewResponseDTO.SkillResponseDTO> skills(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) String cursor,
            @RequestParam(defaultValue = "12") int limit) {
        return portal.skills(query, cursor, limit);
    }

    @GetMapping("/projects/recent")
    public List<PortalOverviewResponseDTO.RecentProjectResponseDTO> recentProjects(
            @RequestParam(defaultValue = "8") int limit) {
        return portal.recentProjects(limit);
    }

    @PostMapping("/publish")
    public PublishWorkResponseDTO publish(@Valid @RequestBody PublishWorkRequestDTO request) {
        return portal.publish(request);
    }

    @GetMapping("/assets/{assetId}")
    public ResponseEntity<byte[]> publicAsset(@PathVariable String assetId) {
        AssetDeliveryResponseDTO delivery = portal.publicAsset(assetId);
        MediaType mediaType;
        try {
            mediaType = delivery.contentType() == null
                    ? MediaType.APPLICATION_OCTET_STREAM
                    : MediaType.parseMediaType(delivery.contentType());
        } catch (IllegalArgumentException exception) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }
        return ResponseEntity.ok()
                .contentType(mediaType)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"portal-asset\"")
                .body(delivery.content());
    }
}
