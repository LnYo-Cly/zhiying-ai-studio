package io.github.lnyocly.zhiying.domain.portal.adapter.repository;

import io.github.lnyocly.zhiying.domain.portal.model.AnnouncementEntity;

import java.util.List;

/** Admin CRUD access to {@code portal_announcement}. The public portal read path stays on {@code IPortalDao}. */
public interface PortalAnnouncementRepository {

    List<AnnouncementEntity> findAll();

    AnnouncementEntity findById(String id);

    /** Insert or update by id (on conflict (id) do update; created_at is preserved on update). */
    int upsert(AnnouncementEntity entity);

    int deleteById(String id);
}
