package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.CursorPageResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetDeliveryResponseDTO;

import java.util.List;

public interface IPortalCase {
    PortalOverviewResponseDTO summary();

    default CursorPageResponseDTO<PortalOverviewResponseDTO.WorkCardResponseDTO> works(
            String categoryId, String query, String cursor, int limit) {
        return new CursorPageResponseDTO<>(List.of(), null, false);
    }

    default CursorPageResponseDTO<PortalOverviewResponseDTO.SkillResponseDTO> skills(
            String query, String cursor, int limit) {
        return new CursorPageResponseDTO<>(List.of(), null, false);
    }

    default List<PortalOverviewResponseDTO.RecentProjectResponseDTO> recentProjects(int limit) {
        return List.of();
    }

    default PublishWorkResponseDTO publish(PublishWorkRequestDTO request) {
        throw new UnsupportedOperationException("作品发布未配置");
    }

    default AssetDeliveryResponseDTO publicAsset(String assetId) {
        throw new UnsupportedOperationException("公开资产预览未配置");
    }
}
