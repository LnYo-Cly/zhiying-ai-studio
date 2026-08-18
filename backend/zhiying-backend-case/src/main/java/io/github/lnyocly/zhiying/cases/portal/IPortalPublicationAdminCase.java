package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.portal.dto.AdminPublicationResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.ReviewPublicationRequestDTO;

import java.util.List;

public interface IPortalPublicationAdminCase {
    List<AdminPublicationResponseDTO> list(String status, int limit);

    AdminPublicationResponseDTO review(String id, ReviewPublicationRequestDTO request);
}
