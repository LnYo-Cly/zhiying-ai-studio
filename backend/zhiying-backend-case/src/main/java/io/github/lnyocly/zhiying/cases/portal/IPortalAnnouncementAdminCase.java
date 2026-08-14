package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.portal.dto.AnnouncementResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.SaveAnnouncementRequestDTO;

import java.util.List;

/** Admin CRUD for portal announcements. */
public interface IPortalAnnouncementAdminCase {

    List<AnnouncementResponseDTO> list();

    AnnouncementResponseDTO save(SaveAnnouncementRequestDTO request);

    boolean delete(String id);
}
